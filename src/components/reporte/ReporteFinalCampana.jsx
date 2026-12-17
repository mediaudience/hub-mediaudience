import { useCallback, useState } from "react";
import VisorLaminas, { numLamina } from "./VisorLaminas";
import { fechaLarga } from "./util";

const base = (r) => `/api/canal/reportes-finales/${r.id}`;
const ver = (r) => encodeURIComponent(r.publicadoAt || "");

function fechaLima(s) {
  if (!s) return "";
  return new Date(`${s.replace(" ", "T")}Z`).toLocaleDateString("es", {
    timeZone: "America/Lima",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const esFinal = (r) => r.tipo !== "parcial";
const titulo = (r) => (esFinal(r) ? "Reporte final de campaña" : `Reporte parcial · datos al ${fechaLarga(r.corte) || fechaLima(r.publicadoAt)}`);

// Orden (Jose, 2026-12-15): primero los parciales mientras la campaña está en
// curso; al publicarse el final, el final pasa a ser el principal y los
// parciales quedan en "Reportes anteriores".
function ordenar(reportes) {
  return [...reportes].sort(
    (a, b) => Number(esFinal(b)) - Number(esFinal(a)) || String(b.corte || b.publicadoAt).localeCompare(String(a.corte || a.publicadoAt))
  );
}

const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-[14px] text-gray-800 hover:border-brand-purple";

// Reportes publicados de la campaña (Admin > Reportes de Campaña): tarjeta con
// el principal (portada, Ver reporte, PDF y PowerPoint) y los anteriores.
export default function ReporteFinalCampana({ reportes, nombre }) {
  const [abierto, setAbierto] = useState(null);
  const lista = ordenar(reportes);
  const principal = lista[0];
  const anteriores = lista.slice(1);
  const urlLamina = useCallback((r) => (i) => `${base(r)}/${numLamina(i)}?v=${ver(r)}`, []);
  const descargar = (r, archivo) => `${base(r)}/${archivo}?descargar=1&v=${ver(r)}`;
  if (!principal) return null;

  return (
    <section className="rep-entra mb-5 rounded-md border border-line bg-surface overflow-hidden">
      <div className="flex flex-col sm:flex-row">
        <button
          type="button"
          onClick={() => setAbierto(principal)}
          className="sm:w-[260px] shrink-0 bg-black/80 focus:outline-none focus:ring-2 focus:ring-brand-purple"
          title="Ver reporte"
        >
          <img src={urlLamina(principal)(1)} alt="Portada del reporte" className="w-full aspect-video object-cover" loading="lazy" />
        </button>
        <div className="flex-1 p-4 flex flex-col gap-2 justify-center">
          <p className="label-mono text-[11.5px] text-brand-purple">{titulo(principal)}</p>
          <p className="font-display text-[19px] font-medium text-gray-900 leading-tight">
            {esFinal(principal) ? "Resultados y análisis de" : "Avance y análisis de"} {nombre}
          </p>
          <p className="text-[13.5px] text-gray-500">
            {principal.laminas} láminas · publicado el {fechaLima(principal.publicadoAt)}
          </p>
          <div className="flex flex-wrap gap-2 mt-1">
            <button
              type="button"
              onClick={() => setAbierto(principal)}
              className="inline-flex items-center justify-center rounded-lg bg-brand-magenta px-3.5 py-2 text-[14px] font-semibold text-on-accent hover:bg-accent-hover"
            >
              Ver reporte
            </button>
            <a href={descargar(principal, "reporte.pdf")} className={btn}>
              Descargar PDF
            </a>
            <a href={descargar(principal, "reporte.pptx")} className={btn}>
              Descargar PowerPoint
            </a>
          </div>
        </div>
      </div>

      {anteriores.length > 0 && (
        <details className="border-t border-line group">
          <summary className="cursor-pointer select-none px-4 py-2.5 text-[14px] text-gray-600 hover:text-gray-900">
            Reportes anteriores ({anteriores.length})
          </summary>
          <ul className="px-4 pb-3 flex flex-col divide-y divide-line">
            {anteriores.map((r) => (
              <li key={r.id} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14px]">
                <span className="flex-1 min-w-[220px] text-gray-800">
                  {titulo(r)}
                  <span className="text-gray-400"> · {r.laminas} láminas</span>
                </span>
                <button type="button" onClick={() => setAbierto(r)} className="text-brand-purple hover:underline">
                  Ver
                </button>
                <a href={descargar(r, "reporte.pdf")} className="text-brand-purple hover:underline">
                  PDF
                </a>
                <a href={descargar(r, "reporte.pptx")} className="text-brand-purple hover:underline">
                  PowerPoint
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {abierto && (
        <VisorLaminas
          total={abierto.laminas}
          urlLamina={urlLamina(abierto)}
          titulo={`${esFinal(abierto) ? "Reporte final" : "Reporte parcial"} · ${nombre}`}
          onCerrar={() => setAbierto(null)}
          acciones={
            <a href={descargar(abierto, "reporte.pdf")} className="rounded-md px-3 py-1.5 text-sm bg-white/10 text-white hover:bg-white/20">
              PDF
            </a>
          }
        />
      )}
    </section>
  );
}
