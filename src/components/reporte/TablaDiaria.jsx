import { Fragment, useMemo, useState } from "react";
import { formatNumber, formatCurrency, formatDecimal, formatUSD } from "../../utils/format";
import { calcularAgregado } from "../../utils/agregaciones";
import { diaSemana, fechaCorta, nombreMotivo } from "./util";

const FORMATTERS = {
  numero: formatNumber,
  moneda: formatCurrency,
  usd: formatUSD,
  decimal: formatDecimal,
  porcentaje: (v) => `${(v ?? 0).toFixed(2)}%`,
};
const fmt = (col, v) => (FORMATTERS[col.type] ? FORMATTERS[col.type](v) : v);

// Detalle diario de UNA campaña agrupado por día: una fila de subtotal por
// día y debajo cada pieza/formato, sin repetir campaña y anunciante en cada
// fila. Las columnas siguen saliendo de canalMetricas.js.
export default function TablaDiaria({ filas, columns }) {
  const [dir, setDir] = useState("desc");
  const metricas = columns.filter((c) => c.align === "right");
  const grupos = useMemo(() => {
    const m = new Map();
    for (const r of filas) {
      if (!m.has(r.fecha)) m.set(r.fecha, []);
      m.get(r.fecha).push(r);
    }
    return [...m.entries()].sort(([a], [b]) => (dir === "asc" ? String(a).localeCompare(String(b)) : String(b).localeCompare(String(a))));
  }, [filas, dir]);
  // Dentro de cada día: si el Sheet trae Motivo, desglose por motivo SIEMPRE
  // (aunque haya uno solo; pedido de Jose 2026-12-17). Si no, por
  // pieza/formato, y solo cuando hay más de una pieza distinta.
  const conMotivo = filas.some((r) => r.motivo);
  const porPieza = (rs) => {
    const m = new Map();
    for (const r of rs) {
      const f = conMotivo ? r.motivo || "Sin motivo" : r.formato || "—";
      if (!m.has(f)) m.set(f, []);
      m.get(f).push(r);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  };
  const variasPiezas = conMotivo || grupos.some(([, rs]) => porPieza(rs).length > 1);

  return (
    <div className="rep-entra bg-surface border border-line rounded-md overflow-x-auto">
      <table className="w-full text-sm min-w-[720px]">
        <thead>
          <tr className="bg-surface-2 text-gray-500 text-left label-mono">
            <th className="px-4 py-3 font-semibold">
              <button type="button" onClick={() => setDir((d) => (d === "asc" ? "desc" : "asc"))} className="flex items-center gap-1 uppercase tracking-[inherit]">
                {conMotivo ? "Día / motivo" : variasPiezas ? "Día / pieza" : "Día"}
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" className={dir === "asc" ? "" : "rotate-180"}>
                  <path d="M12 19V5m0 0l-6 6m6-6l6 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </th>
            {metricas.map((c) => (
              <th key={c.key} className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                {c.label.replace(/\s*totales\s*$/i, "")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grupos.map(([fecha, rs]) => (
            <Fragment key={fecha}>
              <tr className={`border-t border-line ${variasPiezas ? "bg-surface-2/60" : ""} hover:bg-brand-purple/5`}>
                <td className="px-4 py-2.5 text-gray-900 font-semibold whitespace-nowrap">
                  <span className="text-gray-500 font-normal mr-1.5">{diaSemana(fecha)}</span>
                  {fechaCorta(fecha)}
                </td>
                {metricas.map((c) => (
                  <td key={c.key} className="px-4 py-2.5 text-right tabular-nums text-gray-900 font-semibold whitespace-nowrap">
                    {fmt(c, calcularAgregado(c, rs))}
                  </td>
                ))}
              </tr>
              {variasPiezas &&
                porPieza(rs).map(([pieza, prs]) => (
                  <tr key={pieza} className="hover:bg-brand-purple/5">
                    <td className="pl-9 pr-4 py-2 text-gray-600" title={pieza}>{conMotivo ? nombreMotivo(pieza) : pieza}</td>
                    {metricas.map((c) => (
                      <td key={c.key} className="px-4 py-2 text-right tabular-nums text-gray-600 whitespace-nowrap">
                        {fmt(c, calcularAgregado(c, prs))}
                      </td>
                    ))}
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line bg-surface-2 font-bold text-gray-900">
            <td className="px-4 py-3">Total</td>
            {metricas.map((c) => (
              <td key={c.key} className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                {fmt(c, calcularAgregado(c, filas))}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
