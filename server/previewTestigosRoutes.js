import { Router } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { mkdir, rm, writeFile, copyFile, rename, access } from 'node:fs/promises';
import { requireUser, requireAdmin } from './middleware.js';
import { registrarActividad } from './activityLog.js';
import { capturarMedio, validarUrlMedio } from './previewTestigosCaptura.js';
import { fotografiarTag } from './previewTestigosTags.js';
import {
  formatoDeCreatividad, FORMATOS_TESTIGO, TESTIGO_MAX_MB, TAG_MAX_CARACTERES, tamanoDeTag,
  PASOS_REWARD, APPS_DEMO, RECOMPENSAS, configRewardDefecto, VIEWPORT_TESTIGO, cabeEn, lugaresPara, scrollPara,
} from '../shared/previewTestigos.js';
import db from './db.js';
import { getCampanasClienteCanal } from './dataAccess.js';
import { carpetaTestigo, CARPETA_APPS, VISTAS_PUBLICABLES, archivoPublicado, archivoPendiente } from './previewTestigosArchivos.js';

// Admin > Preview Testigos (pedido de Jose 2026-11-24, lo usa Raiza): URL del
// medio + creatividades IAB -> imágenes de testigo para los reportes, sin
// Photoshop. El servidor solo captura el medio y guarda archivos; la
// composición (creatividad sobre el espacio, marco, sello, lámina 16:9) se
// dibuja en el navegador (src/utils/testigoRender.js).
//
// Archivos fuera del repo (el cron de las 06:00 hace `git add -A`).
const MAX_BYTES = TESTIGO_MAX_MB * 1024 * 1024;
// Imágenes ya armadas que se publican en el hub (lámina 16:9 en PNG pesa más
// que una creatividad).
const MAX_BYTES_PUBLICADO = 25 * 1024 * 1024;
// Pantallas de apps y cuadros de video (capturas de celular en PNG).
const MAX_BYTES_PANTALLA = 12 * 1024 * 1024;
const MAX_TAGS = 20;

const router = Router();
router.use(requireUser, requireAdmin);

const carpeta = carpetaTestigo;
const limpiar = (v, max = 160) => String(v ?? '').trim().slice(0, max);

function parse(json, porDefecto) {
  try {
    return json ? JSON.parse(json) : porDefecto;
  } catch {
    return porDefecto;
  }
}

const SELECT = `
  SELECT t.*, c.nombre AS cliente_nombre, u.nombre AS creado_por_nombre, k2.nombre AS canal_nombre,
         (SELECT COUNT(*) FROM preview_testigo_creativos k WHERE k.testigo_id = t.id) AS n_creativos,
         (SELECT k.ancho || '×' || k.alto FROM preview_testigo_creativos k WHERE k.testigo_id = t.id ORDER BY k.id DESC LIMIT 1) AS tamano_pieza
  FROM preview_testigos t
  LEFT JOIN clientes c ON c.id = t.cliente_id
  LEFT JOIN users u ON u.id = t.creado_por
  LEFT JOIN canales k2 ON k2.slug = t.canal`;

// Testigos de un solo banner (desde 2026-12-28): opciones.unico + dispositivo.
// Los anteriores siguen con todos sus espacios.
const esUnico = (t) => parse(t?.opciones_json, {}).unico === true;

function ficha(t, conDetalle = false) {
  const op = parse(t.opciones_json, {});
  const base = {
    unico: op.unico === true,
    dispositivo: op.unico ? op.dispositivo : null,
    tamano_pieza: t.tamano_pieza,
    id: t.id,
    tipo: t.tipo,
    nombre: t.nombre,
    cliente_id: t.cliente_id,
    cliente_nombre: t.cliente_nombre,
    canal: t.canal,
    canal_nombre: t.canal_nombre,
    campana: t.campana,
    anunciante: t.anunciante,
    publicado_at: t.publicado_at,
    publicado_vistas: parse(t.publicado_vistas, []),
    // Se editó después de publicar: el cliente sigue viendo la versión vieja.
    cambios_sin_publicar: !!t.publicado_at && t.updated_at > t.publicado_at,
    url: t.url,
    titulo_pagina: t.titulo_pagina,
    estado: t.estado,
    error: t.error,
    n_creativos: t.n_creativos,
    creado_por_nombre: t.creado_por_nombre,
    created_at: t.created_at,
    updated_at: t.updated_at,
    capturado_at: t.capturado_at,
    posicion_cola: t.estado === 'capturando' ? Math.max(0, cola.indexOf(t.id)) : null,
  };
  if (!conDetalle) return base;
  return {
    ...base,
    desktop: parse(t.desktop_json, null),
    mobile: parse(t.mobile_json, null),
    asignaciones: parse(t.asignaciones_json, {}),
    opciones: parse(t.opciones_json, {}),
    creativos: db
      .prepare('SELECT id, nombre, ancho, alto, ancho_px, alto_px FROM preview_testigo_creativos WHERE testigo_id = ? ORDER BY id')
      .all(t.id),
    tags: db.prepare('SELECT * FROM preview_testigo_tags WHERE testigo_id = ? ORDER BY id').all(t.id).map(fichaTag),
    ...(t.tipo === 'video_reward'
      ? {
          reward: configReward(parse(t.reward_json, {})),
          piezas: Object.fromEntries(
            db
              .prepare('SELECT clave, archivo, ancho, alto FROM preview_testigo_piezas WHERE testigo_id = ?')
              .all(t.id)
              .map((p) => [p.clave, { v: p.archivo.slice(0, 8), ancho: p.ancho, alto: p.alto }])
          ),
        }
      : {}),
  };
}

const fichaTag = (g) => ({
  id: g.id,
  nombre: g.nombre,
  ancho: g.ancho,
  alto: g.alto,
  estado: g.estado,
  error: g.error,
  cuadros: parse(g.cuadros_json, []),
  creativo_id: g.creativo_id,
  cuadro: g.cuadro,
  v: g.cargado_at,
});

const buscar = (id) => db.prepare(`${SELECT} WHERE t.id = ?`).get(Number(id));

// --- Cola de capturas: de a una (2 CPU / 4 GB en el server) ----------------

const cola = [];
let trabajando = false;

// Testigo de un solo banner: lo pone en el mejor lugar del sitio y centra la
// vista ahí. Si ya estaba en un lugar de ese tamaño, lo respeta (salvo `mover`).
function colocarUnico(testigoId, t, creativos, mover) {
  const op = parse(t.opciones_json, {});
  const c = creativos.at(-1);
  if (!c) return;
  const dev = cabeEn(op.dispositivo, c.ancho) ? op.dispositivo : 'desktop';
  const meta = parse(t[`${dev}_json`], null);
  const previas = parse(t.asignaciones_json, {});
  const mismo = !mover && meta?.espacios.find((e) => previas[e.id] && e.w === c.ancho && e.h === c.alto);
  const lugar = mismo || lugaresPara(meta, c.ancho, c.alto)[0];
  const scroll = { ...op.scroll, ...(lugar && !mismo ? { [dev]: scrollPara(dev, meta, lugar) } : {}) };
  db.prepare('UPDATE preview_testigos SET asignaciones_json = ?, opciones_json = ? WHERE id = ?').run(
    JSON.stringify(lugar ? { [lugar.id]: c.id } : {}),
    JSON.stringify({ ...op, dispositivo: dev, scroll }),
    testigoId
  );
}

// Un testigo de un solo banner guarda una sola pieza: la nueva reemplaza a la
// anterior.
async function dejarSoloPieza(testigoId, creativoId) {
  const otras = db.prepare('SELECT id, archivo FROM preview_testigo_creativos WHERE testigo_id = ? AND id != ?').all(testigoId, creativoId);
  for (const c of otras) {
    db.prepare('UPDATE preview_testigo_tags SET creativo_id = NULL, cuadro = NULL WHERE creativo_id = ?').run(c.id);
    db.prepare('DELETE FROM preview_testigo_creativos WHERE id = ?').run(c.id);
    await rm(path.join(carpeta(testigoId), c.archivo), { force: true }).catch(() => {});
  }
}

async function quitarTags(testigoId) {
  const tags = db.prepare('SELECT * FROM preview_testigo_tags WHERE testigo_id = ?').all(testigoId);
  db.prepare('DELETE FROM preview_testigo_tags WHERE testigo_id = ?').run(testigoId);
  for (const g of tags) await borrarCuadros(g);
}

// Asigna a cada espacio sin creatividad la primera del mismo tamaño.
function autoAsignar(testigoId, mover = false) {
  const t = db.prepare('SELECT desktop_json, mobile_json, asignaciones_json, opciones_json FROM preview_testigos WHERE id = ?').get(testigoId);
  if (!t) return;
  const creativos = db.prepare('SELECT id, ancho, alto FROM preview_testigo_creativos WHERE testigo_id = ? ORDER BY id').all(testigoId);
  if (esUnico(t)) return colocarUnico(testigoId, t, creativos, mover);
  const asig = parse(t.asignaciones_json, {});
  for (const meta of [parse(t.desktop_json, null), parse(t.mobile_json, null)]) {
    for (const e of meta?.espacios || []) {
      // null = Raiza eligió dejar el anuncio del medio en ese espacio.
      if (asig[e.id] === null || (asig[e.id] && creativos.some((c) => c.id === asig[e.id]))) continue;
      const c = creativos.find((k) => k.ancho === e.w && k.alto === e.h);
      if (c) asig[e.id] = c.id;
    }
  }
  db.prepare('UPDATE preview_testigos SET asignaciones_json = ? WHERE id = ?').run(JSON.stringify(asig), testigoId);
}

// Un solo Chromium a la vez: capturas de medios y tags se turnan.
let turno = Promise.resolve();
function enTurno(fn) {
  const r = turno.then(fn);
  turno = r.catch(() => {});
  return r;
}

async function procesarCola() {
  if (trabajando) return;
  trabajando = true;
  while (cola.length) {
    const id = cola[0];
    const t = db.prepare('SELECT url FROM preview_testigos WHERE id = ?').get(id);
    if (t) {
      const tmp = path.join(carpeta(id), `captura-${crypto.randomUUID()}`);
      try {
        await mkdir(tmp, { recursive: true });
        const r = await enTurno(() => capturarMedio(t.url, tmp));
        for (const dev of ['desktop', 'mobile']) await rename(path.join(tmp, `${dev}.jpg`), path.join(carpeta(id), `${dev}.jpg`));
        db.prepare(
          `UPDATE preview_testigos SET estado = 'listo', error = NULL, desktop_json = ?, mobile_json = ?, titulo_pagina = ?,
             capturado_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(r.desktop), JSON.stringify(r.mobile), r.titulo || null, id);
        autoAsignar(id, true);
      } catch (err) {
        console.error(`[preview-testigos] captura ${id} falló:`, err.message);
        const msg = /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_ADDRESS/i.test(err.message)
          ? 'No se pudo abrir el sitio. Revisa la URL o prueba de nuevo en unos minutos.'
          : 'No se pudo capturar el sitio. Prueba de nuevo; si sigue fallando, el medio puede estar bloqueando capturas automáticas.';
        db.prepare("UPDATE preview_testigos SET estado = 'error', error = ?, updated_at = datetime('now') WHERE id = ?").run(msg, id);
      } finally {
        await rm(tmp, { recursive: true, force: true }).catch(() => {});
      }
    }
    cola.shift();
  }
  trabajando = false;
}

function encolar(id) {
  if (!cola.includes(id)) cola.push(id);
  procesarCola();
}

// Capturas que quedaron a medias por un reinicio del backend.
db.prepare(
  "UPDATE preview_testigos SET estado = 'error', error = 'La captura se interrumpió. Vuelve a capturar.' WHERE estado = 'capturando'"
).run();
db.prepare("UPDATE preview_testigo_tags SET estado = 'error', error = 'La carga se interrumpió. Vuelve a cargarlo.' WHERE estado = 'cargando'").run();

// --- Rutas -------------------------------------------------------------------

router.get('/', (req, res) => {
  const filas = db.prepare(`${SELECT} ORDER BY t.updated_at DESC, t.id DESC LIMIT 300`).all();
  const deApp = filas.filter((t) => t.tipo === 'video_reward');
  const apps = new Map(deApp.length ? listaApps(true).map((a) => [a.clave, a.nombre]) : []);
  res.json({
    testigos: filas.map((t) => (t.tipo === 'video_reward' ? { ...ficha(t), app_nombre: apps.get(parse(t.reward_json, {}).app) || 'App' } : ficha(t))),
    clientes: clientesConServicios(),
    formatos: FORMATOS_TESTIGO,
  });
});

// Clientes activos con los servicios que tienen contratados (para elegir
// Cliente -> Servicio -> Campaña).
function clientesConServicios() {
  const clientes = db.prepare('SELECT id, nombre, pais FROM clientes WHERE activo = 1 ORDER BY nombre').all();
  const servicios = db
    .prepare(
      `SELECT cc.cliente_id, k.slug, k.nombre FROM cliente_canales cc
       JOIN canales k ON k.slug = cc.canal AND k.activo = 1 ORDER BY k.rowid`
    )
    .all();
  return clientes.map((c) => ({
    ...c,
    servicios: servicios.filter((s) => s.cliente_id === c.id).map(({ slug, nombre }) => ({ slug, nombre })),
  }));
}

// Campañas de un cliente en un servicio, con el nombre exacto del Sheet.
router.get('/opciones/campanas', async (req, res, next) => {
  try {
    const clienteId = Number(req.query.cliente_id);
    const canal = String(req.query.canal || '');
    if (!clienteId || !servicioContratado(clienteId, canal)) return res.json({ campanas: [] });
    res.json({ campanas: await getCampanasClienteCanal(clienteId, canal) });
  } catch (err) {
    next(err);
  }
});

const servicioContratado = (clienteId, canal) =>
  !!db.prepare('SELECT 1 FROM cliente_canales WHERE cliente_id = ? AND canal = ?').get(clienteId, canal);

// Valida cliente + servicio + campaña. La campaña tiene que existir en el
// Sheet de ese cliente y servicio (así coincide con la pestaña Testigo); el
// anunciante se toma de ahí. Devuelve las columnas a guardar.
async function destinoValido({ clienteId, canal, campana }) {
  if (!canal && !campana) return { canal: null, campana: null, anunciante: null };
  if (!clienteId) throw Object.assign(new Error('Elige el cliente antes que la campaña'), { status: 400 });
  if (!canal || !servicioContratado(clienteId, canal)) {
    throw Object.assign(new Error('Ese cliente no tiene contratado el servicio elegido'), { status: 400 });
  }
  if (!campana) return { canal, campana: null, anunciante: null };
  const c = (await getCampanasClienteCanal(clienteId, canal)).find((x) => x.campana === campana);
  if (!c) throw Object.assign(new Error('Esa campaña no está en el Sheet de ese cliente y servicio'), { status: 400 });
  return { canal, campana: c.campana, anunciante: c.anunciante || null };
}

// Quita el testigo del hub del cliente (borra las imágenes publicadas).
async function despublicar(id) {
  db.prepare('UPDATE preview_testigos SET publicado_at = NULL, publicado_por = NULL, publicado_vistas = NULL WHERE id = ?').run(id);
  await Promise.all(
    VISTAS_PUBLICABLES.flatMap((v) => [rm(archivoPublicado(id, v), { force: true }), rm(archivoPendiente(id, v), { force: true })])
  ).catch(() => {});
}

async function crear(req, { nombre, clienteId, url, destino = {}, reward = null, unico = null }) {
  const { lastInsertRowid: id } = db
    .prepare(
      `INSERT INTO preview_testigos (nombre, cliente_id, canal, campana, anunciante, url, estado, creado_por, opciones_json, tipo, reward_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      nombre,
      clienteId,
      destino.canal ?? null,
      destino.campana ?? null,
      destino.anunciante ?? null,
      url,
      // Video Reward no captura nada: el navegador arma las pantallas.
      reward ? 'listo' : 'capturando',
      req.user.id,
      JSON.stringify({
        ...(unico ? { unico: true, dispositivo: unico === 'mobile' ? 'mobile' : 'desktop' } : {}),
        marco: true,
        sello: true,
        scroll: { desktop: 0, mobile: 0 },
      }),
      reward ? 'video_reward' : 'web',
      reward ? JSON.stringify(reward) : null
    );
  await mkdir(carpeta(id), { recursive: true });
  return Number(id);
}

async function datosCreacion(body) {
  const clienteId = body?.cliente_id ? Number(body.cliente_id) : null;
  if (clienteId && !db.prepare('SELECT 1 FROM clientes WHERE id = ?').get(clienteId)) {
    throw Object.assign(new Error('Cliente inválido'), { status: 400 });
  }
  const destino = await destinoValido({ clienteId, canal: limpiar(body?.canal, 40) || null, campana: limpiar(body?.campana, 200) || null });
  const nombre = limpiar(body?.nombre, 160) || destino.campana || '';
  if (!nombre) throw Object.assign(new Error('Elige la campaña o escribe un nombre'), { status: 400 });
  return { nombre, clienteId, destino };
}

router.post('/', async (req, res, next) => {
  try {
    const { nombre, clienteId, destino } = await datosCreacion(req.body);
    if (req.body?.tipo === 'video_reward') {
      const id = await crear(req, { nombre, clienteId, url: '', destino, reward: configRewardDefecto() });
      registrarActividad(req, { actor: req.user, accion: 'preview_testigo_crear', detalle: `${nombre} · Video Reward` });
      return res.status(201).json({ testigo: ficha(buscar(id), true) });
    }
    const url = await validarUrlMedio(req.body?.url).catch((e) => {
      throw Object.assign(e, { status: 400 });
    });
    const id = await crear(req, { nombre, clienteId, url, destino, unico: req.body?.dispositivo });
    registrarActividad(req, { actor: req.user, accion: 'preview_testigo_crear', detalle: `${nombre} · ${url}` });
    encolar(id);
    res.status(201).json({ testigo: ficha(buscar(id), true) });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

// --- Apps de Video Reward: demos dibujadas + pantallas reales que sube Raiza --

function listaApps(conQuitadas = false) {
  const reales = db
    .prepare(`SELECT id, nombre, archivo, ancho, alto FROM preview_apps ${conQuitadas ? '' : 'WHERE activo = 1'} ORDER BY nombre COLLATE NOCASE`)
    .all();
  return [
    ...APPS_DEMO.map((a) => ({ clave: `demo:${a.id}`, nombre: a.nombre, genero: a.genero, demo: true })),
    ...reales.map((a) => ({ clave: `app:${a.id}`, id: a.id, nombre: a.nombre, ancho: a.ancho, alto: a.alto, v: a.archivo.slice(0, 8), demo: false })),
  ];
}

// La galería, más la app de este testigo aunque ya la hayan quitado.
function appsPara(t) {
  const usada = parse(t.reward_json, {}).app;
  const activas = listaApps();
  return activas.some((a) => a.clave === usada) ? activas : [...activas, ...listaApps(true).filter((a) => a.clave === usada)];
}

const entero = (v, min, max, defecto) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(Math.max(Math.round(Number(v)), min), max) : defecto);

// Deja la configuración completa y dentro de rango, venga de la base o del
// navegador.
function configReward(c = {}) {
  const demo = APPS_DEMO.find((a) => `demo:${a.id}` === c.app);
  const real = /^app:\d+$/.test(c.app || '') && db.prepare('SELECT 1 FROM preview_apps WHERE id = ?').get(Number(c.app.slice(4)));
  const d = configRewardDefecto(demo);
  return {
    app: demo || real ? c.app : d.app,
    cantidad: entero(c.cantidad, 1, 100000, d.cantidad),
    unidad: RECOMPENSAS.includes(c.unidad) ? c.unidad : d.unidad,
    saldo: entero(c.saldo, 0, 10000000, d.saldo),
    duracion: entero(c.duracion, 5, 180, d.duracion),
    ajuste: c.ajuste === 'completo' ? 'completo' : 'cubrir',
    video: limpiar(c.video, 160) || null,
    seg_inicio: c.seg_inicio == null ? null : Math.max(0, Math.min(Number(c.seg_inicio) || 0, 3600)),
    seg_final: c.seg_final == null ? null : Math.max(0, Math.min(Number(c.seg_final) || 0, 3600)),
  };
}

// Lee una imagen subida (cuerpo binario) y la guarda en `dir`.
async function guardarImagen(req, dir, nombre) {
  const buf = await leerCuerpo(req, MAX_BYTES_PANTALLA);
  const d = dimensiones(buf);
  if (!d || d.mime === 'image/gif') throw Object.assign(new Error(`${nombre} tiene que ser una imagen JPG, PNG o WebP`), { status: 400 });
  if (d.ancho < 200 || d.alto < 200 || d.ancho > 6000 || d.alto > 6000) {
    throw Object.assign(new Error(`${nombre} mide ${d.ancho}×${d.alto}; tiene que medir entre 200 y 6000 px por lado`), { status: 400 });
  }
  const archivo = crypto.randomUUID() + d.ext;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, archivo), buf);
  return { archivo, ...d };
}

function errorDeSubida(err, res, next) {
  if (err.status === 413) return res.status(413).json({ error: `La imagen supera el máximo de ${MAX_BYTES_PANTALLA / 1024 / 1024} MB` });
  if (err.status === 400) return res.status(400).json({ error: err.message });
  return next(err);
}

router.get('/apps', (req, res) => res.json({ apps: listaApps() }));

router.post('/apps', async (req, res, next) => {
  const nombre = nombreDeCabecera(req, 'app').slice(0, 60);
  try {
    const f = await guardarImagen(req, CARPETA_APPS, 'La pantalla');
    if (f.alto <= f.ancho) {
      await rm(path.join(CARPETA_APPS, f.archivo), { force: true });
      return res.status(400).json({ error: 'La captura tiene que ser vertical, tomada desde el celular' });
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO preview_apps (nombre, archivo, mime, ancho, alto, creado_por) VALUES (?, ?, ?, ?, ?, ?)')
      .run(nombre, f.archivo, f.mime, f.ancho, f.alto, req.user.id);
    registrarActividad(req, { actor: req.user, accion: 'preview_testigo_app', detalle: `Agregó la app ${nombre}` });
    res.status(201).json({ clave: `app:${lastInsertRowid}`, apps: listaApps() });
  } catch (err) {
    errorDeSubida(err, res, next);
  }
});

router.get('/apps/:id/pantalla', (req, res) => {
  const a = db.prepare('SELECT archivo, mime FROM preview_apps WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'App no encontrada' });
  enviarImagen(res, a.mime, path.join(CARPETA_APPS, a.archivo));
});

// Sale de la galería, pero la imagen se conserva: puede haber testigos que ya
// la usan.
router.delete('/apps/:id', (req, res) => {
  const a = db.prepare('SELECT nombre FROM preview_apps WHERE id = ? AND activo = 1').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'App no encontrada' });
  db.prepare('UPDATE preview_apps SET activo = 0 WHERE id = ?').run(Number(req.params.id));
  registrarActividad(req, { actor: req.user, accion: 'preview_testigo_app', detalle: `Quitó la app ${a.nombre}` });
  res.json({ apps: listaApps() });
});

router.get('/:id', (req, res) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  res.json({ testigo: ficha(t, true), clientes: clientesConServicios(), ...(t.tipo === 'video_reward' ? { apps: appsPara(t) } : {}) });
});

// Usar las mismas creatividades en otra URL: copia el testigo (nombre,
// cliente, creatividades) y captura el medio nuevo.
router.post('/:id/duplicar', async (req, res, next) => {
  const origen = buscar(req.params.id);
  if (!origen || origen.tipo !== 'web') return res.status(404).json({ error: 'Testigo no encontrado' });
  try {
    const url = await validarUrlMedio(req.body?.url).catch((e) => {
      throw Object.assign(e, { status: 400 });
    });
    const id = await crear(req, {
      nombre: origen.nombre,
      clienteId: origen.cliente_id,
      url,
      destino: { canal: origen.canal, campana: origen.campana, anunciante: origen.anunciante },
    });
    const opciones = parse(origen.opciones_json, {});
    db.prepare('UPDATE preview_testigos SET opciones_json = ? WHERE id = ?').run(
      JSON.stringify({ ...opciones, scroll: { desktop: 0, mobile: 0 } }),
      id
    );
    const creativos = db.prepare('SELECT * FROM preview_testigo_creativos WHERE testigo_id = ? ORDER BY id').all(origen.id);
    for (const c of creativos) {
      const archivo = crypto.randomUUID() + path.extname(c.archivo);
      await copyFile(path.join(carpeta(origen.id), c.archivo), path.join(carpeta(id), archivo));
      db.prepare(
        'INSERT INTO preview_testigo_creativos (testigo_id, nombre, ancho, alto, ancho_px, alto_px, archivo, mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, c.nombre, c.ancho, c.alto, c.ancho_px, c.alto_px, archivo, c.mime);
    }
    registrarActividad(req, { actor: req.user, accion: 'preview_testigo_crear', detalle: `${origen.nombre} · ${url} (copia de #${origen.id})` });
    encolar(id);
    res.status(201).json({ testigo: ficha(buscar(id), true) });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

// Otra pieza en el mismo sitio: testigo nuevo que reutiliza la captura, así no
// hay que esperar otra vez. La pieza se sube después, igual que siempre.
router.post('/:id/otra-pieza', async (req, res, next) => {
  const origen = buscar(req.params.id);
  if (!origen || !esUnico(origen)) return res.status(404).json({ error: 'Testigo no encontrado' });
  if (origen.estado !== 'listo') return res.status(400).json({ error: 'Espera a que termine la captura' });
  const id = await crear(req, {
    nombre: origen.nombre,
    clienteId: origen.cliente_id,
    url: origen.url,
    destino: { canal: origen.canal, campana: origen.campana, anunciante: origen.anunciante },
    unico: req.body?.dispositivo || parse(origen.opciones_json, {}).dispositivo,
  });
  try {
    for (const dev of ['desktop', 'mobile']) await copyFile(path.join(carpeta(origen.id), `${dev}.jpg`), path.join(carpeta(id), `${dev}.jpg`));
    const metas = ['desktop', 'mobile'].map((dev) => {
      const m = parse(origen[`${dev}_json`], null);
      return m && JSON.stringify({ ...m, espacios: m.espacios.filter((e) => e.origen === 'detectado') });
    });
    db.prepare("UPDATE preview_testigos SET estado = 'listo', desktop_json = ?, mobile_json = ?, titulo_pagina = ?, capturado_at = ? WHERE id = ?").run(
      ...metas, origen.titulo_pagina, origen.capturado_at, id
    );
    registrarActividad(req, { actor: req.user, accion: 'preview_testigo_crear', detalle: `${origen.nombre} · ${origen.url} (misma captura que #${origen.id})` });
    res.status(201).json({ testigo: ficha(buscar(id), true) });
  } catch (err) {
    db.prepare('DELETE FROM preview_testigos WHERE id = ?').run(id);
    await rm(carpeta(id), { recursive: true, force: true }).catch(() => {});
    next(err);
  }
});

router.post('/:id/capturar', (req, res) => {
  const t = buscar(req.params.id);
  if (!t || t.tipo !== 'web') return res.status(404).json({ error: 'Testigo no encontrado' });
  if (t.estado !== 'capturando') {
    db.prepare("UPDATE preview_testigos SET estado = 'capturando', error = NULL, updated_at = datetime('now') WHERE id = ?").run(t.id);
  }
  encolar(t.id);
  res.json({ testigo: ficha(buscar(t.id), true) });
});

function espaciosValidos(lista, meta) {
  if (!Array.isArray(lista) || !meta) return null;
  const tamanos = FORMATOS_TESTIGO.map((f) => `${f.ancho}x${f.alto}`);
  const out = [];
  const ids = new Set();
  for (const e of lista.slice(0, 60)) {
    const id = limpiar(e?.id, 20);
    const w = Number(e?.w);
    const h = Number(e?.h);
    if (!/^[a-z0-9_-]+$/i.test(id) || ids.has(id) || !tamanos.includes(`${w}x${h}`)) continue;
    const x = Math.round(Math.min(Math.max(Number(e.x) || 0, 0), Math.max(0, meta.ancho - w)));
    const y = Math.round(Math.min(Math.max(Number(e.y) || 0, 0), Math.max(0, meta.alto - h)));
    ids.add(id);
    out.push({ id, w, h, x, y, origen: e.origen === 'detectado' ? 'detectado' : 'manual' });
  }
  return out;
}

router.patch('/:id', async (req, res, next) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  const b = req.body || {};
  const cambios = {};
  // Cliente / servicio / campaña: si cambia algo de los 3 en un testigo ya
  // publicado, sale del hub (la lámina lleva el nombre de la campaña y el
  // cliente) y Raiza lo vuelve a publicar en su lugar nuevo.
  let sacarDelHub = false;
  if (b.cliente_id !== undefined || b.canal !== undefined || b.campana !== undefined) {
    const clienteId = b.cliente_id !== undefined ? (b.cliente_id ? Number(b.cliente_id) : null) : t.cliente_id;
    if (clienteId && !db.prepare('SELECT 1 FROM clientes WHERE id = ?').get(clienteId)) return res.status(400).json({ error: 'Cliente inválido' });
    const canal = b.canal !== undefined ? limpiar(b.canal, 40) || null : t.canal;
    const campana = b.campana !== undefined ? limpiar(b.campana, 200) || null : t.campana;
    let destino;
    try {
      destino = await destinoValido({ clienteId, canal, campana });
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.message });
      return next(err);
    }
    cambios.cliente_id = clienteId;
    Object.assign(cambios, destino);
    if (destino.campana) cambios.nombre = destino.campana;
    sacarDelHub = !!t.publicado_at && (clienteId !== t.cliente_id || destino.canal !== t.canal || destino.campana !== t.campana);
  }
  if (b.nombre !== undefined) {
    const n = limpiar(b.nombre);
    if (!n) return res.status(400).json({ error: 'El nombre no puede quedar vacío' });
    cambios.nombre = n;
  }
  for (const dev of ['desktop', 'mobile']) {
    if (b[`${dev}_espacios`] === undefined) continue;
    const meta = parse(t[`${dev}_json`], null);
    const esp = espaciosValidos(b[`${dev}_espacios`], meta);
    if (esp) cambios[`${dev}_json`] = JSON.stringify({ ...meta, espacios: esp });
  }
  if (b.asignaciones && typeof b.asignaciones === 'object') {
    const validos = new Set(db.prepare('SELECT id FROM preview_testigo_creativos WHERE testigo_id = ?').all(t.id).map((r) => r.id));
    const asig = {};
    for (const [k, v] of Object.entries(b.asignaciones).slice(0, 120)) {
      if (!/^[a-z0-9_-]{1,20}$/i.test(k)) continue;
      if (v === null) asig[k] = null;
      else if (validos.has(Number(v))) asig[k] = Number(v);
    }
    if (esUnico(t)) {
      const puestos = Object.keys(asig).filter((k) => asig[k]);
      for (const k of Object.keys(asig)) if (k !== puestos.at(-1)) delete asig[k];
    }
    cambios.asignaciones_json = JSON.stringify(asig);
  }
  if (b.opciones && typeof b.opciones === 'object') {
    const o = b.opciones;
    const pos = (v) => Math.min(Math.max(Math.round(Number(v) || 0), 0), 20000);
    const previas = parse(t.opciones_json, {});
    cambios.opciones_json = JSON.stringify({
      ...(previas.unico ? { unico: true, dispositivo: previas.dispositivo } : {}),
      marco: o.marco !== false,
      sello: o.sello !== false,
      scroll: { desktop: pos(o.scroll?.desktop), mobile: pos(o.scroll?.mobile) },
    });
  }
  if (t.tipo === 'video_reward' && b.reward && typeof b.reward === 'object') {
    cambios.reward_json = JSON.stringify(configReward({ ...parse(t.reward_json, {}), ...b.reward }));
  }
  const cambiaDispositivo = esUnico(t) && VIEWPORT_TESTIGO[b.dispositivo] && b.dispositivo !== parse(t.opciones_json, {}).dispositivo;
  if (cambiaDispositivo) {
    cambios.opciones_json = JSON.stringify({ ...parse(cambios.opciones_json || t.opciones_json, {}), dispositivo: b.dispositivo });
  }
  const cols = Object.keys(cambios);
  if (cols.length) {
    db.prepare(`UPDATE preview_testigos SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(
      ...cols.map((c) => cambios[c]),
      t.id
    );
  }
  if (cambiaDispositivo) autoAsignar(t.id, true);
  if (sacarDelHub) {
    await despublicar(t.id);
    registrarActividad(req, { actor: req.user, accion: 'preview_testigo_despublicar', detalle: `${t.nombre} · ${t.url} (cambió de campaña)` });
  }
  res.json({ testigo: ficha(buscar(t.id), true), sacado_del_hub: sacarDelHub });
});

// --- Publicar en el hub del cliente -----------------------------------------
// El navegador arma las imágenes (igual que al descargar) y las sube una por
// una a pendiente-<vista>.png; "publicar" las pasa a publicado-<vista>.png de
// una vez, así el cliente nunca ve una mezcla de versión vieja y nueva.

router.post('/:id/publicado/:vista', async (req, res, next) => {
  const t = buscar(req.params.id);
  const vista = req.params.vista;
  if (!t || !VISTAS_PUBLICABLES.includes(vista)) return res.status(404).json({ error: 'Testigo no encontrado' });
  if (Number(req.get('content-length') || 0) > MAX_BYTES_PUBLICADO) return res.status(413).json({ error: 'La imagen es demasiado grande' });
  try {
    const buf = await leerCuerpo(req, MAX_BYTES_PUBLICADO);
    if (dimensiones(buf)?.mime !== 'image/png') return res.status(400).json({ error: 'La imagen del testigo no es un PNG válido' });
    await mkdir(carpeta(t.id), { recursive: true });
    await writeFile(archivoPendiente(t.id, vista), buf);
    res.status(201).json({ ok: true });
  } catch (err) {
    if (err.status === 413) return res.status(413).json({ error: 'La imagen es demasiado grande' });
    next(err);
  }
});

// Los pasos del video necesitan su cuadro o la captura real de ese paso.
function rewardCompleto(id) {
  const claves = new Set(db.prepare('SELECT clave FROM preview_testigo_piezas WHERE testigo_id = ?').all(id).map((p) => p.clave));
  return ['inicio', 'final'].every((p) => claves.has(`video_${p}`) || claves.has(`paso_${p}`));
}

router.post('/:id/publicar', async (req, res, next) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  if (t.estado !== 'listo') return res.status(400).json({ error: 'Espera a que termine la captura' });
  if (!t.cliente_id || !t.canal || !t.campana) {
    return res.status(400).json({ error: 'Elige cliente, servicio y campaña antes de publicar' });
  }
  const pedidas = Array.isArray(req.body?.vistas) ? req.body.vistas.filter((v) => VISTAS_PUBLICABLES.includes(v)) : [];
  if (!pedidas.length) return res.status(400).json({ error: 'No hay imágenes para publicar' });
  if (t.tipo === 'video_reward' && !rewardCompleto(t.id)) {
    return res.status(400).json({ error: 'Falta el video: súbelo antes de publicar' });
  }
  if (esUnico(t) && !Object.values(parse(t.asignaciones_json, {})).some(Boolean)) {
    return res.status(400).json({ error: 'Falta colocar el banner en el sitio antes de publicar' });
  }
  try {
    for (const v of pedidas) {
      await access(archivoPendiente(t.id, v)).catch(() => {
        throw Object.assign(new Error('Falta subir una de las imágenes. Vuelve a publicar.'), { status: 400 });
      });
    }
    for (const v of VISTAS_PUBLICABLES) {
      if (pedidas.includes(v)) await rename(archivoPendiente(t.id, v), archivoPublicado(t.id, v));
      else await rm(archivoPublicado(t.id, v), { force: true });
    }
    const primera = !t.publicado_at;
    db.prepare(
      "UPDATE preview_testigos SET publicado_at = datetime('now'), publicado_por = ?, publicado_vistas = ? WHERE id = ?"
    ).run(req.user.id, JSON.stringify(pedidas), t.id);
    registrarActividad(req, {
      actor: req.user,
      accion: 'preview_testigo_publicar',
      detalle: `${t.cliente_nombre} · ${t.canal_nombre || t.canal} · ${t.campana} · ${t.url || 'Video Reward'}${primera ? '' : ' (actualizado)'}`,
    });
    res.json({ testigo: ficha(buscar(t.id), true) });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

router.post('/:id/despublicar', async (req, res) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  await despublicar(t.id);
  registrarActividad(req, { actor: req.user, accion: 'preview_testigo_despublicar', detalle: `${t.campana || t.nombre} · ${t.url}` });
  res.json({ testigo: ficha(buscar(t.id), true) });
});

// Vista previa (para Admin) de una imagen tal como la ve el cliente.
router.get('/:id/publicado/:vista', (req, res) => {
  const t = buscar(req.params.id);
  const vista = req.params.vista;
  if (!t?.publicado_at || !parse(t.publicado_vistas, []).includes(vista)) return res.status(404).json({ error: 'No publicado' });
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.type('image/png').sendFile(archivoPublicado(t.id, vista));
});

router.delete('/:id', async (req, res) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  const i = cola.indexOf(t.id);
  if (i > 0) cola.splice(i, 1);
  for (const tabla of ['preview_testigo_creativos', 'preview_testigo_tags', 'preview_testigo_piezas']) {
    db.prepare(`DELETE FROM ${tabla} WHERE testigo_id = ?`).run(t.id);
  }
  db.prepare('DELETE FROM preview_testigos WHERE id = ?').run(t.id);
  if (i !== 0) await rm(carpeta(t.id), { recursive: true, force: true }).catch(() => {});
  registrarActividad(req, { actor: req.user, accion: 'preview_testigo_borrar', detalle: `${t.nombre} · ${t.url}` });
  res.json({ ok: true });
});

router.get('/:id/captura/:dev', (req, res) => {
  const t = buscar(req.params.id);
  const dev = req.params.dev;
  if (!t || !['desktop', 'mobile'].includes(dev) || !t[`${dev}_json`]) return res.status(404).json({ error: 'Captura no encontrada' });
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.type('image/jpeg').sendFile(path.join(carpeta(t.id), `${dev}.jpg`));
});

// --- Creatividades -----------------------------------------------------------

// Tamaño en px leyendo la cabecera del archivo (PNG, JPG, GIF, WebP). Sirve
// además como validación de que es una imagen de verdad.
function dimensiones(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { mime: 'image/png', ext: '.png', ancho: buf.readUInt32BE(16), alto: buf.readUInt32BE(20) };
  }
  if (buf.length > 10 && buf.toString('ascii', 0, 3) === 'GIF') {
    return { mime: 'image/gif', ext: '.gif', ancho: buf.readUInt16LE(6), alto: buf.readUInt16LE(8) };
  }
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const tipo = buf.toString('ascii', 12, 16);
    if (tipo === 'VP8X') return { mime: 'image/webp', ext: '.webp', ancho: 1 + buf.readUIntLE(24, 3), alto: 1 + buf.readUIntLE(27, 3) };
    if (tipo === 'VP8 ') return { mime: 'image/webp', ext: '.webp', ancho: buf.readUInt16LE(26) & 0x3fff, alto: buf.readUInt16LE(28) & 0x3fff };
    if (tipo === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { mime: 'image/webp', ext: '.webp', ancho: (b & 0x3fff) + 1, alto: ((b >> 14) & 0x3fff) + 1 };
    }
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const m = buf[i + 1];
      const largo = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
        return { mime: 'image/jpeg', ext: '.jpg', alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) };
      }
      i += 2 + largo;
    }
  }
  return null;
}

function leerCuerpo(req, max = MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let bytes = 0;
    req.on('data', (c) => {
      bytes += c.length;
      if (bytes > max) {
        reject(Object.assign(new Error('grande'), { status: 413 }));
        req.destroy();
        return;
      }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

function nombreDeCabecera(req, defecto) {
  let nombre;
  try {
    nombre = decodeURIComponent(String(req.get('X-Nombre-Archivo') || '')).trim();
  } catch {
    nombre = '';
  }
  return nombre.replace(/[\\/\r\n"]/g, '_').slice(0, 160) || defecto;
}

function enviarImagen(res, mime, archivo) {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.type(mime).sendFile(archivo);
}

router.post('/:id/creativos', async (req, res, next) => {
  const t = buscar(req.params.id);
  if (!t) return res.status(404).json({ error: 'Testigo no encontrado' });
  const nombre = nombreDeCabecera(req, 'creatividad');
  if (Number(req.get('content-length') || 0) > MAX_BYTES) {
    return res.status(413).json({ error: `${nombre} supera el máximo de ${TESTIGO_MAX_MB} MB` });
  }
  try {
    const buf = await leerCuerpo(req);
    const d = dimensiones(buf);
    if (!d) return res.status(400).json({ error: `${nombre} no es una imagen JPG, PNG, GIF o WebP` });
    const f = formatoDeCreatividad(d.ancho, d.alto);
    if (!f) {
      const lista = FORMATOS_TESTIGO.map((x) => `${x.ancho}×${x.alto}`).join(', ');
      return res.status(400).json({ error: `${nombre} mide ${d.ancho}×${d.alto}. Los tamaños aceptados son ${lista}, o más grandes con la misma proporción.` });
    }
    const archivo = crypto.randomUUID() + d.ext;
    await mkdir(carpeta(t.id), { recursive: true });
    await writeFile(path.join(carpeta(t.id), archivo), buf);
    const { lastInsertRowid } = db
      .prepare(
        'INSERT INTO preview_testigo_creativos (testigo_id, nombre, ancho, alto, ancho_px, alto_px, archivo, mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(t.id, nombre, f.ancho, f.alto, d.ancho, d.alto, archivo, d.mime);
    db.prepare("UPDATE preview_testigos SET updated_at = datetime('now') WHERE id = ?").run(t.id);
    if (esUnico(t)) {
      await quitarTags(t.id);
      await dejarSoloPieza(t.id, Number(lastInsertRowid));
    }
    autoAsignar(t.id);
    res.status(201).json({ creativo_id: Number(lastInsertRowid), testigo: ficha(buscar(t.id), true) });
  } catch (err) {
    if (err.status === 413) return res.status(413).json({ error: `${nombre} supera el máximo de ${TESTIGO_MAX_MB} MB` });
    next(err);
  }
});

router.get('/:id/creativos/:cid', (req, res) => {
  const c = db
    .prepare('SELECT * FROM preview_testigo_creativos WHERE id = ? AND testigo_id = ?')
    .get(Number(req.params.cid), Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Creatividad no encontrada' });
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.type(c.mime).sendFile(path.join(carpeta(c.testigo_id), c.archivo));
});

router.delete('/:id/creativos/:cid', async (req, res) => {
  const c = db
    .prepare('SELECT * FROM preview_testigo_creativos WHERE id = ? AND testigo_id = ?')
    .get(Number(req.params.cid), Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Creatividad no encontrada' });
  db.prepare('DELETE FROM preview_testigo_creativos WHERE id = ?').run(c.id);
  db.prepare('UPDATE preview_testigo_tags SET creativo_id = NULL, cuadro = NULL WHERE creativo_id = ?').run(c.id);
  const t = db.prepare('SELECT asignaciones_json FROM preview_testigos WHERE id = ?').get(c.testigo_id);
  const asig = Object.fromEntries(Object.entries(parse(t.asignaciones_json, {})).filter(([, v]) => v !== c.id));
  db.prepare("UPDATE preview_testigos SET asignaciones_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(asig), c.testigo_id);
  autoAsignar(c.testigo_id);
  await rm(path.join(carpeta(c.testigo_id), c.archivo), { force: true }).catch(() => {});
  res.json({ testigo: ficha(buscar(c.testigo_id), true) });
});

// --- Creatividades en tag -----------------------------------------------------

const buscarTag = (req) =>
  db.prepare('SELECT * FROM preview_testigo_tags WHERE id = ? AND testigo_id = ?').get(Number(req.params.tid), Number(req.params.id));

const archivoCuadro = (g, n) => path.join(carpeta(g.testigo_id), `tag-${g.id}-${n}.png`);

const borrarCuadros = (g) =>
  Promise.all(parse(g.cuadros_json, []).map((c) => rm(archivoCuadro(g, c.n), { force: true }))).catch(() => {});

async function cargarTag(tagId) {
  const g = db.prepare('SELECT * FROM preview_testigo_tags WHERE id = ?').get(tagId);
  if (!g) return;
  try {
    const r = await enTurno(() => fotografiarTag({ tag: g.tag, ancho: g.ancho, alto: g.alto, dir: carpeta(g.testigo_id), prefijo: `tag-${g.id}` }));
    // Lo quitaron o reemplazaron mientras cargaba.
    if (!db.prepare('SELECT 1 FROM preview_testigo_tags WHERE id = ?').get(g.id)) {
      return void (await borrarCuadros({ ...g, cuadros_json: JSON.stringify(r.cuadros) }));
    }
    if (r.vacio) {
      await borrarCuadros({ ...g, cuadros_json: JSON.stringify(r.cuadros) });
      throw Object.assign(new Error('vacio'), { vacio: true });
    }
    db.prepare("UPDATE preview_testigo_tags SET estado = 'listo', error = NULL, cuadros_json = ?, cargado_at = datetime('now') WHERE id = ?").run(
      JSON.stringify(r.cuadros),
      g.id
    );
    // Un solo banner: queda puesto el último momento con anuncio; Raiza lo puede
    // cambiar.
    if (esUnico(buscar(g.testigo_id))) await elegirCuadro(g, r.cuadros.filter((c) => !c.vacio).at(-1).n);
  } catch (err) {
    if (!err.vacio) console.error(`[preview-testigos] tag ${tagId} falló:`, err.message);
    db.prepare("UPDATE preview_testigo_tags SET estado = 'error', error = ?, cuadros_json = NULL WHERE id = ?").run(
      err.vacio
        ? 'El tag no mostró ningún anuncio. Suele pasar si está segmentado a un país, si la campaña no está activa o si falta código. Puedes subir la imagen.'
        : 'No se pudo cargar el tag. Prueba de nuevo o sube la imagen.',
      tagId
    );
  }
}

router.post('/:id/tags', async (req, res) => {
  const t = buscar(req.params.id);
  if (!t || t.tipo !== 'web') return res.status(404).json({ error: 'Testigo no encontrado' });
  const tag = String(req.body?.tag ?? '').trim();
  if (!/<\s*[a-z]/i.test(tag)) return res.status(400).json({ error: 'Pega el tag completo, tal como lo mandaron (empieza con < )' });
  if (tag.length > TAG_MAX_CARACTERES) return res.status(400).json({ error: 'El tag es demasiado largo' });
  if (db.prepare('SELECT COUNT(*) AS n FROM preview_testigo_tags WHERE testigo_id = ?').get(t.id).n >= MAX_TAGS) {
    return res.status(400).json({ error: `Un testigo puede tener hasta ${MAX_TAGS} tags` });
  }
  const f = req.body?.ancho
    ? FORMATOS_TESTIGO.find((x) => x.ancho === Number(req.body.ancho) && x.alto === Number(req.body.alto))
    : tamanoDeTag(tag);
  if (!f) return res.status(400).json({ error: 'Elige el tamaño del tag' });
  if (esUnico(t)) await quitarTags(t.id);
  const nombre = limpiar(req.body?.nombre, 120) || `Tag ${f.ancho}×${f.alto}`;
  const { lastInsertRowid } = db
    .prepare('INSERT INTO preview_testigo_tags (testigo_id, nombre, ancho, alto, tag) VALUES (?, ?, ?, ?, ?)')
    .run(t.id, nombre, f.ancho, f.alto, tag);
  cargarTag(Number(lastInsertRowid));
  res.status(201).json({ testigo: ficha(buscar(t.id), true) });
});

router.post('/:id/tags/:tid/recargar', async (req, res) => {
  const g = buscarTag(req);
  if (!g) return res.status(404).json({ error: 'Tag no encontrado' });
  if (g.estado !== 'cargando') {
    await borrarCuadros(g);
    db.prepare("UPDATE preview_testigo_tags SET estado = 'cargando', error = NULL, cuadros_json = NULL, cuadro = NULL WHERE id = ?").run(g.id);
    cargarTag(g.id);
  }
  res.json({ testigo: ficha(buscar(g.testigo_id), true) });
});

router.get('/:id/tags/:tid/cuadros/:n', (req, res) => {
  const g = buscarTag(req);
  const n = Number(req.params.n);
  if (!g || !parse(g.cuadros_json, []).some((c) => c.n === n)) return res.status(404).json({ error: 'Foto no encontrada' });
  enviarImagen(res, 'image/png', archivoCuadro(g, n));
});

// La foto elegida pasa a ser la creatividad del tag; desde ahí todo sigue igual
// que con una imagen subida. Si ya había elegido otra, la reemplaza en los
// mismos espacios.
async function elegirCuadro(g, n) {
  const archivo = `${crypto.randomUUID()}.png`;
  await copyFile(archivoCuadro(g, n), path.join(carpeta(g.testigo_id), archivo));
  const anterior = g.creativo_id ? db.prepare('SELECT * FROM preview_testigo_creativos WHERE id = ?').get(g.creativo_id) : null;
  const nuevo = db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        "INSERT INTO preview_testigo_creativos (testigo_id, nombre, ancho, alto, ancho_px, alto_px, archivo, mime) VALUES (?, ?, ?, ?, ?, ?, ?, 'image/png')"
      )
      .run(g.testigo_id, g.nombre, g.ancho, g.alto, g.ancho * 2, g.alto * 2, archivo);
    const nuevo = Number(lastInsertRowid);
    if (anterior) {
      const { asignaciones_json: a } = db.prepare('SELECT asignaciones_json FROM preview_testigos WHERE id = ?').get(g.testigo_id);
      const asig = Object.fromEntries(Object.entries(parse(a, {})).map(([k, v]) => [k, v === anterior.id ? nuevo : v]));
      db.prepare('UPDATE preview_testigos SET asignaciones_json = ? WHERE id = ?').run(JSON.stringify(asig), g.testigo_id);
      db.prepare('DELETE FROM preview_testigo_creativos WHERE id = ?').run(anterior.id);
    }
    db.prepare('UPDATE preview_testigo_tags SET creativo_id = ?, cuadro = ? WHERE id = ?').run(nuevo, n, g.id);
    db.prepare("UPDATE preview_testigos SET updated_at = datetime('now') WHERE id = ?").run(g.testigo_id);
    return nuevo;
  })();
  if (anterior) await rm(path.join(carpeta(g.testigo_id), anterior.archivo), { force: true }).catch(() => {});
  if (esUnico(buscar(g.testigo_id))) await dejarSoloPieza(g.testigo_id, nuevo);
  autoAsignar(g.testigo_id);
}

router.post('/:id/tags/:tid/elegir', async (req, res, next) => {
  const g = buscarTag(req);
  const n = Number(req.body?.cuadro);
  if (!g || !parse(g.cuadros_json, []).some((c) => c.n === n)) return res.status(404).json({ error: 'Foto no encontrada' });
  try {
    await elegirCuadro(g, n);
    res.json({ testigo: ficha(buscar(g.testigo_id), true) });
  } catch (err) {
    next(err);
  }
});

// Quita el tag y sus fotos. La creatividad que salió de él se conserva.
router.delete('/:id/tags/:tid', async (req, res) => {
  const g = buscarTag(req);
  if (!g) return res.status(404).json({ error: 'Tag no encontrado' });
  if (g.estado === 'cargando') return res.status(400).json({ error: 'Espera a que termine de cargar' });
  db.prepare('DELETE FROM preview_testigo_tags WHERE id = ?').run(g.id);
  await borrarCuadros(g);
  res.json({ testigo: ficha(buscar(g.testigo_id), true) });
});

// --- Piezas de Video Reward ---------------------------------------------------
// video_inicio / video_final: cuadros del video, que saca el navegador (el
// video no se sube). paso_<id>: captura real de ese paso, tomada en la app.

const CLAVES_PIEZA = new Set(['video_inicio', 'video_final', ...PASOS_REWARD.map((p) => `paso_${p.id}`)]);

function buscarReward(req, res) {
  const t = buscar(req.params.id);
  if (t?.tipo === 'video_reward' && CLAVES_PIEZA.has(req.params.clave)) return t;
  res.status(404).json({ error: 'Testigo no encontrado' });
  return null;
}

router.put('/:id/piezas/:clave', async (req, res, next) => {
  const t = buscarReward(req, res);
  if (!t) return;
  const clave = req.params.clave;
  try {
    const f = await guardarImagen(req, carpeta(t.id), clave.startsWith('video_') ? 'El cuadro del video' : 'La captura');
    const previa = db.prepare('SELECT archivo FROM preview_testigo_piezas WHERE testigo_id = ? AND clave = ?').get(t.id, clave);
    db.prepare('INSERT OR REPLACE INTO preview_testigo_piezas (testigo_id, clave, archivo, mime, ancho, alto) VALUES (?, ?, ?, ?, ?, ?)').run(
      t.id, clave, f.archivo, f.mime, f.ancho, f.alto
    );
    db.prepare("UPDATE preview_testigos SET updated_at = datetime('now') WHERE id = ?").run(t.id);
    if (previa) await rm(path.join(carpeta(t.id), previa.archivo), { force: true }).catch(() => {});
    res.json({ testigo: ficha(buscar(t.id), true) });
  } catch (err) {
    errorDeSubida(err, res, next);
  }
});

router.get('/:id/piezas/:clave', (req, res) => {
  const t = buscarReward(req, res);
  if (!t) return;
  const p = db.prepare('SELECT archivo, mime FROM preview_testigo_piezas WHERE testigo_id = ? AND clave = ?').get(t.id, req.params.clave);
  if (!p) return res.status(404).json({ error: 'Imagen no encontrada' });
  enviarImagen(res, p.mime, path.join(carpeta(t.id), p.archivo));
});

router.delete('/:id/piezas/:clave', async (req, res) => {
  const t = buscarReward(req, res);
  if (!t) return;
  const p = db.prepare('SELECT archivo FROM preview_testigo_piezas WHERE testigo_id = ? AND clave = ?').get(t.id, req.params.clave);
  if (p) {
    db.prepare('DELETE FROM preview_testigo_piezas WHERE testigo_id = ? AND clave = ?').run(t.id, req.params.clave);
    db.prepare("UPDATE preview_testigos SET updated_at = datetime('now') WHERE id = ?").run(t.id);
    await rm(path.join(carpeta(t.id), p.archivo), { force: true }).catch(() => {});
  }
  res.json({ testigo: ficha(buscar(t.id), true) });
});

export default router;
