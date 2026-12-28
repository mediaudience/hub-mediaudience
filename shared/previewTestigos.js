// Admin > Preview Testigos: formatos IAB que Raiza sube y que se buscan en la
// captura del medio. Compartido por el backend (detección, validación de
// creatividades) y el frontend (chips, agregar espacio a mano).
export const FORMATOS_TESTIGO = [
  { ancho: 970, alto: 250, dispositivo: "desktop" },
  { ancho: 728, alto: 90, dispositivo: "desktop" },
  { ancho: 300, alto: 600, dispositivo: "desktop" },
  { ancho: 160, alto: 600, dispositivo: "desktop" },
  { ancho: 300, alto: 250, dispositivo: "desktop + mobile" },
  { ancho: 320, alto: 100, dispositivo: "mobile" },
];

// Viewport con el que se captura cada dispositivo (px CSS). Mobile se saca a
// 2x para que se vea nítido en la lámina del reporte.
export const VIEWPORT_TESTIGO = {
  desktop: { ancho: 1366, alto: 768, escala: 1 },
  mobile: { ancho: 390, alto: 844, escala: 2 },
};

export const TESTIGO_MAX_MB = 5;

// Tamaño estándar de una creatividad: exacto o al doble (@2x, retina).
export function formatoDeCreatividad(ancho, alto) {
  for (const f of FORMATOS_TESTIGO) {
    if (f.ancho === ancho && f.alto === alto) return { ...f, retina: false };
    if (f.ancho * 2 === ancho && f.alto * 2 === alto) return { ...f, retina: true };
  }
  return null;
}

// --- Creatividades en tag (script, iframe) ----------------------------------

export const TAG_MAX_CARACTERES = 60000;
// Segundos en los que se fotografía el tag: la mayoría de los banners animados
// termina su recorrido antes de los 15 s.
export const TAG_SEGUNDOS = [1, 3, 5, 8, 11, 15];

// Tamaño que declara el tag. Devuelve el formato aceptado, o null si no trae
// ninguno o trae más de uno distinto (ahí lo elige Raiza).
export function tamanoDeTag(tag) {
  const t = String(tag || "");
  const hallados = new Set();
  const sumar = (a, b) => {
    const f = FORMATOS_TESTIGO.find((x) => x.ancho === Number(a) && x.alto === Number(b));
    if (f) hallados.add(`${f.ancho}x${f.alto}`);
  };
  for (const m of t.matchAll(/(?<!\d)(\d{2,4})\s*[x×]\s*(\d{2,4})(?!\d)/gi)) sumar(m[1], m[2]);
  for (const m of t.matchAll(/\[\s*(\d{2,4})\s*,\s*(\d{2,4})\s*\]/g)) sumar(m[1], m[2]);
  for (const m of t.matchAll(/width\s*[=:]\s*["']?\s*(\d{2,4})(?:px)?["']?[^<>]{0,120}?height\s*[=:]\s*["']?\s*(\d{2,4})/gi)) sumar(m[1], m[2]);
  for (const m of t.matchAll(/height\s*[=:]\s*["']?\s*(\d{2,4})(?:px)?["']?[^<>]{0,120}?width\s*[=:]\s*["']?\s*(\d{2,4})/gi)) sumar(m[2], m[1]);
  if (hallados.size !== 1) return null;
  const [ancho, alto] = [...hallados][0].split("x").map(Number);
  return { ancho, alto };
}

// --- Video Reward (formato de apps) -----------------------------------------

export const PASOS_REWARD = [
  { id: "invitacion", nombre: "Invitación" },
  { id: "inicio", nombre: "Video, inicio" },
  { id: "final", nombre: "Video, final" },
  { id: "premio", nombre: "Recompensa" },
  { id: "app", nombre: "Vuelve a la app" },
];

// Apps de demostración: dibujadas por nosotros, sin marcas de terceros.
export const APPS_DEMO = [
  { id: "bosque", nombre: "Bosque Saltarín", genero: "Juego casual", cantidad: 50, unidad: "monedas", saldo: 120 },
  { id: "gemas", nombre: "Gemas Cósmicas", genero: "Puzzle", cantidad: 10, unidad: "diamantes", saldo: 35 },
  { id: "trivia", nombre: "Trivia Latina", genero: "Preguntas", cantidad: 3, unidad: "vidas", saldo: 2 },
  { id: "ritmo", nombre: "Ritmo", genero: "Música", cantidad: 30, unidad: "minutos sin anuncios", saldo: 0 },
];

export const RECOMPENSAS = ["monedas", "diamantes", "vidas", "minutos sin anuncios", "puntos"];

export const configRewardDefecto = (app = APPS_DEMO[0]) => ({
  app: `demo:${app.id}`,
  cantidad: app.cantidad,
  unidad: app.unidad,
  saldo: app.saldo,
  duracion: 30,
  ajuste: "cubrir",
});
