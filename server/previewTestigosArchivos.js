import path from 'node:path';

// Carpeta de Preview Testigos en disco (capturas, creatividades y las
// imágenes publicadas en el hub del cliente). Fuera del repo: el cron de las
// 06:00 hace `git add -A`. La usan previewTestigosRoutes.js (Admin) y
// dataRoutes.js (el cliente viendo sus testigos publicados).
export const PREVIEW_TESTIGOS_DIR = process.env.PREVIEW_TESTIGOS_DIR || '/var/lib/mediaudience/preview-testigos';

export const carpetaTestigo = (id) => path.join(PREVIEW_TESTIGOS_DIR, String(Number(id)));

// Vistas que se publican: las mismas 3 que Raiza descarga, más una miniatura
// liviana de la lámina para la tabla de Testigo (evita bajar PNG de 2-4 MB por
// fila solo para mostrar el ícono).
export const VISTAS_PUBLICABLES = ['desktop', 'mobile', 'lamina', 'miniatura'];

export const archivoPublicado = (id, vista) => path.join(carpetaTestigo(id), `publicado-${vista}.png`);
export const archivoPendiente = (id, vista) => path.join(carpetaTestigo(id), `pendiente-${vista}.png`);

// Pantallas de apps reales que sube Raiza (galería compartida de Video Reward).
export const CARPETA_APPS = path.join(PREVIEW_TESTIGOS_DIR, 'apps');
