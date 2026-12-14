import { useState } from "react";
import { formatNumber } from "../../utils/format";
import { COLORES_PIEZA, diaSemana, fechaCorta } from "./util";

const W = 760;
const H = 300;
const L = 46;
const R = 12;
const T = 26;
const B = 42;

function escala(max) {
  const paso = Math.pow(10, Math.floor(Math.log10(max || 1)));
  const opciones = [1, 2, 2.5, 5, 10].map((m) => m * paso);
  const p = opciones.find((o) => max / o <= 5) ?? paso * 10;
  return { tope: Math.ceil(max / p) * p || 1, paso: p };
}

// Barras apiladas por día y por pieza/formato (clics o la métrica elegida).
// Crecen en cascada al montar; al pasar el mouse se ve el detalle del día.
export default function BarrasDiarias({ dias, formatos, metrica = "cli", etiquetaMetrica = "Clics" }) {
  const [foco, setFoco] = useState(null);
  if (!dias.length) return null;
  const nombres = formatos.map((f) => f.nombre);
  const color = (n) => COLORES_PIEZA[nombres.indexOf(n) % COLORES_PIEZA.length];
  const totales = dias.map((d) => d[metrica]);
  const max = Math.max(...totales);
  const { tope, paso } = escala(max);
  const iw = W - L - R;
  const ih = H - T - B;
  const bw = iw / dias.length;
  const ancho = Math.max(3, Math.min(34, bw * 0.62));
  const y = (v) => T + ih - (v / tope) * ih;
  const pico = totales.indexOf(max);
  const cadaN = Math.ceil(dias.length / 11);
  const ticks = [];
  for (let v = 0; v <= tope + 1e-9; v += paso) ticks.push(v);
  const d = foco != null ? dias[foco] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`${etiquetaMetrica} por día`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.06)" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="10.5" fill="#7782A3" fontFamily="JetBrains Mono, monospace">
              {v >= 1000 ? `${formatNumber(v / 1000)}K` : formatNumber(v)}
            </text>
          </g>
        ))}
        {dias.map((dia, i) => {
          const x = L + i * bw + (bw - ancho) / 2;
          let acum = 0;
          const piezas = nombres.filter((n) => (dia.porFormato[n]?.[metrica] ?? 0) > 0);
          return (
            <g
              key={dia.fecha}
              onMouseEnter={() => setFoco(i)}
              onMouseLeave={() => setFoco(null)}
              style={{ cursor: "default" }}
            >
              <rect x={L + i * bw} y={T} width={bw} height={ih} fill={foco === i ? "rgba(88,176,255,0.06)" : "transparent"} />
              {piezas.map((n) => {
                const v = dia.porFormato[n][metrica];
                const y1 = y(acum + v);
                const h = y(acum) - y1;
                acum += v;
                return (
                  <rect
                    key={n}
                    x={x}
                    y={y1}
                    width={ancho}
                    height={Math.max(0, h - 1)}
                    rx="2"
                    fill={color(n)}
                    className="rep-crece"
                    style={{ animationDelay: `${(0.3 + i * (0.9 / dias.length)).toFixed(2)}s` }}
                  />
                );
              })}
              {i === pico && (
                <text x={x + ancho / 2} y={y(max) - 7} textAnchor="middle" fontSize="11" fontWeight="600" fill="#E9EDF6">
                  {formatNumber(max)}
                </text>
              )}
              {i % cadaN === 0 && (
                <>
                  <text x={L + i * bw + bw / 2} y={H - B + 16} textAnchor="middle" fontSize="10" fill="#8A93A9" fontFamily="JetBrains Mono, monospace">
                    {fechaCorta(dia.fecha)}
                  </text>
                  <text x={L + i * bw + bw / 2} y={H - B + 29} textAnchor="middle" fontSize="9.5" fill="#7782A3">
                    {diaSemana(dia.fecha)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      {d && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[180px] rounded-md border border-brand-purple/40 bg-ink-deep/95 px-3 py-2 text-xs shadow-lg"
          style={foco < dias.length / 2 ? { left: `${((L + (foco + 1) * bw) / W) * 100}%` } : { right: `${((W - (L + foco * bw)) / W) * 100}%` }}
        >
          <p className="font-semibold text-gray-900 mb-1">
            {diaSemana(d.fecha)} {fechaCorta(d.fecha)} · {formatNumber(d[metrica])} {etiquetaMetrica.toLowerCase()}
          </p>
          {nombres
            .filter((n) => d.porFormato[n])
            .map((n) => (
              <p key={n} className="flex items-center justify-between gap-4 text-gray-500">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-sm" style={{ background: color(n) }} />
                  {n}
                </span>
                <span className="tabular-nums text-gray-800">{formatNumber(d.porFormato[n][metrica])}</span>
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
