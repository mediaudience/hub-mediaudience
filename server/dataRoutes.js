import { Router } from 'express';
import { requireUser } from './middleware.js';
import { perfilPuedeVer } from '../shared/perfilesInterno.js';
import { getCanalesPublicos, getDirDeCanal, getRendimientoGeneral, getClientesVisibles, puedeVerTestigoHub, puedeVerReporteFinal, getCampanasClienteCanal } from './dataAccess.js';
import { registrarActividad } from './activityLog.js';
import { ARCHIVO_VALIDO, carpetaReporte, nombreDescarga } from './reportesFinales.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { archivoPublicado, VISTAS_PUBLICABLES } from './previewTestigosArchivos.js';
import db from './db.js';

const router = Router();
router.use(requireUser);

// Catálogo de servicios activos -- alimenta Sidebar/rutas del frontend, que ya
// no traen una lista hardcodeada de canales.
router.get('/', (req, res) => {
  res.json({ canales: getCanalesPublicos() });
});

// Clientes visibles del usuario a nivel de cuenta -- alimenta el selector de
// "Cliente activo" en el menú de la cuenta (Navbar), no depende del canal.
// Mismo gate que /:canal/rendimiento-general: Administrativo no tiene la
// sección "Campañas" (ver shared/perfilesInterno.js), así que tampoco tiene
// sentido que vea este selector -- el frontend ya trata un 403 acá como
// lista vacía (ver ClienteActivoContext.jsx), no rompe nada.
router.get('/clientes-visibles', (req, res) => {
  if (req.user.rol === 'usuario_interno' && !perfilPuedeVer(req.user.perfil, 'campanas')) {
    return res.status(403).json({ error: 'No autorizado' });
  }
  res.json({ clientes: getClientesVisibles(req.user) });
});

// Imagen de un testigo publicado por Raiza en la campaña (Preview Testigos ->
// pestaña Testigo del cliente). Mismas reglas de acceso que la pestaña.
router.get('/testigos-hub/:id/:vista', (req, res) => {
  if (req.user.rol === 'usuario_interno' && !perfilPuedeVer(req.user.perfil, 'campanas')) {
    return res.status(403).json({ error: 'No autorizado' });
  }
  const vista = req.params.vista;
  const t = db
    .prepare('SELECT id, cliente_id, canal, anunciante, publicado_at, publicado_vistas FROM preview_testigos WHERE id = ?')
    .get(Number(req.params.id));
  let vistas = [];
  try {
    vistas = JSON.parse(t?.publicado_vistas || '[]');
  } catch {
    vistas = [];
  }
  if (!t || !VISTAS_PUBLICABLES.includes(vista) || !vistas.includes(vista) || !puedeVerTestigoHub(req.user, t)) {
    return res.status(404).json({ error: 'Testigo no encontrado' });
  }
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' });
  if (req.query.descargar) res.attachment(`Testigo_${t.id}_${vista}.png`);
  res.type('image/png').sendFile(archivoPublicado(t.id, vista));
});

// Reporte final publicado de una campaña (láminas, PDF y PPTX). Mismas reglas
// de acceso que la pestaña Testigo.
router.get('/reportes-finales/:id/:archivo', (req, res) => {
  if (req.user.rol === 'usuario_interno' && !perfilPuedeVer(req.user.perfil, 'campanas')) {
    return res.status(403).json({ error: 'No autorizado' });
  }
  const r = db
    .prepare('SELECT id, cliente_id, canal, campana, anunciante, publicado_at FROM reportes_finales WHERE id = ?')
    .get(Number(req.params.id));
  const archivo = req.params.archivo;
  const ruta = r ? path.join(carpetaReporte(r.id, 'publicado'), archivo) : null;
  if (!r || !ARCHIVO_VALIDO.test(archivo) || !puedeVerReporteFinal(req.user, r) || !existsSync(ruta)) {
    return res.status(404).json({ error: 'Reporte no encontrado' });
  }
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  if (req.query.descargar) res.attachment(nombreDescarga(r, archivo));
  res.sendFile(ruta);
});

router.param('canal', (req, res, next, canal) => {
  const dir = getDirDeCanal(canal);
  if (!dir) return res.status(404).json({ error: 'Canal no encontrado' });
  req.canalDir = dir;
  next();
});

// Administrativo no tiene la sección "Campañas" (ver shared/perfilesInterno.js)
// -- bloqueado acá además de escondido en el nav, para no depender solo de
// que no le muestren el link.
router.get('/:canal/rendimiento-general', async (req, res, next) => {
  if (req.user.rol === 'usuario_interno' && !perfilPuedeVer(req.user.perfil, 'campanas')) {
    return res.status(403).json({ error: 'No autorizado' });
  }
  try {
    res.json(await getRendimientoGeneral(req.canalDir, req.user));
  } catch (err) {
    next(err);
  }
});

// Fecha de fin de una campaña (2026-12-15): la carga Admin/Super Admin desde
// la cabecera de la campaña en Rendimiento General. fechaFin null = borrarla.
router.put('/:canal/fecha-fin', async (req, res, next) => {
  if (!['super_admin', 'admin'].includes(req.user.rol)) return res.status(403).json({ error: 'No autorizado' });
  try {
    const canal = req.params.canal;
    const clienteId = Number(req.body?.clienteId);
    const campana = String(req.body?.campana ?? '');
    const fechaFin = req.body?.fechaFin ?? null;
    if (!clienteId || !campana) return res.status(400).json({ error: 'Faltan el cliente o la campaña' });
    if (fechaFin !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(fechaFin) && !Number.isNaN(Date.parse(`${fechaFin}T12:00:00Z`)))) {
      return res.status(400).json({ error: 'Fecha inválida' });
    }
    const cliente = db.prepare('SELECT nombre FROM clientes WHERE id = ?').get(clienteId);
    const existe = cliente && (await getCampanasClienteCanal(clienteId, canal)).some((c) => c.campana === campana);
    if (!existe) return res.status(404).json({ error: 'Campaña no encontrada para ese cliente y servicio' });
    const previa = db
      .prepare('SELECT fecha_fin FROM campana_fechas_fin WHERE cliente_id = ? AND canal = ? AND campana = ?')
      .get(clienteId, canal, campana)?.fecha_fin ?? null;
    if (fechaFin === null) {
      db.prepare('DELETE FROM campana_fechas_fin WHERE cliente_id = ? AND canal = ? AND campana = ?').run(clienteId, canal, campana);
    } else {
      db.prepare(
        `INSERT INTO campana_fechas_fin (cliente_id, canal, campana, fecha_fin, actualizado_por, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT (cliente_id, canal, campana) DO UPDATE SET fecha_fin = excluded.fecha_fin,
           actualizado_por = excluded.actualizado_por, updated_at = excluded.updated_at`
      ).run(clienteId, canal, campana, fechaFin, req.user.id);
    }
    if (previa !== fechaFin) {
      registrarActividad(req, {
        actor: req.user,
        accion: fechaFin ? 'Fecha de fin de campaña' : 'Fecha de fin borrada',
        detalle: `${campana} (${cliente.nombre}, ${canal}): ${previa ?? 'sin fecha'} → ${fechaFin ?? 'sin fecha'}`,
      });
    }
    res.json({ ok: true, fechaFin });
  } catch (err) {
    next(err);
  }
});

export default router;
