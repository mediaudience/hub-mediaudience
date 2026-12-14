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

// Super Admin siempre; Admin solo si un Super Admin le dio el permiso en
// Admin > Usuarios ("Puede aprobar reportes finales").
export function puedeReportesFinales(user) {
  if (!user) return false;
  if (user.rol === 'super_admin') return true;
  return user.rol === 'admin' && !!user.puedeReportesFinales;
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

// Mismo criterio que estadoCampana() del hub: si el último dato es de ayer o
// de hoy, la campaña sigue entregando.
export function campanaFinalizada(fin) {
  if (!fin) return false;
  const hoy = hoyLima();
  const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return fin < ayer;
}

export function reportesPublicadosDeCanal(slug) {
  return db
    .prepare(
      `SELECT r.id, r.cliente_id, c.nombre AS cliente_nombre, r.campana, r.anunciante, r.publicado_at, r.publicado_laminas
       FROM reportes_finales r JOIN clientes c ON c.id = r.cliente_id
       WHERE r.canal = ? AND r.publicado_at IS NOT NULL`
    )
    .all(slug);
}

export function nombreDescarga(r, archivo) {
  const ext = path.extname(archivo);
  const base = String(r?.campana || 'Reporte').replace(/[^\p{L}\p{N}_-]+/gu, '_');
  return `${base}_Reporte-Final${ext}`;
}

