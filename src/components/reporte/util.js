import { useEffect, useRef, useState } from "react";

// Utilidades del reporte rediseñado (2026-12-14, pedido de Jose + equipo de
// Ecuador): pestaña Resumen, lista de campañas en tarjetas, embudo de vistas
// y mapa por provincia. Todo se calcula con las filas ya filtradas por
// ChannelRendimientoGeneral (cliente, anunciante, campaña, motivo, periodo),
// así que el filtro de fechas y los demás filtros siguen mandando.

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "setiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

// Paleta por formato/pieza: escala Signal (azules) + teal y ámbar de marca.
export const COLORES_PIEZA = ["#1F74BF", "#68D7A1", "#95CDFF", "#D8B650", "#58B0FF", "#B48CFF", "#E4665B"];

const separarCamel = (s) =>
  s
    .replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, "$1 $2")
    .replace(/([A-ZÁÉÍÓÚÑ]+)([A-ZÁÉÍÓÚÑ][a-záéíóúñ])/g, "$1 $2")
    .trim();

const esMes = (t) => {
  const n = String(t).toLowerCase().replace(/\d+$/, "");
  return MESES.includes(n);
};

// "EC_BancoDelPacífico_BlackFriday_Ciudad_Noviembre2026" -> "Black Friday · Ciudad".
// Si hay `motivo` ("Noviembre_Black Friday_Ciudad") se prefiere ese, que ya
// viene escrito por el equipo; el código crudo se sigue mostrando debajo.
export function nombreCampana(campana, motivo) {
  if (motivo) {
    const partes = String(motivo)
      .split("_")
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => !esMes(p) && !/^(CPM|CPC|CPV|CPA|CPL)$/i.test(p));
    if (partes.length) return partes.map(separarCamel).join(" · ");
  }
  const tokens = String(campana ?? "").split("_").filter(Boolean);
  if (tokens.length > 2 && /^[A-Z]{2}$/.test(tokens[0])) tokens.splice(0, 2); // país + anunciante
  const limpio = tokens.filter((t) => !esMes(t) && !/^(CPM|CPC|CPV|CPA|CPL|\d{1,2}[A-Za-z]+\d{4}|\d+)$/i.test(t));
  const out = (limpio.length ? limpio : tokens).map(separarCamel).join(" · ");
  return out || String(campana ?? "");
}

// Motivo legible: "Diciembre_ExpediciónSuperior01_Vistas" -> "Expedición Superior01 · Vistas".
export function nombreMotivo(motivo) {
  return nombreCampana("", motivo) || String(motivo ?? "");
}

const PARTICULAS = new Set(["De", "Del", "La", "Las", "Los", "El", "Y", "En"]);
const minusculasParticulas = (t) => t.split(" ").map((w, i) => (i > 0 && PARTICULAS.has(w) ? w.toLowerCase() : w)).join(" ");
export const nombreAnunciante = (a) => minusculasParticulas(separarCamel(String(a ?? "").replace(/^[A-Z]{2}_/, "")));

export function fechaCorta(iso) {
  const [, m, d] = String(iso ?? "").split("-").map(Number);
  return m ? `${d} ${MESES_CORTOS[m - 1]}` : iso;
}
export function diaSemana(iso) {
  const [y, m, d] = String(iso ?? "").split("-").map(Number);
  return y ? DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] : "";
}
export function diasEntre(a, b) {
  const t = (iso) => Date.UTC(...String(iso).split("-").map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  return Math.round((t(b) - t(a)) / 86400000) + 1;
}
export function hoyLima() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}

const suma = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
export { suma };

// Qué métricas trae este servicio: las columnas numéricas que declaran sus
// pestañas de canalMetricas.js sobre el dataset diario. Así el Resumen nunca
// muestra algo que el servicio no ofrece (p. ej. Inversión solo donde ya se
// mostraba).
export function metricasDisponibles(uiTabs, source, rows) {
  const keys = new Set();
  for (const t of uiTabs) if (t.source === source) for (const c of t.columns ?? []) keys.add(c.key);
  const hay = (k) => keys.has(k) && rows.some((r) => Number(r[k]) > 0);
  return {
    impresiones: hay("impresionesTotales"),
    clics: hay("clicsTotales"),
    vistas: hay("vistasTotales"),
    alcance: hay("alcance"),
    inversion: hay("inversion"),
    quartiles: ["quartil25", "quartil50", "quartil75"].every((k) => rows.some((r) => Number(r[k]) > 0)),
  };
}

// Totales + serie diaria + desglose por formato de un conjunto de filas.
export function analizar(rows) {
  const porDia = new Map();
  const porFormato = new Map();
  for (const r of rows) {
    if (r.fecha) {
      if (!porDia.has(r.fecha)) porDia.set(r.fecha, []);
      porDia.get(r.fecha).push(r);
    }
    const f = r.formato || "Sin formato";
    if (!porFormato.has(f)) porFormato.set(f, []);
    porFormato.get(f).push(r);
  }
  const tot = (rs) => ({
    imp: suma(rs, "impresionesTotales"),
    cli: suma(rs, "clicsTotales"),
    vis: suma(rs, "vistasTotales"),
    alc: suma(rs, "alcance"),
    inv: suma(rs, "inversion"),
    q25: suma(rs, "quartil25"),
    q50: suma(rs, "quartil50"),
    q75: suma(rs, "quartil75"),
    q100: suma(rs, "quartil100"),
  });
  const dias = [...porDia.keys()].sort();
  const formatos = [...porFormato.entries()]
    .map(([nombre, rs]) => ({ nombre, ...tot(rs) }))
    .sort((a, b) => b.imp - a.imp);
  // Días en cero al final = filas que el equipo deja cargadas para días que
  // todavía no pasan: no cuentan como días de la campaña. (Un cero en medio
  // sí es un día real sin entrega y se mantiene.)
  const sinEntrega = (fecha) => {
    const t = tot(porDia.get(fecha));
    return !(t.imp > 0 || t.cli > 0 || t.vis > 0 || t.alc > 0);
  };
  while (dias.length > 1 && sinEntrega(dias[dias.length - 1])) dias.pop();
  return {
    total: tot(rows),
    dias: dias.map((fecha) => {
      const rs = porDia.get(fecha);
      const pf = {};
      for (const r of rs) {
        const f = r.formato || "Sin formato";
        pf[f] = pf[f] || { imp: 0, cli: 0, vis: 0 };
        pf[f].imp += Number(r.impresionesTotales) || 0;
        pf[f].cli += Number(r.clicsTotales) || 0;
        pf[f].vis += Number(r.vistasTotales) || 0;
      }
      return { fecha, ...tot(rs), porFormato: pf };
    }),
    formatos,
  };
}

export const pct = (n, d) => (d > 0 ? (n / d) * 100 : 0);
export const fmtPct = (v, k = 2) => `${(v ?? 0).toFixed(k)}%`;

// Cuenta desde 0 hasta `valor` al montar y cada vez que cambia el valor
// (p. ej. al cambiar el filtro de fechas). Respeta "reducir movimiento".
export function useCountUp(valor, dur = 1100) {
  const [v, setV] = useState(valor);
  const desde = useRef(0);
  useEffect(() => {
    const reducir = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducir || !Number.isFinite(valor)) {
      setV(valor);
      return undefined;
    }
    const inicio = desde.current;
    let raf;
    const t0 = performance.now();
    const paso = (t) => {
      const x = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - x, 3);
      setV(inicio + (valor - inicio) * e);
      if (x < 1) raf = requestAnimationFrame(paso);
      else desde.current = valor;
    };
    raf = requestAnimationFrame(paso);
    return () => {
      cancelAnimationFrame(raf);
      desde.current = valor;
    };
  }, [valor, dur]);
  return v;
}

// Retraso escalonado para entradas en cascada (clase .rep-entra en index.css).
export const cascada = (i, base = 0) => ({ animationDelay: `${(base + i * 0.07).toFixed(2)}s` });

// Fecha de fin cargada por el equipo (2026-12-15): mismo criterio que
// estadoFin() de server/reportesFinales.js, para recalcular al editarla sin
// recargar los datos.
// Último dato hasta el 30 nov 2026 = terminada sin pedir fecha (Jose, 2026-12-15).
export const CORTE_HISTORICAS = "2026-11-30";
export function estadoFinLocal(ultimoDato, fechaFin) {
  const hoy = hoyLima();
  if (fechaFin) {
    const terminada = fechaFin < hoy;
    return { estado: terminada ? "terminada" : "en_curso", fechaFin, historica: false, datosDespues: !!ultimoDato && ultimoDato > fechaFin };
  }
  const historica = !!ultimoDato && ultimoDato <= CORTE_HISTORICAS;
  return { estado: historica ? "terminada" : "sin_fecha", fechaFin: null, historica, datosDespues: false };
}

const MESES_LARGOS_MIN = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function fechaLarga(iso) {
  const [y, m, d] = String(iso ?? "").split("-").map(Number);
  return m ? `${d} de ${MESES_LARGOS_MIN[m - 1]} de ${y}` : iso;
}
