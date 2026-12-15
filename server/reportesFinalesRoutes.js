import { Router } from 'express';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { requireUser } from './middleware.js';
import { registrarActividad } from './activityLog.js';
import { getDirDeCanal, getClienteIdsVisibles } from './dataAccess.js';
import { archivoPublicado } from './previewTestigosArchivos.js';
import {
  ARCHIVO_VALIDO,
  CANALES_SIN_REPORTE,
  DATA_DIR,
  REPORTES_DIR,
  carpetaReporte,
  claveCampana,
  conEntrega,
  estadoFin,
  mapaFechasFin,
  ultimoDiaConEntrega,
  leerJson,
  nombreDescarga,
  puedeReportesFinales,
} from './reportesFinales.js';
import db from './db.js';

// Admin > Reportes Finales. Ver reportesFinales.js para el flujo completo.
// El generador (Python, diseño Signal) vive junto al de presentaciones, en
// /opt/mediaudience-presentaciones/deck/reporte_final.py, y usa su venv.

const PRESENTACIONES_DIR = process.env.PRESENTACIONES_DIR || '/opt/mediaudience-presentaciones';
const DECK_DIR = path.join(PRESENTACIONES_DIR, 'deck');
const PYTHON = path.join(PRESENTACIONES_DIR, 'venv', 'bin', 'python');
const LO_PERFIL = `file://${path.join(PRESENTACIONES_DIR, 'lo-perfil')}`;
const MAX_SEGUNDOS = 420;

const OBJETIVOS = ['impresiones', 'clics', 'vistas', 'alcance'];
const MONEDAS = ['US$', 'S/', 'MXN$', 'COP$', 'CLP$'];

const router = Router();
router.use(requireUser);
router.use((req, res, next) => {
  if (!puedeReportesFinales(req.user)) return res.status(403).json({ error: 'No autorizado' });
  next();
});

// Admin/Super Admin ven todos los clientes; el Ejecutivo Comercial solo los
// de su país / asignados (mismas reglas que Rendimiento General).
function clientesPermitidos(user) {
  return ['super_admin', 'admin'].includes(user.rol) ? null : new Set(getClienteIdsVisibles(user));
}
const puedeCliente = (user, clienteId) => {
  const ids = clientesPermitidos(user);
  return !ids || ids.has(Number(clienteId));
};

// Cada ruta /:id verifica que el reporte sea de un cliente que el usuario ve.
router.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const r = db.prepare('SELECT cliente_id FROM reportes_finales WHERE id = ?').get(Number(id));
  if (r && !puedeCliente(req.user, r.cliente_id)) return res.status(404).json({ error: 'Reporte no encontrado' });
  next();
});

// Un reporte que quedó "generando" cuando se reinició el backend no va a
// terminar nunca: se marca como error para poder reintentarlo.
db.prepare(
  "UPDATE reportes_finales SET estado = 'error', fase = NULL, error = 'Se interrumpió (reinicio del servidor). Vuelve a generarlo.' WHERE estado = 'generando'"
).run();

const nombreCanal = (slug) => db.prepare('SELECT nombre FROM canales WHERE slug = ?').get(slug)?.nombre ?? slug;

function parse(json, porDefecto) {
  try {
    return json ? JSON.parse(json) : porDefecto;
  } catch {
    return porDefecto;
  }
}

function filaPublica(r) {
  if (!r) return null;
  return {
    id: r.id,
    tipo: r.tipo === 'parcial' ? 'parcial' : 'final',
    corte: r.corte,
    clienteId: r.cliente_id,
    canal: r.canal,
    campana: r.campana,
    anunciante: r.anunciante,
    estado: r.estado,
    fase: r.fase,
    error: r.error,
    entrega: parse(r.entrega_json, {}),
    analisis: parse(r.analisis_json, null),
    analisisInfo: parse(r.analisis_info, null),
    borradorAt: r.borrador_at,
    borradorPor: r.borrador_por_nombre ?? null,
    borradorLaminas: r.borrador_laminas,
    publicadoAt: r.publicado_at,
    publicadoPor: r.publicado_por_nombre ?? null,
    publicadoLaminas: r.publicado_laminas,
    hayCambiosSinPublicar: !!r.borrador_at && (!r.publicado_at || r.borrador_at > r.publicado_at),
  };
}

const SELECT_REPORTE = `
  SELECT r.*, ub.nombre AS borrador_por_nombre, up.nombre AS publicado_por_nombre
  FROM reportes_finales r
  LEFT JOIN users ub ON ub.id = r.borrador_por
  LEFT JOIN users up ON up.id = r.publicado_por
`;
const reporte = (id) => db.prepare(`${SELECT_REPORTE} WHERE r.id = ?`).get(Number(id));

async function filasCampana(clienteId, slug, campana) {
  const dir = getDirDeCanal(slug);
  if (!dir) return null;
  const base = path.join(DATA_DIR, 'clientes', String(clienteId), dir);
  const [diario, geo, testigo] = await Promise.all(['diario', 'geo', 'testigo'].map((k) => leerJson(path.join(base, `${k}.json`))));
  const deLa = (rows) => (rows ?? []).filter((r) => r.campana === campana);
  return { diario: deLa(diario), geo: deLa(geo), testigo: deLa(testigo) };
}

function resumir(rows) {
  // Sin las filas en cero que el equipo deja cargadas para los días que faltan.
  const conDatos = rows.filter(conEntrega);
  const fechas = (conDatos.length ? conDatos : rows).map((r) => r.fecha).filter(Boolean).sort();
  const suma = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  return {
    anunciante: rows[0]?.anunciante ?? '',
    // Con varias piezas (un motivo por pieza) el nombre sale del código de la campaña.
    motivo: new Set(rows.map((r) => r.motivo)).size === 1 ? rows[0].motivo ?? '' : '',
    inicio: fechas[0] ?? null,
    fin: fechas[fechas.length - 1] ?? null,
    imp: suma('impresionesTotales'),
    cli: suma('clicsTotales'),
    vis: suma('vistasTotales'),
    formatos: [...new Set(rows.map((r) => r.formato).filter(Boolean))],
  };
}

// Fecha de fin cargada (Rendimiento General) y estado de la campaña.
function finDeCampana(clienteId, canal, campana, ultimoDato) {
  const f = db
    .prepare('SELECT fecha_fin FROM campana_fechas_fin WHERE cliente_id = ? AND canal = ? AND campana = ?')
    .get(clienteId, canal, campana)?.fecha_fin;
  return estadoFin(ultimoDato, f ?? null);
}

const reportesDeCampana = (clienteId, canal, campana) =>
  db.prepare(`${SELECT_REPORTE} WHERE r.cliente_id = ? AND r.canal = ? AND r.campana = ? ORDER BY r.id DESC`).all(clienteId, canal, campana);

// Todas las campañas de los clientes activos (que el usuario ve), con su
// estado según la fecha de fin y sus reportes: el final (uno) y los parciales.
router.get('/campanas', async (req, res, next) => {
  try {
    const permitidos = clientesPermitidos(req.user);
    const contratos = db
      .prepare(
        `SELECT cc.cliente_id, cc.canal, c.nombre AS cliente, c.pais, p.nombre AS pais_nombre
         FROM cliente_canales cc JOIN clientes c ON c.id = cc.cliente_id AND c.activo = 1
         LEFT JOIN paises p ON p.codigo = c.pais`
      )
      .all()
      .filter((r) => !CANALES_SIN_REPORTE.has(r.canal) && getDirDeCanal(r.canal) && (!permitidos || permitidos.has(r.cliente_id)));
    const reportes = new Map();
    for (const r of db.prepare(`${SELECT_REPORTE} ORDER BY r.id DESC`).all()) {
      const k = claveCampana(r.cliente_id, r.canal, r.campana);
      if (!reportes.has(k)) reportes.set(k, []);
      reportes.get(k).push(r);
    }
    const fechas = mapaFechasFin();
    const salida = [];
    for (const k of contratos) {
      const diario = await leerJson(path.join(DATA_DIR, 'clientes', String(k.cliente_id), getDirDeCanal(k.canal), 'diario.json'));
      const porCampana = new Map();
      for (const r of diario ?? []) {
        if (!r?.campana) continue;
        if (!porCampana.has(r.campana)) porCampana.set(r.campana, []);
        porCampana.get(r.campana).push(r);
      }
      for (const [campana, rows] of porCampana) {
        const clave = claveCampana(k.cliente_id, k.canal, campana);
        const reps = reportes.get(clave) ?? [];
        const info = resumir(rows);
        const fin = estadoFin(info.fin, fechas.get(clave) ?? null);
        salida.push({
          clienteId: k.cliente_id,
          cliente: k.cliente,
          pais: k.pais,
          paisNombre: k.pais_nombre,
          canal: k.canal,
          canalNombre: nombreCanal(k.canal),
          campana,
          ...info,
          estadoFin: fin,
          final: filaPublica(reps.find((r) => r.tipo !== 'parcial')),
          parciales: reps.filter((r) => r.tipo === 'parcial').map(filaPublica),
        });
      }
    }
    salida.sort((a, b) => String(b.fin).localeCompare(String(a.fin)) || a.cliente.localeCompare(b.cliente, 'es'));
    res.json({ campanas: salida, iaConfigurada: !!process.env.ANTHROPIC_API_KEY });
  } catch (err) {
    next(err);
  }
});

async function metaVersion(id, tipo) {
  return leerJson(path.join(carpetaReporte(id, tipo), 'meta.json'));
}

router.get('/:id', async (req, res) => {
  const r = reporte(req.params.id);
  if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
  const datos = await filasCampana(r.cliente_id, r.canal, r.campana);
  const cliente = db
    .prepare('SELECT c.nombre, c.pais, p.nombre AS pais_nombre FROM clientes c LEFT JOIN paises p ON p.codigo = c.pais WHERE c.id = ?')
    .get(r.cliente_id);
  const campanaInfo = datos ? resumir(datos.diario) : null;
  res.json({
    reporte: filaPublica(r),
    estadoFin: finDeCampana(r.cliente_id, r.canal, r.campana, campanaInfo?.fin ?? null),
    otros: reportesDeCampana(r.cliente_id, r.canal, r.campana).filter((x) => x.id !== r.id).map(filaPublica),
    cliente: cliente?.nombre,
    paisNombre: cliente?.pais_nombre,
    canalNombre: nombreCanal(r.canal),
    campanaInfo,
    borrador: await metaVersion(r.id, 'borrador'),
    publicado: await metaVersion(r.id, 'publicado'),
    iaConfigurada: !!process.env.ANTHROPIC_API_KEY,
  });
});

function validarEntrega(e = {}) {
  const out = {};
  if (e.objetivoTipo) {
    if (!OBJETIVOS.includes(e.objetivoTipo)) return { error: 'Tipo de objetivo inválido' };
    const v = Number(e.objetivoValor);
    if (!(v > 0)) return { error: 'Ingresa la meta del objetivo (un número mayor que 0)' };
    out.objetivoTipo = e.objetivoTipo;
    out.objetivoValor = v;
  }
  if (e.inversionFacturada !== undefined && e.inversionFacturada !== null && e.inversionFacturada !== '') {
    const v = Number(e.inversionFacturada);
    if (!(v > 0)) return { error: 'La inversión facturada debe ser un número mayor que 0' };
    out.inversionFacturada = v;
  }
  out.moneda = MONEDAS.includes(e.moneda) ? e.moneda : 'US$';
  out.nombreVisible = String(e.nombreVisible ?? '').trim().slice(0, 60);
  out.comentarios = String(e.comentarios ?? '').trim().slice(0, 2000);
  return { entrega: out };
}

// ------------------------------------------------------------ generación

function correr(cmd, args, opciones = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, opciones);
    let err = '';
    let out = '';
    p.stdout?.on('data', (d) => (out = (out + d).slice(-2000)));
    p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    const t = setTimeout(() => p.kill('SIGKILL'), MAX_SEGUNDOS * 1000);
    p.on('error', (e) => {
      clearTimeout(t);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split('\n').pop() || `${path.basename(cmd)} terminó con código ${code}`));
    });
  });
}

// Una generación a la vez (LibreOffice no tolera dos conversiones con el
// mismo perfil, y el de presentaciones comparte el perfil).
let cola = Promise.resolve();
function enCola(fn) {
  const r = cola.then(fn, fn);
  cola = r.catch(() => {});
  return r;
}

const fase = (id, texto) => db.prepare('UPDATE reportes_finales SET fase = ? WHERE id = ?').run(texto, id);

async function generar(id, user, { usarIA }) {
  const r = reporte(id);
  const tmp = path.join(REPORTES_DIR, String(id), `tmp-${Date.now()}`);
  try {
    const datos = await filasCampana(r.cliente_id, r.canal, r.campana);
    if (!datos?.diario.length) throw new Error('La campaña ya no tiene filas en Detalle Diario');
    const cliente = db
      .prepare('SELECT c.nombre, p.nombre AS pais_nombre FROM clientes c LEFT JOIN paises p ON p.codigo = c.pais WHERE c.id = ?')
      .get(r.cliente_id);
    const testigos = db
      .prepare(
        `SELECT id, url FROM preview_testigos
         WHERE cliente_id = ? AND canal = ? AND campana = ? AND publicado_at IS NOT NULL ORDER BY publicado_at, id`
      )
      .all(r.cliente_id, r.canal, r.campana)
      .map((t) => {
        let medio = t.url;
        try {
          medio = new URL(t.url).hostname.replace(/^www\./, '');
        } catch {
          /* url rara: se muestra tal cual */
        }
        return { medio, imagen: archivoPublicado(t.id, 'lamina') };
      })
      .filter((t) => existsSync(t.imagen));
    // Hasta el último día con entrega: las filas en cero de días que todavía
    // no pasan no entran al reporte.
    const corte = ultimoDiaConEntrega(datos.diario);
    if (!corte) throw new Error('La campaña todavía no tiene días con entrega');
    datos.diario = datos.diario.filter((x) => !x.fecha || x.fecha <= corte);
    const fin = finDeCampana(r.cliente_id, r.canal, r.campana, corte);
    const entrada = {
      tipo: r.tipo === 'parcial' ? 'parcial' : 'final',
      corte,
      fechaFin: fin.fechaFin,
      cliente: cliente?.nombre,
      paisNombre: cliente?.pais_nombre,
      anunciante: r.anunciante || datos.diario[0]?.anunciante,
      canal: r.canal,
      servicio: nombreCanal(r.canal),
      campana: r.campana,
      diario: datos.diario,
      geo: datos.geo,
      testigos,
      testigoLink: datos.testigo.find((t) => t.link)?.link ?? null,
      entrega: parse(r.entrega_json, {}),
      analisis: usarIA ? null : parse(r.analisis_json, null),
      analisisInfo: usarIA ? null : parse(r.analisis_info, null),
    };
    await mkdir(tmp, { recursive: true });
    const json = path.join(tmp, 'entrada.json');
    await writeFile(json, JSON.stringify(entrada));
    fase(id, usarIA ? 'Escribiendo el análisis con IA y armando las láminas' : 'Armando las láminas');
    await correr(PYTHON, ['reporte_final.py', json, tmp], { cwd: DECK_DIR, env: process.env });
    await rm(json, { force: true });
    const res = await leerJson(path.join(tmp, 'analisis.json'));

    fase(id, 'Dibujando la vista previa');
    await enCola(async () => {
      await correr(
        'soffice',
        [`-env:UserInstallation=${LO_PERFIL}`, '--headless', '--convert-to', 'pdf', '--outdir', tmp, path.join(tmp, 'reporte.pptx')],
        { cwd: tmp, env: { ...process.env, HOME: tmp } }
      );
      await correr('pdftoppm', ['-jpeg', '-jpegopt', 'quality=88', '-scale-to-x', '1920', '-scale-to-y', '-1',
        path.join(tmp, 'reporte.pdf'), path.join(tmp, 'l')]);
    });
    // pdftoppm rellena con ceros según el total (l-1 / l-01): se normaliza a 2 cifras.
    for (const f of await readdir(tmp)) {
      const m = f.match(/^l-(\d+)\.jpg$/);
      if (m) await rename(path.join(tmp, f), path.join(tmp, `l-${String(Number(m[1])).padStart(2, '0')}.jpg`));
    }
    const laminas = (await readdir(tmp)).filter((f) => /^l-\d+\.jpg$/.test(f)).length;
    const ahora = new Date().toISOString().replace('T', ' ').slice(0, 19);
    await writeFile(
      path.join(tmp, 'meta.json'),
      JSON.stringify({ at: ahora, laminas, por: user.nombre || user.email, info: res?.info ?? null, resumen: res?.resumen ?? null })
    );
    const destino = carpetaReporte(id, 'borrador');
    await rm(destino, { recursive: true, force: true });
    await rename(tmp, destino);
    db.prepare(
      `UPDATE reportes_finales SET estado = 'borrador', fase = NULL, error = NULL, analisis_json = ?, analisis_info = ?,
       borrador_at = ?, borrador_por = ?, borrador_laminas = ?, corte = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(JSON.stringify(res?.analisis ?? null), JSON.stringify(res?.info ?? null), ahora, user.id, laminas, entrada.corte, id);
  } catch (err) {
    console.error('[reporte-final]', id, err);
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    db.prepare("UPDATE reportes_finales SET estado = 'error', fase = NULL, error = ?, updated_at = datetime('now') WHERE id = ?").run(
      String(err.message || err).slice(0, 400),
      id
    );
  }
}

function lanzar(id, user, opciones) {
  db.prepare("UPDATE reportes_finales SET estado = 'generando', fase = 'En cola', error = NULL WHERE id = ?").run(id);
  generar(id, user, opciones);
}

// Crea un reporte de la campaña y genera el borrador.
//  - tipo 'parcial': la campaña sigue en curso (o le falta la fecha de fin).
//    Si ya hay un parcial sin publicar, se regenera ese en vez de crear otro.
//  - tipo 'final': solo cuando pasó la fecha de fin; uno por campaña.
router.post('/', async (req, res, next) => {
  try {
    const { clienteId, canal, campana } = req.body || {};
    const tipo = req.body?.tipo === 'parcial' ? 'parcial' : 'final';
    if (!clienteId || !canal || !campana) return res.status(400).json({ error: 'Faltan cliente, servicio o campaña' });
    if (!puedeCliente(req.user, clienteId)) return res.status(404).json({ error: 'Campaña no encontrada para ese cliente y servicio' });
    if (CANALES_SIN_REPORTE.has(canal)) return res.status(400).json({ error: 'Este servicio todavía no tiene reporte automático' });
    const v = validarEntrega(req.body.entrega);
    if (v.error) return res.status(400).json({ error: v.error });
    const datos = await filasCampana(clienteId, canal, campana);
    if (!datos?.diario.length) return res.status(404).json({ error: 'Campaña no encontrada para ese cliente y servicio' });
    const fin = finDeCampana(clienteId, canal, campana, resumir(datos.diario).fin);
    if (tipo === 'final' && fin.estado !== 'terminada') {
      return res.status(409).json({
        error: fin.fechaFin
          ? `La campaña termina el ${fin.fechaFin}: hasta entonces solo se puede hacer un reporte parcial.`
          : 'Falta la fecha de fin de la campaña. Cárgala en Rendimiento General (cabecera de la campaña).',
      });
    }
    if (tipo === 'parcial' && fin.estado === 'terminada') {
      return res.status(409).json({ error: 'La campaña ya terminó: corresponde el reporte final.' });
    }
    const reps = reportesDeCampana(clienteId, canal, campana);
    let r =
      tipo === 'final'
        ? reps.find((x) => x.tipo !== 'parcial')
        : reps.find((x) => x.tipo === 'parcial' && !x.publicado_at);
    if (r?.estado === 'generando') return res.status(409).json({ error: 'Ya se está generando' });
    if (r) {
      db.prepare("UPDATE reportes_finales SET entrega_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(v.entrega), r.id);
    } else {
      const info = db
        .prepare('INSERT INTO reportes_finales (cliente_id, canal, campana, anunciante, entrega_json, creado_por, tipo) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(clienteId, canal, campana, datos.diario[0]?.anunciante ?? null, JSON.stringify(v.entrega), req.user.id, tipo);
      r = { id: Number(info.lastInsertRowid) };
    }
    registrarActividad(req, { actor: req.user, accion: `Reporte ${tipo} generado`, detalle: `${campana} (${canal})` });
    lanzar(r.id, req.user, { usarIA: true });
    res.status(201).json({ reporte: filaPublica(reporte(r.id)) });
  } catch (err) {
    next(err);
  }
});

// Cambia la Entrega final y regenera. `reescribirAnalisis`: vuelve a pedir el
// análisis a la IA (si no, se mantiene el texto actual, editado o no).
router.put('/:id/entrega', (req, res) => {
  const r = reporte(req.params.id);
  if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
  if (r.estado === 'generando') return res.status(409).json({ error: 'Ya se está generando' });
  const v = validarEntrega(req.body?.entrega);
  if (v.error) return res.status(400).json({ error: v.error });
  db.prepare("UPDATE reportes_finales SET entrega_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(v.entrega), r.id);
  const usarIA = !!req.body?.reescribirAnalisis || !r.analisis_json;
  registrarActividad(req, { actor: req.user, accion: `Reporte ${r.tipo === 'parcial' ? 'parcial' : 'final'} regenerado`, detalle: `${r.campana} (${r.canal})${usarIA ? ', análisis nuevo' : ''}` });
  lanzar(r.id, req.user, { usarIA });
  res.json({ reporte: filaPublica(reporte(r.id)) });
});

// Textos del análisis editados a mano por quien revisa: regenera sin IA.
const CAMPOS_TEXTO = ['titulo_campana', 'bajada_portada', 'titular_resumen', 'descripcion_campana', 'titular_evolucion'];
const CAMPOS_ITEM = ['lectura_kpis', 'lectura_formatos', 'lectura_geo', 'lectura_embudo', 'lectura_cumplimiento'];
const CAMPOS_LISTA = ['hallazgos', 'conclusiones', 'recomendaciones'];
const limpio = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const item = (x) => ({ titulo: limpio(x?.titulo, 80), detalle: limpio(x?.detalle, 300) });

router.put('/:id/analisis', (req, res) => {
  const r = reporte(req.params.id);
  if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
  if (r.estado === 'generando') return res.status(409).json({ error: 'Ya se está generando' });
  const a = req.body?.analisis;
  if (!a || typeof a !== 'object') return res.status(400).json({ error: 'Falta el análisis' });
  const out = {};
  for (const k of CAMPOS_TEXTO) out[k] = limpio(a[k], 300);
  for (const k of CAMPOS_ITEM) out[k] = item(a[k]);
  for (const k of CAMPOS_LISTA) out[k] = (Array.isArray(a[k]) ? a[k] : []).slice(0, 4).map(item);
  const infoPrevia = parse(r.analisis_info, {}) || {};
  db.prepare("UPDATE reportes_finales SET analisis_json = ?, analisis_info = ?, updated_at = datetime('now') WHERE id = ?").run(
    JSON.stringify(out),
    JSON.stringify({ ...infoPrevia, editado: true, editadoPor: req.user.nombre || req.user.email }),
    r.id
  );
  registrarActividad(req, { actor: req.user, accion: `Reporte ${r.tipo === 'parcial' ? 'parcial' : 'final'} editado`, detalle: `${r.campana} (${r.canal})` });
  lanzar(r.id, req.user, { usarIA: false });
  res.json({ reporte: filaPublica(reporte(r.id)) });
});

router.get('/:id/estado', (req, res) => {
  const r = reporte(req.params.id);
  if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
  res.json({ reporte: filaPublica(r) });
});

// Archivos de una versión: /:id/archivo/borrador/l-01.jpg, .../reporte.pdf
router.get('/:id/archivo/:tipo/:archivo', (req, res) => {
  const { tipo, archivo } = req.params;
  if (!['borrador', 'publicado'].includes(tipo) || !ARCHIVO_VALIDO.test(archivo)) return res.status(404).end();
  const ruta = path.join(carpetaReporte(req.params.id, tipo), archivo);
  if (!existsSync(ruta)) return res.status(404).end();
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  if (req.query.descargar) res.attachment(nombreDescarga(reporte(req.params.id), archivo));
  res.sendFile(ruta);
});

router.post('/:id/publicar', async (req, res, next) => {
  try {
    const r = reporte(req.params.id);
    if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
    if (r.estado !== 'borrador' || !existsSync(path.join(carpetaReporte(r.id, 'borrador'), 'reporte.pdf'))) {
      return res.status(409).json({ error: 'No hay un borrador listo para publicar' });
    }
    if (r.tipo !== 'parcial') {
      const datos = await filasCampana(r.cliente_id, r.canal, r.campana);
      const fin = finDeCampana(r.cliente_id, r.canal, r.campana, datos ? resumir(datos.diario).fin : null);
      if (fin.estado !== 'terminada') return res.status(409).json({ error: 'La campaña todavía no termina: el reporte final se publica después de la fecha de fin.' });
    }
    const destino = carpetaReporte(r.id, 'publicado');
    const tmp = `${destino}-nuevo`;
    await rm(tmp, { recursive: true, force: true });
    await cp(carpetaReporte(r.id, 'borrador'), tmp, { recursive: true });
    await rm(destino, { recursive: true, force: true });
    await rename(tmp, destino);
    const ahora = new Date().toISOString().replace('T', ' ').slice(0, 19);
    db.prepare(
      "UPDATE reportes_finales SET publicado_at = ?, publicado_por = ?, publicado_laminas = borrador_laminas, updated_at = datetime('now') WHERE id = ?"
    ).run(ahora, req.user.id, r.id);
    registrarActividad(req, { actor: req.user, accion: `Reporte ${r.tipo === 'parcial' ? 'parcial' : 'final'} publicado`, detalle: `${r.campana} (${r.canal})` });
    res.json({ reporte: filaPublica(reporte(r.id)) });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/despublicar', async (req, res) => {
  const r = reporte(req.params.id);
  if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
  db.prepare("UPDATE reportes_finales SET publicado_at = NULL, publicado_por = NULL, publicado_laminas = NULL, updated_at = datetime('now') WHERE id = ?").run(r.id);
  await rm(carpetaReporte(r.id, 'publicado'), { recursive: true, force: true });
  registrarActividad(req, { actor: req.user, accion: `Reporte ${r.tipo === 'parcial' ? 'parcial' : 'final'} quitado del hub`, detalle: `${r.campana} (${r.canal})` });
  res.json({ reporte: filaPublica(reporte(r.id)) });
});

export default router;
