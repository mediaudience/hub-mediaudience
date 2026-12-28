import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { reportesPublicadosDeCanal, estadoFin, mapaFechasFin, claveCampana, conEntrega } from './reportesFinales.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'src', 'data');

// Catálogo de servicios/canales -- vive en la tabla `canales` (ver server/db.js)
// para que un Super Admin pueda agregar nuevos sin tocar código. Se consulta
// en vivo en cada llamada (no se cachea en memoria) para que un servicio
// recién creado aparezca sin reiniciar el backend.
function getCanalesActivos() {
  return db.prepare('SELECT slug, dir, nombre FROM canales WHERE activo = 1 ORDER BY rowid').all();
}

// Slug de la URL (kebab-case, como aparece en las rutas de React Router) ->
// nombre del directorio real bajo src/data (heredado en camelCase para los 5
// canales originales; slug = dir para los creados después).
function getCanalesMap() {
  return Object.fromEntries(getCanalesActivos().map((c) => [c.slug, c.dir]));
}

// Lista pública (slug + nombre) de servicios activos, para que el frontend
// arme el Sidebar/rutas dinámicamente en vez de un navConfig.js hardcodeado.
export function getCanalesPublicos() {
  return getCanalesActivos().map((c) => ({ slug: c.slug, nombre: c.nombre }));
}

// Resuelve un slug de URL a su carpeta real, o undefined si no existe / está
// inactivo (server/dataRoutes.js responde 404 en ese caso).
export function getDirDeCanal(slug) {
  return getCanalesMap()[slug];
}

async function readJson(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function getAnunciantesDeCliente(clienteId) {
  if (!clienteId) return [];
  return db
    .prepare('SELECT anunciante FROM cliente_anunciantes WHERE cliente_id = ?')
    .all(clienteId)
    .map((r) => r.anunciante);
}

// Si un Admin/Super Admin restringió a este usuario a ciertos anunciantes de
// este cliente (tabla usuario_anunciantes), devuelve solo esos. Sin
// restricción explícita para ese (usuario, cliente) = ve todos los
// anunciantes del cliente (default retrocompatible, ver server/db.js).
function getAnunciantesVisibles(userId, clienteId) {
  const restringidos = db
    .prepare('SELECT anunciante FROM usuario_anunciantes WHERE user_id = ? AND cliente_id = ?')
    .all(userId, clienteId)
    .map((r) => r.anunciante);
  return restringidos.length > 0 ? restringidos : getAnunciantesDeCliente(clienteId);
}

function clienteDataDir(clienteId, canalDir) {
  return path.join(DATA_DIR, 'clientes', String(clienteId), canalDir);
}

// super_admin y admin ven todos los anunciantes/campañas sin filtrar. El resto
// (usuario_interno, usuario_externo) queda acotado a un conjunto de clientes:
// uno solo para usuario_externo, los que le haya habilitado un Admin/Super
// Admin para usuario_interno (ninguno asignado todavía = no ve nada).
const VE_TODO_SIN_FILTRO = ['super_admin', 'admin'];

// Union de los canales contratados (fila en `cliente_canales`, con o sin
// sheet_id ya configurado) por los clientes visibles del usuario. Admin/Super
// Admin ven todos los canales sin filtrar -- igual que el resto de la data.
export function getCanalesContratados(user) {
  if (VE_TODO_SIN_FILTRO.includes(user.rol)) return getCanalesActivos().map((c) => c.slug);

  const clienteIds = getClienteIdsVisibles(user);
  if (clienteIds.length === 0) return [];

  const placeholders = clienteIds.map(() => '?').join(',');
  return db
    .prepare(`SELECT DISTINCT canal FROM cliente_canales WHERE cliente_id IN (${placeholders})`)
    .all(...clienteIds)
    .map((r) => r.canal);
}

// usuario_interno ve la unión de dos fuentes, nunca solo una: los clientes que
// un Admin le marcó uno por uno en `usuario_clientes` (como siempre) MÁS,
// si tiene un país asignado (Admin > Usuarios, ver [[project_mediaudience_pais_interno]]),
// TODOS los clientes activos de ese país -- incluidos los que se creen
// después, sin tener que volver a tocar los permisos de este usuario.
export function getClienteIdsVisibles(user) {
  // usuario_externo: su cliente principal (users.cliente_id) MÁS los que un
  // Admin le haya sumado en `usuario_clientes` (puede tener varios desde
  // 2026-11-17). Un externo antiguo sin filas ahí sigue viendo solo el suyo.
  if (user.rol === 'usuario_externo') {
    const asignados = db
      .prepare(
        `SELECT uc.cliente_id AS id FROM usuario_clientes uc
         JOIN clientes c ON c.id = uc.cliente_id AND c.activo = 1
         WHERE uc.user_id = ?`
      )
      .all(user.id)
      .map((r) => r.id);
    return [...new Set([...(user.clienteId ? [user.clienteId] : []), ...asignados])];
  }
  if (user.rol === 'usuario_interno') {
    const porAsignacionManual = db
      .prepare(
        `SELECT uc.cliente_id AS id FROM usuario_clientes uc
         JOIN clientes c ON c.id = uc.cliente_id AND c.activo = 1
         WHERE uc.user_id = ?`
      )
      .all(user.id)
      .map((r) => r.id);

    const porPais = user.pais
      ? db
          .prepare('SELECT id FROM clientes WHERE activo = 1 AND pais = ?')
          .all(user.pais)
          .map((r) => r.id)
      : [];

    return [...new Set([...porAsignacionManual, ...porPais])];
  }
  return [];
}

// Lista de clientes visibles del usuario a nivel de cuenta (no por canal) --
// alimenta el selector de "Cliente activo" del menú de la cuenta (Navbar),
// que reemplaza al filtro "Cliente" que antes vivía dentro de cada canal.
// Cada cliente trae además sus `canales` contratados, para que al elegir uno
// el Sidebar pueda mostrar solo los servicios que ese cliente tiene (en vez
// de los 5 servicios activos del catálogo, muchos sin datos para él).
export function getClientesVisibles(user) {
  const SELECT_CON_PAIS = `
    SELECT c.id, c.nombre, c.pais, p.nombre AS paisNombre
    FROM clientes c
    LEFT JOIN paises p ON p.codigo = c.pais
  `;
  const clientes = VE_TODO_SIN_FILTRO.includes(user.rol)
    ? db.prepare(`${SELECT_CON_PAIS} WHERE c.activo = 1 ORDER BY COALESCE(p.nombre, c.pais, ''), c.nombre`).all()
    : (() => {
        const clienteIds = getClienteIdsVisibles(user);
        if (clienteIds.length === 0) return [];
        const placeholders = clienteIds.map(() => '?').join(',');
        return db
          .prepare(
            `${SELECT_CON_PAIS} WHERE c.id IN (${placeholders}) AND c.activo = 1 ORDER BY COALESCE(p.nombre, c.pais, ''), c.nombre`
          )
          .all(...clienteIds);
      })();
  if (clientes.length === 0) return [];

  const ids = clientes.map((c) => c.id);
  const placeholders = ids.map(() => '?').join(',');
  const canalesPorCliente = new Map();
  for (const fila of db
    .prepare(`SELECT cliente_id, canal FROM cliente_canales WHERE cliente_id IN (${placeholders})`)
    .all(...ids)) {
    if (!canalesPorCliente.has(fila.cliente_id)) canalesPorCliente.set(fila.cliente_id, []);
    canalesPorCliente.get(fila.cliente_id).push(fila.canal);
  }
  return clientes.map((c) => ({ ...c, canales: canalesPorCliente.get(c.id) ?? [] }));
}

// De los clientes visibles del usuario, deja solo los que contrataron este
// canal en particular -- un usuario_interno puede tener un cliente con
// CTV-OTT y otro solo con YouTube, y cada canal debe verse por separado.
function getClienteIdsConCanal(clienteIds, canalDir) {
  if (clienteIds.length === 0) return [];
  const slug = getCanalesActivos().find((c) => c.dir === canalDir)?.slug;
  if (!slug) return [];
  const placeholders = clienteIds.map(() => '?').join(',');
  const conCanal = new Set(
    db
      .prepare(`SELECT cliente_id FROM cliente_canales WHERE canal = ? AND cliente_id IN (${placeholders})`)
      .all(slug, ...clienteIds)
      .map((r) => r.cliente_id)
  );
  return clienteIds.filter((id) => conCanal.has(id));
}

// Datasets que trae el Sheet de cada canal desde la reestructuración de
// 2026-08-24 (ver src/config/canalMetricas.js). Cuando se sume TikTok esta
// lista pasa a depender del canal (sin 'testigo', con 'interacciones') --
// hoy los 2 canales ya migrados (ctvOtt, pushNotification) comparten el
// mismo set de 3, así que se deja fijo por simplicidad hasta ese momento.
// 'metas' = pestaña "Campañas" del servicio Performance (budget, CPA objetivo,
// meta de conversiones); los demás servicios no la tienen y queda en [].
const RENDIMIENTO_TAB_KEYS = ['diario', 'geo', 'testigo', 'metas'];

async function leerDatasets(dir) {
  const valores = await Promise.all(
    RENDIMIENTO_TAB_KEYS.map((key) => readJson(path.join(dir, `${key}.json`)))
  );
  return Object.fromEntries(RENDIMIENTO_TAB_KEYS.map((key, i) => [key, valores[i]]));
}

// --- Testigos de Preview Testigos publicados en su campaña -------------------
// (2026-12-14) Raiza guarda cada testigo en cliente + servicio + campaña y lo
// publica; aparece en la pestaña Testigo de ese servicio junto al link de
// Drive del Sheet. Solo los publicados (publicado_at) salen de acá.

function slugDeDir(canalDir) {
  return getCanalesActivos().find((c) => c.dir === canalDir)?.slug;
}

function parseLista(json) {
  try {
    const v = JSON.parse(json || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const hostDe = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

function nombreAppReward(json) {
  let app = '';
  try {
    app = String(JSON.parse(json || '{}').app || '');
  } catch {
    // sin configuración guardada
  }
  if (app.startsWith('app:')) return db.prepare('SELECT nombre FROM preview_apps WHERE id = ?').get(Number(app.slice(4)))?.nombre || 'App';
  return 'simulación';
}

function publicadosDelCanal(slug, { clienteId, anunciantes } = {}) {
  let sql = `SELECT t.id, t.cliente_id, c.nombre AS cliente_nombre, t.campana, t.anunciante, t.url, t.tipo, t.reward_json,
                    CASE WHEN json_extract(t.opciones_json, '$.unico') THEN
                      (SELECT k.ancho || '×' || k.alto FROM preview_testigo_creativos k WHERE k.testigo_id = t.id ORDER BY k.id DESC LIMIT 1)
                    END AS tamano,
                    t.publicado_at, t.publicado_vistas
             FROM preview_testigos t JOIN clientes c ON c.id = t.cliente_id
             WHERE t.publicado_at IS NOT NULL AND t.canal = ? AND t.campana IS NOT NULL`;
  const args = [slug];
  if (clienteId) {
    sql += ' AND t.cliente_id = ?';
    args.push(clienteId);
  }
  const filas = db.prepare(`${sql} ORDER BY t.publicado_at, t.id`).all(...args);
  return anunciantes ? filas.filter((t) => anunciantes.includes(t.anunciante)) : filas;
}

// Pega los testigos publicados a la fila de su campaña en la pestaña Testigo
// (`hub`: [{id, medio, url, vistas, v}]). Si el Sheet todavía no tiene fila de
// testigo para esa campaña, se arma una con los datos de Detalle Diario.
function adjuntarTestigosHub(testigoRows, diarioRows, publicados) {
  const clave = (cliente, campana) => `${cliente}\u0000${campana}`;
  const filas = testigoRows.map((r) => ({ ...r }));
  // Una campaña puede tener varias filas (una por formato: Display, Rich
  // Media...). Los testigos de Preview Testigos son de banners IAB, así que van
  // a la fila de Display si la hay; si no, a la primera de la campaña.
  const porClave = new Map();
  for (const r of filas) {
    const k = clave(r.cliente, r.campana);
    const actual = porClave.get(k);
    if (!actual || (!/display/i.test(actual.formato || '') && /display/i.test(r.formato || ''))) porClave.set(k, r);
  }
  for (const t of publicados) {
    const k = clave(t.cliente_nombre, t.campana);
    const esReward = t.tipo === 'video_reward';
    // Video Reward va a su propia fila de formato, si el Sheet la tiene.
    let fila =
      (esReward && filas.find((r) => clave(r.cliente, r.campana) === k && /reward/i.test(r.formato || ''))) || porClave.get(k);
    if (!fila) {
      const base = diarioRows.find((r) => r.cliente === t.cliente_nombre && r.campana === t.campana);
      fila = {
        campana: t.campana,
        anunciante: base?.anunciante ?? t.anunciante,
        motivo: base?.motivo ?? '',
        mes: base?.mes ?? '',
        formato: base?.formato ?? '',
        cliente: t.cliente_nombre,
        link: null,
      };
      filas.push(fila);
      porClave.set(k, fila);
    }
    (fila.hub ??= []).push({
      id: t.id,
      medio: esReward ? `Video Reward · ${nombreAppReward(t.reward_json)}` : hostDe(t.url),
      tamano: t.tamano || null,
      url: esReward ? null : t.url,
      vistas: parseLista(t.publicado_vistas),
      v: t.publicado_at,
    });
  }
  return filas;
}

// Campañas de un cliente en un servicio (Detalle Diario + Testigo del Sheet),
// la más reciente primero -- alimenta el selector de Campaña de Preview
// Testigos, para que el nombre siempre coincida con el del hub.
export async function getCampanasClienteCanal(clienteId, slug) {
  const dir = getDirDeCanal(slug);
  if (!dir) return [];
  const base = clienteDataDir(clienteId, dir);
  const [diario, testigo] = await Promise.all([readJson(path.join(base, 'diario.json')), readJson(path.join(base, 'testigo.json'))]);
  const porCampana = new Map();
  for (const r of [...(diario ?? []), ...(testigo ?? [])]) {
    if (!r?.campana) continue;
    const prev = porCampana.get(r.campana);
    const fecha = r.fecha || '';
    if (!prev) porCampana.set(r.campana, { campana: r.campana, anunciante: r.anunciante || '', mes: r.mes || '', ultima: fecha });
    else if (fecha > prev.ultima) prev.ultima = fecha;
  }
  return [...porCampana.values()].sort((a, b) => b.ultima.localeCompare(a.ultima) || a.campana.localeCompare(b.campana, 'es'));
}

// ¿Este usuario puede ver la imagen publicada de este testigo? Mismas reglas
// que la pestaña Testigo: Admin/Super Admin todo; el resto, solo clientes
// visibles con ese servicio contratado y anunciantes que tenga habilitados.
export function puedeVerTestigoHub(user, t) {
  if (!t?.publicado_at || !t.cliente_id || !t.canal) return false;
  if (VE_TODO_SIN_FILTRO.includes(user.rol)) return true;
  const dir = getDirDeCanal(t.canal);
  if (!dir) return false;
  if (!getClienteIdsConCanal(getClienteIdsVisibles(user), dir).includes(t.cliente_id)) return false;
  return getAnunciantesVisibles(user.id, t.cliente_id).includes(t.anunciante);
}

// Reportes finales publicados (Admin > Reportes Finales) de las campañas que
// el usuario ve: mismas reglas que los testigos publicados.
function reportesFinalesVisibles(canalDir, { clienteId, anunciantes } = {}) {
  const slug = slugDeDir(canalDir);
  if (!slug) return [];
  return reportesPublicadosDeCanal(slug)
    .filter((r) => (!clienteId || r.cliente_id === clienteId) && (!anunciantes || anunciantes.includes(r.anunciante)))
    .map((r) => ({
      id: r.id,
      cliente: r.cliente_nombre,
      campana: r.campana,
      tipo: r.tipo === 'parcial' ? 'parcial' : 'final',
      corte: r.corte,
      laminas: r.publicado_laminas,
      publicadoAt: r.publicado_at,
    }));
}

// Estado de cada campaña según la fecha de fin que carga el equipo
// (2026-12-15). Admin/Super Admin reciben además la fecha y los avisos para
// editarla; el resto solo el estado (en curso / finalizada), sin la fecha.
function estadosCampanas(canalDir, diarioRows, conFecha) {
  const slug = slugDeDir(canalDir);
  if (!slug) return [];
  const ids = new Map(db.prepare('SELECT id, nombre FROM clientes ORDER BY activo, id').all().map((c) => [c.nombre, c.id]));
  const fechas = mapaFechasFin(slug);
  const ultimo = new Map();
  for (const r of diarioRows) {
    if (!r?.campana || !r.cliente) continue;
    const k = `${r.cliente}\u0000${r.campana}`;
    const f = conEntrega(r) ? r.fecha || '' : '';
    if (!ultimo.has(k)) ultimo.set(k, { cliente: r.cliente, campana: r.campana, ultimoDato: f });
    else if (f > ultimo.get(k).ultimoDato) ultimo.get(k).ultimoDato = f;
  }
  return [...ultimo.values()].map(({ cliente, campana, ultimoDato }) => {
    const clienteId = ids.get(cliente);
    const e = estadoFin(ultimoDato || null, clienteId ? fechas.get(claveCampana(clienteId, slug, campana)) : null);
    const base = { cliente, campana, estado: e.estado === 'sin_fecha' ? 'en_curso' : e.estado };
    return conFecha
      ? { ...base, estado: e.estado, clienteId, fechaFin: e.fechaFin, historica: e.historica, datosDespues: e.datosDespues, ultimoDato }
      : base;
  });
}

export function puedeVerReporteFinal(user, r) {
  if (!r?.publicado_at || !r.cliente_id || !r.canal) return false;
  if (VE_TODO_SIN_FILTRO.includes(user.rol)) return true;
  const dir = getDirDeCanal(r.canal);
  if (!dir) return false;
  if (!getClienteIdsConCanal(getClienteIdsVisibles(user), dir).includes(r.cliente_id)) return false;
  return getAnunciantesVisibles(user.id, r.cliente_id).includes(r.anunciante);
}

// Cada fila de diario/geo/testigo ya trae su propio `anunciante` (columna del
// Sheet, ver canalMetricas.js) -- ya no hace falta cruzar contra
// campanasServidas.json como antes de esta reestructuración.
export async function getRendimientoGeneral(canalDir, user) {
  if (VE_TODO_SIN_FILTRO.includes(user.rol)) {
    const { diario, geo, testigo, metas } = await leerDatasets(path.join(DATA_DIR, canalDir));
    const diarioRows = diario ?? [];
    const campanas = [...new Set(diarioRows.map((r) => r.campana))];
    const anunciantes = [...new Set(diarioRows.map((r) => r.anunciante).filter(Boolean))];
    const clientes = [...new Set(diarioRows.map((r) => r.cliente).filter(Boolean))];
    const testigoConHub = adjuntarTestigosHub(testigo ?? [], diarioRows, publicadosDelCanal(slugDeDir(canalDir)));
    return {
      diario: diarioRows, geo: geo ?? [], testigo: testigoConHub, metas: metas ?? [], campanas, anunciantes, clientes, sinDatos: false,
      reportesFinales: reportesFinalesVisibles(canalDir),
      estadosCampanas: estadosCampanas(canalDir, diarioRows, true),
    };
  }

  // usuario_externo / usuario_interno: cada cliente visible que haya
  // contratado este canal aporta sus propias filas (ya sincronizadas aparte),
  // filtradas por los anunciantes que este usuario puede ver DENTRO de ESE
  // cliente -- filtrar el agregado del canal completo por nombre de
  // anunciante sería incorrecto si dos clientes distintos comparten el mismo
  // nombre de marca, así que se lee y filtra por cliente antes de combinar.
  const clienteIds = getClienteIdsConCanal(getClienteIdsVisibles(user), canalDir);
  if (clienteIds.length === 0) {
    return { diario: [], geo: [], testigo: [], metas: [], campanas: [], anunciantes: [], clientes: [], sinDatos: true, reportesFinales: [], estadosCampanas: [] };
  }

  const porCliente = await Promise.all(
    clienteIds.map(async (id) => {
      const misAnunciantes = getAnunciantesVisibles(user.id, id);
      const datasets = await leerDatasets(clienteDataDir(id, canalDir));
      const filtrar = (rows) => (rows ?? []).filter((r) => misAnunciantes.includes(r.anunciante));
      return {
        diario: filtrar(datasets.diario),
        geo: filtrar(datasets.geo),
        testigo: adjuntarTestigosHub(
          filtrar(datasets.testigo),
          filtrar(datasets.diario),
          publicadosDelCanal(slugDeDir(canalDir), { clienteId: id, anunciantes: misAnunciantes })
        ),
        metas: filtrar(datasets.metas),
        reportesFinales: reportesFinalesVisibles(canalDir, { clienteId: id, anunciantes: misAnunciantes }),
        sinDatos: RENDIMIENTO_TAB_KEYS.every((key) => datasets[key] === null),
      };
    })
  );

  const diario = porCliente.flatMap((c) => c.diario);
  const geo = porCliente.flatMap((c) => c.geo);
  const testigo = porCliente.flatMap((c) => c.testigo);
  const metas = porCliente.flatMap((c) => c.metas);
  const campanas = [...new Set(diario.map((r) => r.campana))];
  const anunciantes = [...new Set(diario.map((r) => r.anunciante).filter(Boolean))];
  const clientes = [...new Set(diario.map((r) => r.cliente).filter(Boolean))];

  const reportesFinales = porCliente.flatMap((c) => c.reportesFinales);
  return {
    diario, geo, testigo, metas, campanas, anunciantes, clientes, reportesFinales,
    estadosCampanas: estadosCampanas(canalDir, diario, false),
    sinDatos: porCliente.every((c) => c.sinDatos),
  };
}
