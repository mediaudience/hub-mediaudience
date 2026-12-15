import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import db from './db.js';

// Reportes finales de campaña (2026-12-14, pedido de Jose): al terminar una
// campaña el equipo carga la "Entrega final", el hub arma el reporte de
// cierre (diseño Signal, análisis escrito por IA) como borrador, alguien con
// permiso lo revisa y lo publica en la campaña del cliente. Rutas de
// administración en reportesFinalesRoutes.js; el cliente lo baja por
// dataRoutes.js (/api/canal/reportes-finales/...).

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, '..', 'src', 'data');
export const REPORTES_DIR = process.env.REPORTES_FINALES_DIR || '/var/lib/mediaudience/reportes-finales';
export const carpetaReporte = (id, tipo) => path.join(REPORTES_DIR, String(Number(id)), tipo);

// Performance tiene su propio resumen con metas (CPA/leads): queda para una
// segunda etapa.
export const CANALES_SIN_REPORTE = new Set(['performance']);

// Archivos que se sirven de una versión (borrador o publicada).
export const ARCHIVO_VALIDO = /^(reporte\.pdf|reporte\.pptx|l-\d{1,3}\.jpg)$/;

// Quién aprueba y publica reportes de campaña (parciales y finales):
// - Super Admin siempre.
// - Admin, salvo que un Super Admin le quite el permiso en Admin > Usuarios.
// - Ejecutivo Comercial (usuario_interno), solo de los clientes que ve
//   (2026-12-15, pedido de Jose).
export function tienePermisoReportes(rol, perfil, flagAdmin) {
  if (rol === 'super_admin') return true;
  if (rol === 'admin') return !!flagAdmin;
  return rol === 'usuario_interno' && perfil === 'ejecutivo_comercial';
}

export function puedeReportesFinales(user) {
  if (!user) return false;
  return !!user.puedeReportesFinales;
}

export async function leerJson(ruta) {
  try {
    return JSON.parse(await readFile(ruta, 'utf-8'));
  } catch {
    return null;
  }
}

export function hoyLima() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}

// Jose (2026-12-15): toda campaña cuyo último dato es hasta el 30 de
// noviembre de 2026 se toma como terminada (histórica), sin pedir fecha de
// fin. Desde diciembre de 2026 manda la fecha que carga el equipo.
export const CORTE_HISTORICAS = '2026-11-30';

// Estado de una campaña según su fecha de fin (2026-12-15: ya no se adivina
// por el último dato del Sheet).
//  - 'en_curso': tiene fecha de fin y todavía no pasó.
//  - 'terminada': la fecha de fin ya pasó (o es histórica, sin fecha).
//  - 'sin_fecha': reciente y nadie cargó la fecha de fin.
// datosDespues: el Sheet trae datos posteriores a la fecha de fin (¿se extendió?).
// faltanDatos: ya terminó pero los datos no llegan hasta la fecha de fin.
export function estadoFin(ultimoDato, fechaFin) {
  const hoy = hoyLima();
  if (fechaFin) {
    const terminada = fechaFin < hoy;
    return {
      estado: terminada ? 'terminada' : 'en_curso',
      fechaFin,
      historica: false,
      datosDespues: !!ultimoDato && ultimoDato > fechaFin,
      faltanDatos: terminada && !!ultimoDato && ultimoDato < fechaFin,
    };
  }
  const historica = !!ultimoDato && ultimoDato <= CORTE_HISTORICAS;
  return { estado: historica ? 'terminada' : 'sin_fecha', fechaFin: null, historica, datosDespues: false, faltanDatos: false };
}

// El equipo deja en el Sheet filas en cero hasta el final de la campaña
// (días que todavía no pasan): el "último dato" es el último día con entrega.
const METRICAS_ENTREGA = ['impresionesTotales', 'clicsTotales', 'vistasTotales', 'alcance'];
export const conEntrega = (r) => METRICAS_ENTREGA.some((k) => Number(r?.[k]) > 0);
export function ultimoDiaConEntrega(rows) {
  let max = null;
  for (const r of rows ?? []) if (r?.fecha && conEntrega(r) && (!max || r.fecha > max)) max = r.fecha;
  return max;
}

export const claveCampana = (clienteId, canal, campana) => `${clienteId}\u0000${canal}\u0000${campana}`;

// Todas las fechas de fin cargadas, por cliente + servicio + campaña.
export function mapaFechasFin(canal) {
  const filas = canal
    ? db.prepare('SELECT cliente_id, canal, campana, fecha_fin FROM campana_fechas_fin WHERE canal = ?').all(canal)
    : db.prepare('SELECT cliente_id, canal, campana, fecha_fin FROM campana_fechas_fin').all();
  return new Map(filas.map((r) => [claveCampana(r.cliente_id, r.canal, r.campana), r.fecha_fin]));
}

export function reportesPublicadosDeCanal(slug) {
  return db
    .prepare(
      `SELECT r.id, r.cliente_id, c.nombre AS cliente_nombre, r.campana, r.anunciante, r.publicado_at, r.publicado_laminas,
              r.tipo, r.corte
       FROM reportes_finales r JOIN clientes c ON c.id = r.cliente_id
       WHERE r.canal = ? AND r.publicado_at IS NOT NULL`
    )
    .all(slug);
}

export function nombreDescarga(r, archivo) {
  const ext = path.extname(archivo);
  const base = String(r?.campana || 'Reporte').replace(/[^\p{L}\p{N}_-]+/gu, '_');
  const tipo = r?.tipo === 'parcial' ? `Reporte-Parcial${r.corte ? `_${r.corte}` : ''}` : 'Reporte-Final';
  return `${base}_${tipo}${ext}`;
}

