import { useEffect, useMemo, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { formatNumber, formatCurrency } from "../../utils/format";
import { normalizarUbicacion } from "../../data/geoCoordenadas";
import { indiceProvinciasDe, PAISES_CON_PROVINCIAS } from "../../data/provinciasIndex";
import { suma } from "./util";

const W = 560;
const H = 600;
const PAD = 14;
const ESCALA = ["#13294A", "#0E4F86", "#1F74BF", "#3690E3", "#58B0FF", "#95CDFF"];
const NOMBRE_PAIS = { Ecuador: "Ecuador", Peru: "Perú" };

// Decide qué país dibujar: el que más ubicaciones del Geo reconoce a nivel
// provincia/departamento. Devuelve null si menos de 2 calzan (datos por
// ciudad o por país): ahí sigue el mapa de puntos de siempre (GeoMap.jsx).
export function usePaisDeProvincias(rows) {
  const [res, setRes] = useState({ listo: false, pais: null, indice: null });
  const ubicaciones = useMemo(() => [...new Set(rows.map((r) => r.ubicacion).filter(Boolean))], [rows]);
  useEffect(() => {
    let vivo = true;
    (async () => {
      let mejor = { pais: null, indice: null, n: 0 };
      for (const pais of PAISES_CON_PROVINCIAS) {
        const indice = await indiceProvinciasDe(pais);
        if (!indice) continue;
        const nombres = new Set(ubicaciones.map((u) => indice.get(normalizarUbicacion(u))?.properties.name).filter(Boolean));
        if (nombres.size > mejor.n) mejor = { pais, indice, n: nombres.size };
      }
      if (vivo) setRes({ listo: true, pais: mejor.n >= 2 ? mejor.pais : null, indice: mejor.n >= 2 ? mejor.indice : null });
    })();
    return () => {
      vivo = false;
    };
  }, [ubicaciones]);
  return res;
}

const nombreCorto = (u) => String(u ?? "").replace(/^(provincia|departamento)\s+(de|del)\s+/i, "");

// Mapa coroplético interactivo por provincia (Ecuador) o departamento (Perú):
// color según la métrica elegida, tarjeta con el detalle al pasar el mouse o
// tocar, ranking sincronizado al lado. Las ubicaciones que no son provincia
// (ciudades, "Ecuador", locales) se listan debajo y siguen en la tabla.
export default function MapaProvincias({ rows, columns, pais, indice }) {
  const tiene = (k) => columns.some((c) => c.key === k) && rows.some((r) => Number(r[k]) > 0);
  const metricas = useMemo(() => {
    const m = [];
    if (tiene("impresionesTotales")) m.push({ key: "imp", label: "Impresiones", campo: "impresionesTotales" });
    if (tiene("clicsTotales")) m.push({ key: "cli", label: "Clics", campo: "clicsTotales" });
    if (tiene("vistasTotales")) m.push({ key: "vis", label: "Vistas", campo: "vistasTotales" });
    if (tiene("quartil100") && !tiene("vistasTotales")) m.push({ key: "q100", label: "Video completo", campo: "quartil100" });
    if (tiene("vistas6seg")) m.push({ key: "v6", label: "Vistas 6 seg.", campo: "vistas6seg" });
    if (tiene("inversion")) m.push({ key: "inv", label: "Inversión", campo: "inversion", moneda: true });
    if (tiene("clicsTotales") && tiene("impresionesTotales")) m.push({ key: "ctr", label: "CTR", tasa: ["clicsTotales", "impresionesTotales"] });
    else if (tiene("vistasTotales") && tiene("impresionesTotales")) m.push({ key: "vtr", label: "VTR", tasa: ["vistasTotales", "impresionesTotales"] });
    return m.slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns]);
  const [mKey, setMKey] = useState(null);
  const metrica = metricas.find((m) => m.key === mKey) ?? metricas[0];
  const [hover, setHover] = useState(null);
  const [sel, setSel] = useState(null);

  // Agrupa filas por provincia del mapa; el resto queda como "otras".
  const { porProv, otras, total } = useMemo(() => {
    const g = new Map();
    const o = new Map();
    for (const r of rows) {
      const f = indice.get(normalizarUbicacion(r.ubicacion));
      const destino = f ? g : o;
      const clave = f ? f.properties.name : r.ubicacion || "Sin ubicación";
      if (!destino.has(clave)) destino.set(clave, []);
      destino.get(clave).push(r);
    }
    const resumen = (rs) => ({
      imp: suma(rs, "impresionesTotales"),
      cli: suma(rs, "clicsTotales"),
      vis: suma(rs, "vistasTotales"),
      q100: suma(rs, "quartil100"),
      v6: suma(rs, "vistas6seg"),
      inv: suma(rs, "inversion"),
    });
    const pp = new Map([...g.entries()].map(([k, rs]) => [k, resumen(rs)]));
    return {
      porProv: pp,
      otras: [...o.entries()].map(([k, rs]) => ({ nombre: k, ...resumen(rs) })).sort((a, b) => b.imp - a.imp),
      total: resumen(rows),
    };
  }, [rows, indice]);

  const valor = (x) => {
    if (!x || !metrica) return 0;
    if (metrica.tasa) return x.imp > 5000 || x.imp > total.imp * 0.02 ? ((metrica.key === "ctr" ? x.cli : x.vis) / x.imp) * 100 : 0;
    return x[metrica.key] ?? 0;
  };
  const fmt = (v) => (metrica?.tasa ? `${v.toFixed(2)}%` : metrica?.moneda ? formatCurrency(v) : formatNumber(v));

  // Geometría: todas las provincias del país; Galápagos (lejos del
  // continente) va en un recuadro para no achicar el resto del mapa.
  const geo = useMemo(() => {
    const feats = [...new Map([...indice.values()].map((f) => [f.properties.name, f])).values()];
    const islas = feats.filter((f) => normalizarUbicacion(f.properties.name).startsWith("galapagos"));
    const cont = feats.filter((f) => !islas.includes(f));
    const proj = geoMercator().fitExtent(
      [
        [PAD, PAD],
        [W - PAD, H - PAD],
      ],
      { type: "FeatureCollection", features: cont }
    );
    const path = geoPath(proj);
    const recuadro = islas.length ? { x: W - PAD - 150, y: H - PAD - 120, w: 150, h: 120 } : null;
    let pathIslas = null;
    if (recuadro) {
      const pi = geoMercator().fitExtent(
        [
          [recuadro.x + 8, recuadro.y + 20],
          [recuadro.x + recuadro.w - 8, recuadro.y + recuadro.h - 8],
        ],
        { type: "FeatureCollection", features: islas }
      );
      pathIslas = geoPath(pi);
    }
    return {
      recuadro,
      formas: feats.map((f) => {
        const p = islas.includes(f) ? pathIslas : path;
        const [cx, cy] = p.centroid(f);
        return { nombre: f.properties.name, d: p(f), cx, cy };
      }),
    };
  }, [indice]);

  const vals = geo.formas.map((f) => valor(porProv.get(f.nombre))).filter((v) => v > 0);
  const max = vals.length ? Math.max(...vals) : 1;
  const min = vals.length ? Math.min(...vals) : 0;
  const color = (v) => {
    if (!(v > 0)) return "#121828";
    const t = metrica?.tasa ? (v - min) / (max - min || 1) : Math.sqrt(v / max);
    return ESCALA[Math.min(ESCALA.length - 1, Math.floor(t * ESCALA.length))];
  };
  const ranking = geo.formas
    .map((f) => ({ ...f, datos: porProv.get(f.nombre), v: valor(porProv.get(f.nombre)) }))
    .filter((f) => f.v > 0)
    .sort((a, b) => b.v - a.v);
  const focoNombre = hover ?? sel ?? ranking[0]?.nombre;
  const foco = geo.formas.find((f) => f.nombre === focoNombre);
  const focoDatos = porProv.get(focoNombre);
  const top = ranking.slice(0, 10);
  const top3 = [...porProv.entries()].sort((a, b) => b[1].imp - a[1].imp).slice(0, 3);
  const pick = (n) => setSel((s) => (s === n ? null : n));

  if (!metrica) return null;
  return (
    <div className="flex flex-col gap-4">
      {top3.length >= 2 && total.imp > 0 && (
        <p className="rep-entra bg-surface border border-brand-purple/30 rounded-md px-5 py-4 text-[14px] text-gray-700">
          <strong className="text-gray-900">Lectura rápida:</strong> {top3.map(([n]) => n).join(", ").replace(/, ([^,]*)$/, " y $1")} concentran el{" "}
          {Math.round((top3.reduce((s, [, d]) => s + d.imp, 0) / total.imp) * 100)}% de las impresiones. Hubo entrega en {porProv.size}{" "}
          {pais === "Peru" ? "departamentos" : "provincias"}.
        </p>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4 items-start">
        <section className="rep-entra bg-surface border border-line rounded-md p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-[17px] font-medium text-gray-900">Mapa de entrega · {NOMBRE_PAIS[pais] ?? pais}</h3>
              <p className="text-[12.5px] text-gray-500 mt-0.5">Pasa el mouse o toca {pais === "Peru" ? "un departamento" : "una provincia"}</p>
            </div>
            {metricas.length > 1 && (
              <div className="inline-flex rounded-md border border-line overflow-hidden" role="group" aria-label="Métrica del mapa">
                {metricas.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={m.key === metrica.key}
                    onClick={() => setMKey(m.key)}
                    className={`h-9 px-3 text-[12.5px] font-medium transition-colors ${
                      m.key === metrica.key ? "bg-brand-purple text-on-accent" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="relative">
            <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto max-h-[620px]" role="img" aria-label={`Mapa de ${NOMBRE_PAIS[pais] ?? pais} coloreado por ${metrica.label}`}>
              {geo.recuadro && (
                <>
                  <rect x={geo.recuadro.x} y={geo.recuadro.y} width={geo.recuadro.w} height={geo.recuadro.h} rx="6" fill="none" stroke="rgba(255,255,255,0.12)" />
                  <text x={geo.recuadro.x + 8} y={geo.recuadro.y + 14} fontSize="9.5" fill="#7782A3" fontFamily="JetBrains Mono, monospace">
                    GALÁPAGOS
                  </text>
                </>
              )}
              {geo.formas.map((f, i) => {
                const activa = f.nombre === focoNombre;
                return (
                  <path
                    key={f.nombre}
                    d={f.d}
                    fill={color(valor(porProv.get(f.nombre)))}
                    stroke={activa ? "#E9EDF6" : "rgba(10,14,23,0.9)"}
                    strokeWidth={activa ? 2 : 0.8}
                    className="rep-aparece"
                    style={{ cursor: "pointer", transition: "fill .45s ease", animationDelay: `${(0.15 + i * 0.03).toFixed(2)}s` }}
                    onMouseEnter={() => setHover(f.nombre)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => pick(f.nombre)}
                  >
                    <title>{f.nombre}</title>
                  </path>
                );
              })}
              {foco && (
                <path d={foco.d} fill="none" stroke="#E9EDF6" strokeWidth="2" style={{ pointerEvents: "none" }} />
              )}
              {foco && Number.isFinite(foco.cx) && (
                <g style={{ pointerEvents: "none" }}>
                  <circle cx={foco.cx} cy={foco.cy} r="4.5" fill="#E9EDF6" />
                  <circle cx={foco.cx} cy={foco.cy} r="4.5" fill="none" stroke="#E9EDF6" strokeWidth="1.5" className="rep-ping" />
                </g>
              )}
            </svg>
            {foco && (
              <div className="pointer-events-none absolute top-2 right-2 w-[210px] rounded-md border border-brand-purple/40 bg-ink-deep/95 px-4 py-3 flex flex-col gap-1.5">
                <p className="font-display text-[17px] font-medium text-gray-900">{foco.nombre}</p>
                {focoDatos ? (
                  <>
                    {focoDatos.imp > 0 && <Fila et="Impresiones" v={formatNumber(focoDatos.imp)} />}
                    {focoDatos.cli > 0 && <Fila et="Clics" v={formatNumber(focoDatos.cli)} />}
                    {focoDatos.cli > 0 && focoDatos.imp > 0 && <Fila et="CTR" v={`${((focoDatos.cli / focoDatos.imp) * 100).toFixed(2)}%`} />}
                    {focoDatos.vis > 0 && <Fila et="Vistas" v={formatNumber(focoDatos.vis)} />}
                    {focoDatos.q100 > 0 && <Fila et="Video completo" v={formatNumber(focoDatos.q100)} />}
                    {total.imp > 0 && <Fila et="% del total" v={`${((focoDatos.imp / total.imp) * 100).toFixed(1)}%`} acento />}
                  </>
                ) : (
                  <p className="text-[12.5px] text-gray-500">Sin entrega en esta campaña</p>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-gray-500">
            <span className="tabular-nums">{fmt(min)}</span>
            <span className="h-2.5 w-40 rounded-full" style={{ background: `linear-gradient(90deg, ${ESCALA.join(", ")})` }} />
            <span className="tabular-nums">{fmt(max)}</span>
            <span className="ml-2 inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-3 rounded-sm border border-white/20 bg-surface" />
              Sin entrega
            </span>
          </div>
        </section>

        <section className="rep-entra bg-surface border border-line rounded-md p-5 flex flex-col gap-1" style={{ animationDelay: "0.12s" }}>
          <h3 className="font-display text-[17px] font-medium text-gray-900 mb-2">Ranking · {metrica.label}</h3>
          {top.map((f, i) => {
            const activa = f.nombre === focoNombre;
            return (
              <button
                key={f.nombre}
                type="button"
                onClick={() => pick(f.nombre)}
                onMouseEnter={() => setHover(f.nombre)}
                onMouseLeave={() => setHover(null)}
                className={`flex items-center gap-3 w-full min-h-[34px] px-2 rounded text-left transition-colors ${activa ? "bg-brand-purple/12" : "hover:bg-brand-purple/5"}`}
              >
                <span className="w-6 font-mono text-[11px] text-gray-400">{String(i + 1).padStart(2, "0")}</span>
                <span className="w-[150px] truncate text-[13.5px] text-gray-900">{f.nombre}</span>
                <span className="flex-1 h-2.5 rounded bg-surface-2 overflow-hidden">
                  <span
                    className="block h-full rounded transition-all duration-500"
                    style={{ width: `${(f.v / top[0].v) * 100}%`, background: activa ? "#95CDFF" : "#1F74BF" }}
                  />
                </span>
                <span className="w-[84px] text-right font-mono text-[12px] text-gray-700 tabular-nums">{fmt(f.v)}</span>
              </button>
            );
          })}
          {metrica.tasa && <p className="text-[11.5px] text-gray-400 mt-2">El {metrica.label} se muestra solo donde hubo entrega suficiente para que sea representativo.</p>}
          {otras.length > 0 && (
            <p className="text-[12px] text-gray-500 mt-3 border-t border-line pt-3">
              Fuera del mapa: {otras.slice(0, 4).map((o) => `${nombreCorto(o.nombre)} (${formatNumber(o.imp)} imp)`).join(", ")}
              {otras.length > 4 ? ` y ${otras.length - 4} más` : ""}. Están en la tabla de abajo.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function Fila({ et, v, acento }) {
  return (
    <p className="flex justify-between gap-3 text-[12.5px] text-gray-500">
      <span>{et}</span>
      <span className={`tabular-nums ${acento ? "text-brand-purple font-semibold" : "text-gray-900"}`}>{v}</span>
    </p>
  );
}
