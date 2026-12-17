import { useMemo } from "react";
import { formatNumber } from "../../utils/format";
import { cascada, fechaCorta, fmtPct, nombreMotivo, pct, suma } from "./util";
import { COLORES_PIEZA } from "./util";

// Resumen por motivo dentro de UNA campaña (2026-12-17, pedido de Jose: la
// data por motivo siempre va desglosada dentro de su campaña, así tenga uno
// solo). Usa las mismas filas filtradas del Resumen, así que el filtro de
// fechas y el de Motivo siguen mandando. Solo muestra las métricas que el
// servicio trae (`metricas`, ver metricasDisponibles en util.js).
export default function MotivosCampana({ filas, metricas, prefiereVistas = false }) {
  const motivos = useMemo(() => {
    const m = new Map();
    for (const r of filas) {
      const k = r.motivo || "Sin motivo";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return [...m.entries()]
      .map(([motivo, rs]) => {
        const fechas = rs.map((r) => r.fecha).filter(Boolean).sort();
        return {
          motivo,
          inicio: fechas[0],
          fin: fechas[fechas.length - 1],
          imp: suma(rs, "impresionesTotales"),
          cli: suma(rs, "clicsTotales"),
          vis: suma(rs, "vistasTotales"),
          alc: suma(rs, "alcance"),
        };
      })
      .sort((a, b) => b.imp - a.imp || a.motivo.localeCompare(b.motivo));
  }, [filas]);

  if (!motivos.length || (motivos.length === 1 && motivos[0].motivo === "Sin motivo")) return null;

  const usaVistas = metricas.vistas && (prefiereVistas || !metricas.clics);
  const cols = [
    { k: "imp", label: "Impresiones", on: true },
    { k: "cli", label: "Clics", on: metricas.clics },
    { k: "vis", label: "Vistas", on: metricas.vistas },
    { k: "alc", label: "Alcance", on: metricas.alcance },
  ].filter((c) => c.on);
  const tasaK = usaVistas ? "vis" : metricas.clics ? "cli" : null;
  const tasaLabel = usaVistas ? "VTR" : "CTR";
  const total = motivos.reduce((t, m) => ({ imp: t.imp + m.imp, cli: t.cli + m.cli, vis: t.vis + m.vis, alc: t.alc + m.alc }), { imp: 0, cli: 0, vis: 0, alc: 0 });
  const maxImp = Math.max(...motivos.map((m) => m.imp), 1);

  return (
    <section className="rep-entra mt-6 bg-surface border border-line rounded-md overflow-hidden" style={cascada(5)}>
      <div className="px-5 pt-5 pb-3">
        <h3 className="font-display text-[19px] font-medium text-gray-900">Resumen por motivo</h3>
        <p className="text-[13.5px] text-gray-500 mt-0.5">
          {motivos.length === 1 ? "Esta campaña tiene un motivo." : `Esta campaña tiene ${motivos.length} motivos. Ordenados por impresiones.`}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="bg-surface-2 text-gray-500 text-left label-mono">
              <th className="px-5 py-3 font-semibold">Motivo</th>
              {cols.map((c) => (
                <th key={c.k} className="px-4 py-3 font-semibold text-right whitespace-nowrap">{c.label}</th>
              ))}
              {tasaK && <th className="px-4 py-3 font-semibold text-right">{tasaLabel}</th>}
              <th className="px-5 py-3 font-semibold text-right whitespace-nowrap">Fechas</th>
            </tr>
          </thead>
          <tbody>
            {motivos.map((m, i) => (
              <tr key={m.motivo} className="border-t border-line hover:bg-brand-purple/5">
                <td className="px-5 py-3 align-top">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COLORES_PIEZA[i % COLORES_PIEZA.length] }} />
                    <div className="min-w-0">
                      <p className="text-gray-900 font-medium">{nombreMotivo(m.motivo)}</p>
                      <p className="font-mono text-[11px] text-gray-400 break-all">{m.motivo}</p>
                      <div className="mt-1.5 h-1.5 rounded bg-surface-2 overflow-hidden max-w-[220px]">
                        <div className="rep-crece-x h-full rounded" style={{ width: `${(m.imp / maxImp) * 100}%`, background: COLORES_PIEZA[i % COLORES_PIEZA.length] }} />
                      </div>
                    </div>
                  </div>
                </td>
                {cols.map((c) => (
                  <td key={c.k} className="px-4 py-3 text-right tabular-nums text-gray-900 whitespace-nowrap align-top">{formatNumber(m[c.k])}</td>
                ))}
                {tasaK && <td className="px-4 py-3 text-right tabular-nums text-gray-900 align-top">{fmtPct(pct(m[tasaK], m.imp))}</td>}
                <td className="px-5 py-3 text-right text-gray-500 whitespace-nowrap align-top">
                  {m.inicio ? `${fechaCorta(m.inicio)} – ${fechaCorta(m.fin)}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
          {motivos.length > 1 && (
            <tfoot>
              <tr className="border-t border-line bg-surface-2 font-bold text-gray-900">
                <td className="px-5 py-3">Total</td>
                {cols.map((c) => (
                  <td key={c.k} className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{formatNumber(total[c.k])}</td>
                ))}
                {tasaK && <td className="px-4 py-3 text-right tabular-nums">{fmtPct(pct(total[tasaK], total.imp))}</td>}
                <td className="px-5 py-3" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
