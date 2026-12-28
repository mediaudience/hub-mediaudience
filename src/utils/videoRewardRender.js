// Recorrido de un Video Reward en 5 pantallas de celular, en canvas del
// navegador: invitación -> video (inicio) -> video (final) -> recompensa ->
// vuelve a la app. Lo que se ve en pantalla es lo que se descarga y se publica.
import { APPS_DEMO, PASOS_REWARD } from "../../shared/previewTestigos";
import { ICONOS, TEMAS, fondoDemo, iconoRecompensa, linea24, portadaDemo } from "./videoRewardArte";

const W = 390;
const H = 844;
const BISEL = 13;
const TW = W + BISEL * 2;
const TH = H + BISEL * 2;
const DISPLAY = '"Space Grotesk", "IBM Plex Sans", sans-serif';
const TEXTO = '"IBM Plex Sans", Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

const cache = new Map();
function imagen(src) {
  if (!cache.has(src)) {
    cache.set(
      src,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("No se pudo cargar una imagen de la app"));
        img.src = src;
      })
    );
  }
  return cache.get(src);
}

const idDemo = (app) => (app?.startsWith("demo:") ? app.slice(5) : null);
const colorNav = (tema, activo) => (activo ? "#FFFFFF" : tema.barra === "#0a1319" ? "#7d8f97" : "#c3cbe6");

// Carga una vez todo lo que hace falta para dibujar de forma síncrona.
export async function cargarArte(reward) {
  const demo = idDemo(reward.app);
  const fuentes = { regalo: ICONOS.regalo, premio: ICONOS[reward.unidad === "monedas" ? "montonMonedas" : iconoRecompensa(reward.unidad)], unidad: ICONOS[iconoRecompensa(reward.unidad)] };
  for (const [k, c] of [["cerrar", "#FFFFFF"], ["volumen", "#FFFFFF"]]) fuentes[k] = linea24(k, c);
  fuentes.cerrarGris = linea24("cerrar", "#9aa3b8");
  if (demo) {
    const tema = TEMAS[demo];
    fuentes.fondo = fondoDemo(demo);
    fuentes.portada = portadaDemo(demo);
    fuentes.icono = ICONOS[tema.icono];
    fuentes.ajustes = linea24("ajustes", "#FFFFFF");
    tema.nav.forEach(([n], i) => (fuentes[`nav${i}`] = linea24(n, colorNav(tema, i === 0))));
    for (const [n] of tema.recompensas) fuentes[`r_${n}`] = ICONOS[n];
  }
  const pares = await Promise.all(Object.entries(fuentes).map(async ([k, src]) => [k, await imagen(src)]));
  return { deApp: reward.app, deUnidad: reward.unidad, ...Object.fromEntries(pares) };
}

function caja(x, X, Y, w, h, r, color) {
  x.beginPath();
  x.roundRect(X, Y, w, h, r);
  x.fillStyle = color;
  x.fill();
}

function texto(x, t, X, Y, { fuente, color = "#FFFFFF", alinear = "left", max }) {
  x.fillStyle = color;
  x.textAlign = alinear;
  x.textBaseline = "alphabetic";
  let px = Number(fuente.match(/(\d+)px/)[1]);
  x.font = fuente;
  while (max && px > 9 && x.measureText(t).width > max) x.font = fuente.replace(/\d+px/, `${--px}px`);
  x.fillText(t, X, Y);
}

function lineas(x, t, max) {
  const out = [];
  let actual = "";
  for (const p of t.split(" ")) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (actual && x.measureText(prueba).width > max) {
      out.push(actual);
      actual = p;
    } else actual = prueba;
  }
  return [...out, actual];
}

function encajar(x, img, X, Y, w, h, modo = "cubrir", arriba = false) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const k = modo === "cubrir" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const dw = iw * k;
  const dh = ih * k;
  x.save();
  x.beginPath();
  x.rect(X, Y, w, h);
  x.clip();
  x.drawImage(img, X + (w - dw) / 2, arriba ? Y : Y + (h - dh) / 2, dw, dh);
  x.restore();
}

const miles = (n) => new Intl.NumberFormat("es-PE").format(n);

// "1 moneda", "50 monedas", "1 minuto sin anuncios"
export function textoPremio({ cantidad, unidad }) {
  const u = cantidad === 1 ? unidad.replace(/^(\S+?)s\b/, "$1") : unidad;
  return `${miles(cantidad)}\u00a0${u}`; // el número no se separa de su unidad
}

// --- Pantallas -----------------------------------------------------------------

function pantallaApp(x, { reward, arte, pantallaReal }, ganado) {
  const demo = idDemo(reward.app);
  if (!demo) {
    x.fillStyle = "#0b0d12";
    x.fillRect(0, 0, W, H);
    if (pantallaReal) encajar(x, pantallaReal, 0, 0, W, H, "cubrir", true);
    return;
  }
  const tema = TEMAS[demo];
  x.drawImage(arte.fondo, 0, 0, W, H);
  // Saldo: es el de la recompensa que se gana en este video.
  const saldo = miles(reward.saldo + (ganado ? reward.cantidad : 0)) + (reward.unidad.startsWith("minutos") ? " min" : "");
  x.font = `600 20px ${DISPLAY}`;
  const anchoSaldo = x.measureText(saldo).width;
  caja(x, 18, 58, anchoSaldo + 58, 38, 19, "rgba(7,14,34,0.62)");
  x.drawImage(arte.unidad, 22, 61, 32, 32);
  texto(x, saldo, 62, 84, { fuente: `600 20px ${DISPLAY}` });
  x.drawImage(arte.ajustes, W - 50, 62, 30, 30);
  // Portada
  x.save();
  x.beginPath();
  x.roundRect(24, 116, 342, 150, 18);
  x.clip();
  x.drawImage(arte.portada, 24, 116, 342, 150);
  x.drawImage(arte.icono, 252, 152, 96, 96);
  x.restore();
  x.strokeStyle = "rgba(255,255,255,0.38)";
  x.lineWidth = 1.5;
  x.beginPath();
  x.roundRect(24, 116, 342, 150, 18);
  x.stroke();
  x.save();
  x.shadowColor = "rgba(0,0,40,0.35)";
  x.shadowBlur = 5;
  x.shadowOffsetY = 2;
  tema.titulo.split("\n").forEach((l, i) => texto(x, l, 44, 180 + i * 31, { fuente: `700 25px ${DISPLAY}`, max: 206 }));
  x.restore();
  // Botón
  caja(x, 28, 288, 334, 62, 15, tema.botonSombra);
  caja(x, 28, 284, 334, 60, 15, tema.boton);
  texto(x, tema.accion, W / 2, 322, { fuente: `600 22px ${DISPLAY}`, alinear: "center", color: demo === "ritmo" ? "#04211b" : "#FFFFFF" });
  // Panel
  const oscuro = demo === "ritmo";
  caja(x, 24, 370, 342, 206, 18, oscuro ? "#15222a" : "#fdfcf7");
  texto(x, tema.panel, 42, 404, { fuente: `600 19px ${DISPLAY}`, color: oscuro ? "#e9f3f2" : "#17213f" });
  tema.recompensas.forEach(([n, etiqueta, valor], i) => {
    const X = 40 + i * 106;
    caja(x, X, 420, 98, 92, 13, oscuro ? "#20323c" : "#e8ebf6");
    x.drawImage(arte[`r_${n}`], X + 21, 438, 56, 56);
    texto(x, etiqueta, X + 49, 533, { fuente: `500 14px ${TEXTO}`, alinear: "center", color: oscuro ? "#a9bcc1" : "#3b4663", max: 98 });
    const suma = iconoRecompensa(reward.unidad) === n;
    const v = suma ? reward.saldo + (ganado ? reward.cantidad : 0) : (valor ?? APPS_DEMO.find((a) => a.id === demo).saldo);
    texto(x, miles(v) + (n === "minutos" ? " min" : ""), X + 49, 559, { fuente: `600 19px ${DISPLAY}`, alinear: "center", color: oscuro ? "#ffffff" : "#17213f", max: 98 });
  });
  // Barra inferior
  x.fillStyle = tema.barra;
  x.fillRect(0, H - 96, W, 96);
  tema.nav.forEach(([, etiqueta], i) => {
    const cx = (W / 3) * (i + 0.5);
    x.drawImage(arte[`nav${i}`], cx - 15, H - 82, 30, 30);
    texto(x, etiqueta, cx, H - 33, { fuente: `500 14px ${TEXTO}`, alinear: "center", color: colorNav(tema, i === 0) });
  });
}

function barraEstado(x, claro = true) {
  const c = claro ? "#FFFFFF" : "#111111";
  texto(x, "9:41", 34, 34, { fuente: `600 15px ${TEXTO}`, color: c });
  x.strokeStyle = c;
  x.lineWidth = 1.3;
  x.beginPath();
  x.roundRect(W - 58, 22, 24, 12, 3.5);
  x.stroke();
  caja(x, W - 56, 24, 17, 8, 2, c);
  caja(x, W - 33, 26, 2, 4, 1, c);
}

function ventana(x, datos, { icono, titulo, detalle, boton, conCerrar, ganado }) {
  pantallaApp(x, datos, ganado);
  x.fillStyle = "rgba(4,8,20,0.66)";
  x.fillRect(0, 0, W, H);
  const ancho = 346;
  const X = (W - ancho) / 2;
  x.font = `700 25px ${DISPLAY}`;
  const lt = lineas(x, titulo, ancho - 44);
  x.font = `400 17px ${TEXTO}`;
  const ld = lineas(x, detalle, ancho - 64);
  const alto = 152 + lt.length * 32 + ld.length * 24 + 108;
  const Y = Math.round((H - alto) / 2) - 8;
  caja(x, X, Y, ancho, alto, 22, "#FFFFFF");
  x.drawImage(icono, W / 2 - 52, Y + 24, 104, 104);
  if (conCerrar) x.drawImage(datos.arte.cerrarGris, X + ancho - 44, Y + 18, 25, 25);
  let y = Y + 162;
  for (const l of lt) {
    texto(x, l, W / 2, y, { fuente: `700 25px ${DISPLAY}`, alinear: "center", color: "#141c3a", max: ancho - 36 });
    y += 32;
  }
  y += 4;
  for (const l of ld) {
    texto(x, l, W / 2, y, { fuente: `400 17px ${TEXTO}`, alinear: "center", color: "#47506c" });
    y += 24;
  }
  caja(x, X + 24, Y + alto - 86, ancho - 48, 62, 16, "#4f46e8");
  texto(x, boton, W / 2, Y + alto - 48, { fuente: `600 21px ${DISPLAY}`, alinear: "center" });
}

function pantallaVideo(x, { reward, arte, piezas }, cual) {
  x.fillStyle = "#000000";
  x.fillRect(0, 0, W, H);
  const cuadro = piezas[`video_${cual}`];
  const pasados = cual === "inicio" ? 2 : Math.max(reward.duracion - 2, 3);
  if (cuadro) {
    if (reward.ajuste === "completo") {
      // Fondo con el mismo video ampliado y desenfocado (achicar y agrandar
      // funciona en todos los navegadores, a diferencia de ctx.filter).
      const chico = document.createElement("canvas");
      chico.width = 14;
      chico.height = 30;
      encajar(chico.getContext("2d"), cuadro, 0, 0, 14, 30, "cubrir");
      x.imageSmoothingQuality = "high";
      x.drawImage(chico, 0, 0, W, H);
      x.fillStyle = "rgba(0,0,0,0.5)";
      x.fillRect(0, 0, W, H);
      encajar(x, cuadro, 0, 0, W, H, "completo");
    } else encajar(x, cuadro, 0, 0, W, H, "cubrir");
  } else {
    x.fillStyle = "#141a2a";
    x.fillRect(0, 0, W, H);
    x.strokeStyle = "rgba(88,176,255,0.7)";
    x.setLineDash([9, 8]);
    x.lineWidth = 2;
    x.beginPath();
    x.roundRect(34, 250, W - 68, 330, 16);
    x.stroke();
    x.setLineDash([]);
    texto(x, "Aquí va el video", W / 2, 422, { fuente: `600 22px ${DISPLAY}`, alinear: "center", color: "#c9d6ee" });
  }
  let g = x.createLinearGradient(0, 0, 0, 150);
  g.addColorStop(0, "rgba(0,0,0,0.78)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, W, 150);
  g = x.createLinearGradient(0, H - 150, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.82)");
  x.fillStyle = g;
  x.fillRect(0, H - 150, W, 150);
  const falta = Math.max(0, reward.duracion - pasados);
  const reloj = `${String(Math.floor(falta / 60)).padStart(2, "0")}:${String(falta % 60).padStart(2, "0")}`;
  texto(x, `Recompensa en ${reloj}`, 22, 86, { fuente: `500 18px ${TEXTO}` });
  x.drawImage(arte.cerrar, W - 50, 65, 28, 28);
  const y = H - 58;
  caja(x, 24, y - 11, 6, 22, 1.5, "#FFFFFF");
  caja(x, 36, y - 11, 6, 22, 1.5, "#FFFFFF");
  caja(x, 60, y - 3, 262, 6, 3, "rgba(255,255,255,0.32)");
  caja(x, 60, y - 3, Math.max(8, (262 * pasados) / reward.duracion), 6, 3, cual === "final" ? "#3fddb0" : "#FFFFFF");
  x.drawImage(arte.volumen, W - 52, y - 14, 28, 28);
}

function dibujarPaso(x, paso, datos) {
  const { reward, arte, piezas } = datos;
  const real = piezas[`paso_${paso}`];
  if (real) {
    x.fillStyle = "#000000";
    x.fillRect(0, 0, W, H);
    encajar(x, real, 0, 0, W, H, "completo");
    return;
  }
  const premio = textoPremio(reward);
  const demo = !!idDemo(reward.app);
  if (paso === "invitacion") {
    ventana(x, datos, { icono: arte.regalo, titulo: `¡Mira un video y gana ${premio}!`, detalle: "Puedes ver un video corto y recibir tu\u00a0recompensa.", boton: "Ver video", conCerrar: true, ganado: false });
  } else if (paso === "premio") {
    ventana(x, datos, { icono: arte.premio, titulo: "¡Felicidades!", detalle: `${reward.cantidad === 1 ? "Ganaste" : "Has ganado"} ${premio}`, boton: "Continuar", ganado: true });
  } else if (paso === "app") {
    pantallaApp(x, datos, true);
    if (!demo) {
      // En una app real no se toca su pantalla: solo un aviso de lo ganado.
      const t = `+${premio}`;
      x.font = `600 19px ${DISPLAY}`;
      const w = x.measureText(t).width + 76;
      caja(x, (W - w) / 2, 116, w, 50, 25, "rgba(10,16,34,0.88)");
      x.drawImage(arte.unidad, (W - w) / 2 + 12, 123, 36, 36);
      texto(x, t, (W - w) / 2 + 56, 148, { fuente: `600 19px ${DISPLAY}` });
    }
  } else pantallaVideo(x, datos, paso);
  // Las capturas de una app real ya traen su propia barra de estado.
  if (demo || paso === "inicio" || paso === "final") barraEstado(x);
}

// Celular con una pantalla, en (X, Y) y con el ancho pedido.
function celular(x, paso, datos, X, Y, ancho) {
  const k = ancho / TW;
  x.save();
  x.translate(X, Y);
  x.scale(k, k);
  x.save();
  x.shadowColor = "rgba(0,0,0,0.42)";
  x.shadowBlur = 34;
  x.shadowOffsetY = 14;
  caja(x, 0, 0, TW, TH, 60, "#0c0d11");
  x.restore();
  x.strokeStyle = "#555b6b";
  x.lineWidth = 2.5;
  x.beginPath();
  x.roundRect(1.25, 1.25, TW - 2.5, TH - 2.5, 59);
  x.stroke();
  x.beginPath();
  x.roundRect(BISEL, BISEL, W, H, 47);
  x.clip();
  x.translate(BISEL, BISEL);
  dibujarPaso(x, paso, datos);
  // Sobre una pantalla real no va la isla: taparía su propia barra de estado.
  if (!datos.piezas[`paso_${paso}`] && (idDemo(datos.reward.app) || paso === "inicio" || paso === "final")) caja(x, W / 2 - 55, 12, 110, 29, 15, "#050609");
  x.restore();
}

function flecha(x, cx, cy, r, color) {
  x.save();
  x.strokeStyle = color;
  x.lineWidth = r * 0.42;
  x.lineCap = "round";
  x.lineJoin = "round";
  x.beginPath();
  x.moveTo(cx - r * 0.4, cy - r);
  x.lineTo(cx + r * 0.5, cy);
  x.lineTo(cx - r * 0.4, cy + r);
  x.stroke();
  x.restore();
}

// Es un testigo de verdad solo si los 5 pasos son capturas tomadas en la app.
export const esSimulacion = (piezas) => !PASOS_REWARD.every((p) => piezas?.[`paso_${p.id}`]);

const AVISO = "SIMULACIÓN DEL FORMATO";

function etiqueta(x, t, derecha, Y, px) {
  x.font = `500 ${px}px ${MONO}`;
  const w = x.measureText(t).width + px * 1.8;
  caja(x, derecha - w, Y, w, px * 2, px * 0.4, "rgba(216,182,80,0.16)");
  x.strokeStyle = "#d8b650";
  x.lineWidth = 1.5;
  x.stroke();
  texto(x, t, derecha - w / 2, Y + px * 1.36, { fuente: `500 ${px}px ${MONO}`, alinear: "center", color: "#d8b650" });
}

function fila(x, datos, X, Y, ancho, gap) {
  const w = (ancho - gap * 4) / 5;
  const h = (w * TH) / TW;
  PASOS_REWARD.forEach((p, i) => {
    const px = X + i * (w + gap);
    celular(x, p.id, datos, px, Y, w);
    if (i < 4) flecha(x, px + w + gap / 2, Y + h / 2, Math.max(gap * 0.17, 9), "#58B0FF");
  });
  return { w, h };
}

// Los 5 celulares sobre fondo transparente, para pegar en cualquier PPT.
export function renderRecorrido(datos) {
  const c = document.createElement("canvas");
  const M = 40;
  const ancho = 2600;
  const gap = 84;
  const w = (ancho - gap * 4) / 5;
  const pie = esSimulacion(datos.piezas) ? 76 : 20;
  c.width = ancho + M * 2;
  c.height = Math.round((w * TH) / TW) + M * 2 + pie;
  const x = c.getContext("2d");
  const { h } = fila(x, datos, M, M, ancho, gap);
  if (pie > 20) {
    // Fondo sólido: se tiene que leer sobre lámina clara u oscura.
    x.font = `500 24px ${MONO}`;
    const a = x.measureText(AVISO).width + 44;
    caja(x, M + ancho - a, M + h + 40, a, 50, 8, "#0A0E17");
    texto(x, AVISO, M + ancho - a / 2, M + h + 73, { fuente: `500 24px ${MONO}`, alinear: "center", color: "#d8b650" });
  }
  return c;
}

// Un solo paso, en grande.
export function renderPaso(paso, datos) {
  const c = document.createElement("canvas");
  const k = 2;
  const pie = datos.piezas[`paso_${paso}`] ? 0 : 44;
  c.width = (TW + 60) * k;
  c.height = (TH + 60 + pie) * k;
  const x = c.getContext("2d");
  x.scale(k, k);
  celular(x, paso, datos, 30, 22, TW);
  if (pie) {
    x.font = `500 13px ${MONO}`;
    const a = x.measureText(AVISO).width + 24;
    caja(x, (TW + 60 - a) / 2, TH + 50, a, 28, 5, "#0A0E17");
    texto(x, AVISO, (TW + 60) / 2, TH + 68, { fuente: `500 13px ${MONO}`, alinear: "center", color: "#d8b650" });
  }
  return c;
}

// Lámina 16:9 para el reporte, con el mismo fondo Signal que los demás testigos.
export function renderLaminaReward(datos, { campana, cliente, appNombre, fecha }) {
  const LW = 1920;
  const LH = 1080;
  const c = document.createElement("canvas");
  c.width = LW;
  c.height = LH;
  const x = c.getContext("2d");
  x.fillStyle = "#0A0E17";
  x.fillRect(0, 0, LW, LH);
  x.strokeStyle = "rgba(255,255,255,0.035)";
  x.lineWidth = 1;
  for (let i = 0; i <= LW; i += 48) {
    x.beginPath();
    x.moveTo(i + 0.5, 0);
    x.lineTo(i + 0.5, LH);
    x.stroke();
  }
  for (let j = 0; j <= LH; j += 48) {
    x.beginPath();
    x.moveTo(0, j + 0.5);
    x.lineTo(LW, j + 0.5);
    x.stroke();
  }
  const M = 96;
  const simulado = esSimulacion(datos.piezas);
  const demo = !!idDemo(datos.reward.app);
  texto(x, simulado ? "VIDEO REWARD" : `TESTIGO  ·  VIDEO REWARD  ·  ${appNombre.toUpperCase()}`, M, 104, { fuente: `500 18px ${MONO}`, color: "#58B0FF" });
  texto(x, campana || "", M, 162, { fuente: `600 44px ${DISPLAY}`, color: "#E9EDF6", max: 1300 });
  texto(x, [cliente, demo ? null : `App: ${appNombre}`, fecha].filter(Boolean).join("  ·  "), M, 200, { fuente: `400 20px ${TEXTO}`, color: "#8A93A9" });
  x.font = `600 24px ${DISPLAY}`;
  const lw = x.measureText("mediaudience").width;
  texto(x, "mediaudience", LW - M - lw, 104, { fuente: `600 24px ${DISPLAY}`, color: "#E9EDF6" });
  x.fillStyle = "#58B0FF";
  x.beginPath();
  x.arc(LW - M - lw - 16, 96, 6, 0, Math.PI * 2);
  x.fill();
  const Y = 262;
  const gap = 42;
  if (simulado) etiqueta(x, AVISO, LW - M, 140, 17);
  const { w, h } = fila(x, datos, M, Y, LW - M * 2, gap);
  PASOS_REWARD.forEach((p, i) => {
    texto(x, `${i + 1}. ${p.nombre}`, M + i * (w + gap) + w / 2, Y + h + 46, { fuente: `500 19px ${TEXTO}`, alinear: "center", color: "#A3ABBF" });
  });
  return c;
}
