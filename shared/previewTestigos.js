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

// Tamaño estándar de una imagen, por su proporción: exacto, al doble (@2x) o
// más grande. Cada formato tiene una proporción distinta, así que no hay dudas.
// null = no calza con ninguno sin deformarse o es más chica que el formato.
export function formatoDeCreatividad(ancho, alto) {
  for (const f of FORMATOS_TESTIGO) {
    const r = ancho / alto / (f.ancho / f.alto);
    if (Math.abs(r - 1) <= 0.02 && ancho >= f.ancho * 0.98) return { ...f, retina: ancho > f.ancho };
  }
  return null;
}

// --- Un banner por testigo (pedido de Jose 2026-12-28) ------------------------

// Dispositivo que se propone para un tamaño, y si entra en esa pantalla.
export const cabeEn = (dev, ancho) => ancho <= VIEWPORT_TESTIGO[dev].ancho;
export const dispositivoPara = (ancho, alto) => (ancho === 320 && alto === 100 ? "mobile" : "desktop");

// Separación en px entre dos rectángulos; null si son el mismo espacio (uno
// dentro del otro, como pasa con el div y el iframe del anuncio).
function separacion(a, b) {
  const dx = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
  const dy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
  if (dx < 0 && dy < 0) return (dx * dy) / Math.min(a.w * a.h, b.w * b.h) > 0.5 ? null : 0;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
}

// Espacios del sitio donde entra un banner de w×h, del mejor al peor: primero
// los que no tienen otro anuncio cerca y, entre esos, el que está más arriba.
export function lugaresPara(meta, w, h) {
  const espacios = meta?.espacios || [];
  const vecinos = [...espacios.filter((e) => e.origen === "detectado"), ...(meta?.anuncios || [])];
  const unicos = [];
  for (const e of espacios) {
    if (e.origen !== "detectado" || e.w !== w || e.h !== h) continue;
    if (unicos.some((u) => separacion(u, e) === null)) continue;
    const cerca = Math.min(Infinity, ...vecinos.map((v) => separacion(e, v)).filter((d) => d !== null));
    unicos.push({ ...e, nivel: cerca >= 250 ? 0 : cerca >= 60 ? 1 : 2 });
  }
  return unicos.sort((a, b) => a.nivel - b.nivel || a.y - b.y);
}

// Desplazamiento que deja el espacio al centro de la pantalla.
export function scrollPara(dev, meta, e) {
  const { alto } = VIEWPORT_TESTIGO[dev];
  return Math.round(Math.min(Math.max(e.y - (alto - e.h) / 2, 0), Math.max(0, meta.alto - alto)));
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
