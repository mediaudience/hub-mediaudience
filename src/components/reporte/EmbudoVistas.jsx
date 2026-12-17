import { formatNumber } from "../../utils/format";
import { suma } from "./util";

const PASOS = [
  { key: "quartil25", label: "Empezaron a ver (25%)" },
  { key: "quartil50", label: "Llegaron a la mitad (50%)" },
  { key: "quartil75", label: "Llegaron al 75%" },
  { key: "quartil100", label: "Vieron el video completo" },
];

// Embudo de cuartiles: reemplaza la lectura de 4 columnas sueltas por "hasta
// dónde llegó la gente". Solo aparece si el servicio trae cuartiles.
export default function EmbudoVistas({ filas }) {
  const pasos = PASOS.map((p) => ({ ...p, v: suma(filas, p.key) })).filter((p) => p.v > 0);
  if (pasos.length < 2) return null;
  const max = pasos[0].v;
  return (
    <section className="rep-entra bg-surface border border-line rounded-md p-5 mb-6">
      <h3 className="font-display text-[18px] font-medium text-gray-900">Hasta dónde vieron el video</h3>
      <p className="text-[13.5px] text-gray-500 mt-0.5 mb-4">Cuánta gente llegó a cada punto del anuncio</p>
      <div className="flex flex-col gap-3">
        {pasos.map((p, i) => {
          const ultimo = i === pasos.length - 1 && p.key === "quartil100";
          const caida = i > 0 ? Math.round((1 - p.v / pasos[i - 1].v) * 100) : null;
          return (
            <div key={p.key} className="grid grid-cols-[minmax(120px,190px)_minmax(0,1fr)_120px] items-center gap-4">
              <span className="text-[14.5px] text-gray-800">{p.label}</span>
              <div className="h-7 rounded bg-surface-2 overflow-hidden">
                <div
                  className="rep-crece-x h-full rounded flex items-center justify-end pr-2.5"
                  style={{ width: `${Math.max(8, (p.v / max) * 100)}%`, background: ultimo ? "#68D7A1" : "#58B0FF", animationDelay: `${0.3 + i * 0.15}s` }}
                >
                  <span className="font-display text-[14px] font-semibold text-on-accent tabular-nums">{formatNumber(p.v)}</span>
                </div>
              </div>
              <span className="font-mono text-[12px] text-gray-400 text-right">{caida != null ? `-${caida}% vs paso anterior` : ""}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
