// Ilustraciones de las apps de demostración de Video Reward (dibujadas por
// nosotros, sin marcas de terceros). Son SVG sin texto: los textos los pone
// videoRewardRender.js en el canvas para que usen las fuentes del hub.

const svg = (w, h, contenido) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}" viewBox="0 0 ${w} ${h}">${contenido}</svg>`)}`;

const icono = (contenido) => svg(64, 64, contenido);

const MONEDA = (cx, cy, r) =>
  `<circle cx="${cx}" cy="${cy + r * 0.12}" r="${r}" fill="#b96a00"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffb81f"/><circle cx="${cx}" cy="${cy}" r="${r * 0.74}" fill="#ffd45a" stroke="#e08a00" stroke-width="${r * 0.09}"/><path d="M${cx} ${cy - r * 0.42}l${r * 0.13} ${r * 0.27} ${r * 0.3} ${r * 0.04}-${r * 0.22} ${r * 0.2} ${r * 0.06} ${r * 0.3}-${r * 0.27}-${r * 0.15}-${r * 0.27} ${r * 0.15} ${r * 0.06}-${r * 0.3}-${r * 0.22}-${r * 0.2} ${r * 0.3}-${r * 0.04}z" fill="#e08a00"/><path d="M${cx - r * 0.62} ${cy - r * 0.42}a${r * 0.76} ${r * 0.76} 0 0 1 ${r * 0.5}-${r * 0.36}" stroke="#fff6cf" stroke-width="${r * 0.11}" stroke-linecap="round" fill="none"/>`;
const PILA = (cx, cy, r, n) =>
  Array.from({ length: n }, (_, i) => {
    const y = cy - i * r * 0.36;
    return `<path d="M${cx - r} ${y}v${r * 0.32}a${r} ${r * 0.46} 0 0 0 ${2 * r} 0v-${r * 0.32}z" fill="#d98200"/><ellipse cx="${cx}" cy="${y}" rx="${r}" ry="${r * 0.46}" fill="#ffc534"/><ellipse cx="${cx}" cy="${y}" rx="${r * 0.68}" ry="${r * 0.29}" fill="#ffdd78" stroke="#e79a12" stroke-width="1"/>`;
  }).join("");
const GEMA = (c1, c2, c3) =>
  `<path d="M18 12h28l12 15-26 29L6 27z" fill="${c2}"/><path d="M18 12l-12 15h15z" fill="${c1}"/><path d="M46 12l12 15H43z" fill="${c3}"/><path d="M18 12h28l-3 15H21z" fill="${c1}"/><path d="M21 27h22L32 56z" fill="${c2}"/><path d="M43 27h15L32 56z" fill="${c3}"/><path d="M23 16h9l-2 7h-8z" fill="#fff" opacity=".55"/>`;

export const ICONOS = {
  regalo: icono(
    `<rect x="9" y="27" width="46" height="31" rx="4" fill="#e65fd6"/><rect x="9" y="27" width="46" height="8" fill="#b83fb0" opacity=".45"/><rect x="5" y="19" width="54" height="13" rx="4" fill="#f57ee6"/><rect x="26" y="19" width="12" height="39" fill="#ffc534"/><rect x="26" y="19" width="12" height="13" fill="#ffd978"/><path d="M32 19C22 19 12 17 13 10c1-7 12-5 19 9z" fill="#f0484f"/><path d="M32 19c10 0 20-2 19-9-1-7-12-5-19 9z" fill="#f0484f"/><path d="M30 17c-5-1-12-2-11-6 1-3 7-1 11 6zM34 17c5-1 12-2 11-6-1-3-7-1-11 6z" fill="#b8272f"/><circle cx="32" cy="18" r="4.5" fill="#ff6b71"/>`
  ),
  monedas: icono(`${MONEDA(32, 32, 26)}`),
  montonMonedas: icono(`${PILA(18, 46, 13, 3)}${PILA(47, 48, 13, 2)}${PILA(33, 34, 13, 3)}`),
  diamantes: icono(GEMA("#7fd3ff", "#2f8dff", "#1766d9")),
  gemaRosa: icono(GEMA("#ffa4dc", "#f0479f", "#bd2478")),
  gemaVerde: icono(GEMA("#96f2c2", "#23c17c", "#108a56")),
  gemaAmbar: icono(GEMA("#ffe08a", "#ffab2e", "#d97b06")),
  vidas: icono(
    `<path d="M32 57C10 41 5 31 6 22 7 12 15 7 22 8c5 0 8 3 10 7 2-4 5-7 10-7 7-1 15 4 16 14 1 9-4 19-26 35z" fill="#f0435a"/><path d="M15 25c0-6 3-9 8-10" stroke="#ffb3bd" stroke-width="4.5" stroke-linecap="round" fill="none"/>`
  ),
  puntos: icono(
    `<path d="M32 5l8.3 17 18.7 2.6-13.6 13 3.3 18.6L32 47.300l-16.700 8.900 3.300-18.600L5 24.600 23.700 22z" fill="#ffc22e" stroke="#e58e00" stroke-width="2.500" stroke-linejoin="round"/><path d="M27 20l5-10" stroke="#fff3c4" stroke-width="3.500" stroke-linecap="round"/>`
  ),
  pases: icono(
    `<path d="M6 16h52v10a6 6 0 0 0 0 12v10H6V38a6 6 0 0 0 0-12z" fill="#ee4058"/><path d="M11 21h42v3.500a11 11 0 0 0 0 15V43H11v-3.500a11 11 0 0 0 0-15z" fill="none" stroke="#ffb0ba" stroke-width="2"/><path d="M32 23l7 9-7 9-7-9z" fill="#ffd45a"/>`
  ),
  minutos: icono(
    `<circle cx="32" cy="32" r="26" fill="#1fc8a5"/><circle cx="32" cy="32" r="19.500" fill="#e9fffa"/><path d="M32 20v12l8 6" stroke="#0d7f68" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
  ),
  cofre: icono(
    `<path d="M9 30c0-15 9-20 23-20s23 5 23 20z" fill="#8a4fd8"/><path d="M12 30c0-12 7-16 20-16s20 4 20 16z" fill="#4d2391"/><path d="M14 30c4-8 32-8 36 0z" fill="#ffd45a"/><circle cx="24" cy="27" r="4" fill="#ffb81f"/><circle cx="34" cy="25" r="4.500" fill="#ffe08a"/><circle cx="42" cy="28" r="3.500" fill="#ffb81f"/><rect x="8" y="30" width="48" height="26" rx="4" fill="#9a5fe8"/><rect x="8" y="30" width="48" height="6" fill="#ffc534"/><rect x="13" y="30" width="6" height="26" fill="#ffc534"/><rect x="45" y="30" width="6" height="26" fill="#ffc534"/><rect x="26" y="32" width="12" height="13" rx="3" fill="#ffdd78" stroke="#c98200" stroke-width="1.500"/><circle cx="32" cy="38" r="2.300" fill="#7a4b00"/>`
  ),
};

// Íconos de línea para la barra y los controles (un solo color).
const linea = (color, d, relleno = false) =>
  svg(24, 24, relleno ? `<path d="${d}" fill="${color}"/>` : `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
const D = {
  inicio: ["M3 11.500L12 4l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", true],
  torneo: ["M7 3h10v2h4v3a5 5 0 0 1-4.600 5A5.500 5.500 0 0 1 13 15.900V18h3v3H8v-3h3v-2.100A5.500 5.500 0 0 1 7.600 13 5 5 0 0 1 3 8V5h4zM7 7H5v1a3 3 0 0 0 2 2.800zM17 7v3.800A3 3 0 0 0 19 8V7z", true],
  tienda: ["M4 4h16l1.500 5a3 3 0 0 1-1.500 2.600V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8.400A3 3 0 0 1 2.500 9zM8 14v4h8v-4z", true],
  buscar: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.200 16.200L21 21"],
  biblioteca: ["M5 4v16M10 4v16M15 4.500l5 15"],
  ajustes: ["M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z"],
  cerrar: ["M5 5l14 14M19 5L5 19"],
  volumen: ["M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"],
};
export const linea24 = (nombre, color) => linea(color, ...D[nombre]);

// --- Fondos de cada app (390 × 844) ------------------------------------------

const arbol = (x, y, k, c = "#2f9e57") =>
  `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-5" y="-8" width="10" height="26" rx="3" fill="#7d4d2a"/><path d="M0-86L30-38H17L36-6H-36L-17-38H-30z" fill="${c}"/><path d="M0-86L30-38H17L36-6H4z" fill="#000" opacity=".12"/></g>`;
const nube = (x, y, k) =>
  `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff"><ellipse cx="0" cy="0" rx="44" ry="17"/><circle cx="-16" cy="-10" r="17"/><circle cx="12" cy="-15" r="22"/></g>`;
const arbusto = (x, y, k) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><circle cx="-20" cy="0" r="17" fill="#278a49"/><circle cx="20" cy="0" r="18" fill="#278a49"/><circle cx="0" cy="-8" r="22" fill="#34a65b"/></g>`;
const ficha = (x, y, c, c2) =>
  `<g transform="translate(${x} ${y})"><rect width="68" height="68" rx="16" y="5" fill="${c2}"/><rect width="68" height="68" rx="16" fill="${c}"/><rect x="7" y="6" width="54" height="18" rx="9" fill="#fff" opacity=".22"/></g>`;

const FONDOS = {
  bosque: `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c7fe0"/><stop offset="1" stop-color="#a7e4ff"/></linearGradient><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ccf4b"/><stop offset="1" stop-color="#3f9a3a"/></linearGradient></defs>
    <rect width="390" height="844" fill="url(#c)"/>${nube(232, 92, 0.62)}${nube(330, 312, 0.7)}
    <path d="M0 330C60 262 120 268 190 306s150-40 200-26v564H0z" fill="#68b8a6"/>
    <path d="M0 372c90-46 170-30 236-8s110-8 154-20v500H0z" fill="#4fae6b"/>
    ${arbol(30, 398, 1.05, "#2c9156")}${arbol(82, 388, 0.8)}${arbol(352, 392, 1.1, "#2c9156")}${arbol(300, 384, 0.8)}
    <path d="M0 420c110-34 270-34 390 0v424H0z" fill="url(#p)"/>
    <path d="M196 408c-46 60 60 88 6 158S60 700 96 844h206c-4-120 84-176 30-268S170 470 218 408z" fill="#f3cf8e"/><path d="M196 408c-46 60 60 88 6 158S60 700 96 844h24C96 706 190 654 226 570s-52-96-8-162z" fill="#d9ab62" opacity=".55"/>
    ${arbusto(44, 520, 1)}${arbusto(356, 560, 1.1)}${arbusto(40, 700, 1.15)}${arbusto(362, 716, 0.9)}${arbol(346, 668, 1)}${arbol(46, 636, 0.95)}
    <g fill="#ff8fb7"><circle cx="70" cy="588" r="5"/><circle cx="322" cy="612" r="5"/><circle cx="92" cy="732" r="5"/></g><g fill="#fff3a6"><circle cx="330" cy="500" r="4.500"/><circle cx="60" cy="470" r="4.500"/><circle cx="300" cy="752" r="4.500"/></g>`,
  gemas: `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241058"/><stop offset=".55" stop-color="#5b2596"/><stop offset="1" stop-color="#a03c9c"/></linearGradient><radialGradient id="l"><stop offset="0" stop-color="#ffd7a0"/><stop offset="1" stop-color="#ff8f9a"/></radialGradient></defs>
    <rect width="390" height="844" fill="url(#c)"/>
    <g fill="#fff">${[[30, 90, 1.6], [88, 150, 1], [140, 84, 1.3], [210, 130, 1.8], [262, 70, 1.1], [352, 196, 1.5], [300, 250, 1], [44, 260, 1.4], [120, 300, 1], [368, 320, 1.6], [20, 420, 1.2], [372, 460, 1]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>
    <circle cx="318" cy="150" r="46" fill="url(#l)"/><ellipse cx="318" cy="152" rx="80" ry="15" fill="none" stroke="#ffd9f3" stroke-width="5" opacity=".75" transform="rotate(-18 318 152)"/><path d="M276 132a46 46 0 0 1 84 0z" fill="url(#l)"/>
    <path d="M0 560l70-90 56 66 74-116 78 112 52-58 60 76v294H0z" fill="#3a1570" opacity=".75"/><path d="M0 640l90-70 80 62 90-84 130 92v204H0z" fill="#2a0d57"/>
    ${[["#ff6fb3", "#b93779"], ["#4bb6ff", "#1f6fc0"], ["#ffc04a", "#c27a0c"], ["#53dc9b", "#1f8f5c"]].map(([a, b], i) => ficha(32 + i * 86, 600, a, b)).join("")}
    ${[["#53dc9b", "#1f8f5c"], ["#ffc04a", "#c27a0c"], ["#ff6fb3", "#b93779"], ["#4bb6ff", "#1f6fc0"]].map(([a, b], i) => ficha(32 + i * 86, 684, a, b)).join("")}`,
  trivia: `<defs><linearGradient id="c" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#ff9d2f"/><stop offset=".6" stop-color="#f4515f"/><stop offset="1" stop-color="#c72f7d"/></linearGradient></defs>
    <rect width="390" height="844" fill="url(#c)"/>
    <g fill="#fff" opacity=".09">${Array.from({ length: 12 }, (_, i) => `<path d="M195 330L${195 + 900 * Math.cos((i * Math.PI) / 6)} ${330 + 900 * Math.sin((i * Math.PI) / 6)}L${195 + 900 * Math.cos((i * Math.PI) / 6 + 0.26)} ${330 + 900 * Math.sin((i * Math.PI) / 6 + 0.26)}z"/>`).join("")}</g>
    <g opacity=".95"><circle cx="54" cy="168" r="9" fill="#ffe27a"/><rect x="322" y="196" width="16" height="16" rx="3" fill="#7fe3ff" transform="rotate(24 330 204)"/><path d="M344 556l12 20h-24z" fill="#ffe27a"/><circle cx="352" cy="690" r="8" fill="#7fe3ff"/><rect x="34" y="590" width="15" height="15" rx="3" fill="#fff" transform="rotate(-20 41 597)"/><path d="M52 706l11 19H41z" fill="#8bf0b9"/></g>`,
  ritmo: `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d4f4b"/><stop offset=".5" stop-color="#0c1d24"/><stop offset="1" stop-color="#080d12"/></linearGradient></defs>
    <rect width="390" height="844" fill="url(#c)"/><circle cx="340" cy="90" r="150" fill="#1fc8a5" opacity=".14"/><circle cx="20" cy="330" r="120" fill="#7b61ff" opacity=".13"/>
    <g fill="#1fc8a5" opacity=".5">${Array.from({ length: 33 }, (_, i) => { const h = 16 + Math.abs(Math.sin(i * 0.9) * 46 + Math.sin(i * 2.3) * 22); return `<rect x="${22 + i * 10.600}" y="${700 - h / 2}" width="5" height="${h}" rx="2.500"/>`; }).join("")}</g>`,
};

// Portada del banner de la app (342 × 150), con espacio para el texto a la
// izquierda.
const PORTADAS = {
  bosque: `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a93f2"/><stop offset="1" stop-color="#93dcff"/></linearGradient></defs><rect width="342" height="150" fill="url(#b)"/>${nube(296, 36, 0.7)}<path d="M0 118c80-26 220-26 342-8v40H0z" fill="#f3cf8e"/><path d="M0 112c60-20 130-14 170-4s110-12 172-10v16C220 106 90 106 0 126z" fill="#5cba4b"/>${arbusto(26, 116, 0.6)}`,
  gemas: `<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a35c9"/><stop offset="1" stop-color="#e0559f"/></linearGradient></defs><rect width="342" height="150" fill="url(#b)"/><path d="M0 150l70-54 60 40 80-60 132 74z" fill="#3a1570" opacity=".45"/>`,
  trivia: `<rect width="342" height="150" fill="#7b2cc9"/><path d="M190 150L342 0v150z" fill="#9a4be6"/><circle cx="30" cy="124" r="7" fill="#ffe27a"/><circle cx="180" cy="22" r="6" fill="#7fe3ff"/>`,
  ritmo: `<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7b61ff"/><stop offset="1" stop-color="#1fc8a5"/></linearGradient></defs><rect width="342" height="150" fill="url(#b)"/><g fill="none" stroke="#fff" opacity=".2" stroke-width="8"><circle cx="292" cy="80" r="44"/><circle cx="292" cy="80" r="70"/><circle cx="292" cy="80" r="96"/></g>`,
};

export const TEMAS = {
  bosque: { boton: "#1f9d4d", botonSombra: "#12703a", barra: "#0e3769", titulo: "¡Sigue jugando\ny gana más!", accion: "Jugar", panel: "Mis recompensas", icono: "cofre", chip: "monedas", nav: [["inicio", "Inicio"], ["torneo", "Torneo"], ["tienda", "Tienda"]], recompensas: [["monedas", "Monedas"], ["diamantes", "Diamantes", 5], ["pases", "Pases", 2]] },
  gemas: { boton: "#e8418f", botonSombra: "#a32463", barra: "#1c0a40", titulo: "Nivel 24\nte espera", accion: "Continuar nivel", panel: "Mi colección", icono: "gemaRosa", chip: "diamantes", nav: [["inicio", "Inicio"], ["torneo", "Ranking"], ["tienda", "Tienda"]], recompensas: [["diamantes", "Diamantes"], ["gemaVerde", "Esmeraldas", 12], ["gemaAmbar", "Topacios", 8]] },
  trivia: { boton: "#1b9fd8", botonSombra: "#0f6d97", barra: "#5b1650", titulo: "¡Demuestra\ncuánto sabes!", accion: "Jugar una ronda", panel: "Mi progreso", icono: "puntos", chip: "vidas", nav: [["inicio", "Inicio"], ["torneo", "Duelos"], ["tienda", "Tienda"]], recompensas: [["vidas", "Vidas"], ["puntos", "Puntos", 840], ["pases", "Pases", 1]] },
  ritmo: { boton: "#1fc8a5", botonSombra: "#0f7c66", barra: "#0a1319", titulo: "Tu mezcla\nde hoy", accion: "Reproducir", panel: "Mi cuenta", icono: "minutos", chip: "minutos", nav: [["inicio", "Inicio"], ["buscar", "Buscar"], ["biblioteca", "Biblioteca"]], recompensas: [["minutos", "Sin anuncios"], ["vidas", "Favoritas", 48], ["puntos", "Listas", 6]] },
};

export const fondoDemo = (id) => svg(390, 844, FONDOS[id]);
export const portadaDemo = (id) => svg(342, 150, PORTADAS[id]);

export const iconoRecompensa = (unidad) =>
  ({ monedas: "monedas", diamantes: "diamantes", vidas: "vidas", puntos: "puntos", "minutos sin anuncios": "minutos" })[unidad] || "monedas";
