import { Router } from 'express';
import { requireUser } from './middleware.js';
import { perfilPuedeVer } from '../shared/perfilesInterno.js';
import { getCanalesPublicos, getDirDeCanal, getRendimientoGeneral, getClientesVisibles, puedeVerTestigoHub, puedeVerReporteFinal } from './dataAccess.js';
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

export default router;
