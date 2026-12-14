import { useCallback, useState } from "react";
import VisorLaminas, { numLamina } from "./VisorLaminas";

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

// Reporte final publicado de la campaña (Admin > Reportes Finales): tarjeta
// con portada, Ver reporte (visor) y descargas en PDF y PowerPoint.
export default function ReporteFinalCampana({ reporte, nombre }) {
  const [abierto, setAbierto] = useState(false);
  const urlLamina = useCallback((i) => `${base(reporte)}/${numLamina(i)}?v=${ver(reporte)}`, [reporte]);
  const descargar = (archivo) => `${base(reporte)}/${archivo}?descargar=1&v=${ver(reporte)}`;
  const btn =
    "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-gray-800 hover:border-brand-purple";

  return (
    <section className="rep-entra mb-5 rounded-md border border-line bg-surface overflow-hidden flex flex-col sm:flex-row">
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="sm:w-[260px] shrink-0 bg-black/80 focus:outline-none focus:ring-2 focus:ring-brand-purple"
        title="Ver reporte final"
      >
        <img src={urlLamina(1)} alt="Portada del reporte final" className="w-full aspect-video object-cover" loading="lazy" />
      </button>
      <div className="flex-1 p-4 flex flex-col gap-2 justify-center">
        <p className="label-mono text-[10.5px] text-brand-purple">Reporte final de campaña</p>
        <p className="font-display text-[18px] font-medium text-gray-900 leading-tight">Resultados y análisis de {nombre}</p>
        <p className="text-[12.5px] text-gray-500">
          {reporte.laminas} láminas · publicado el {fechaLima(reporte.publicadoAt)}
        </p>
        <div className="flex flex-wrap gap-2 mt-1">
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="inline-flex items-center justify-center rounded-lg bg-brand-magenta px-3.5 py-2 text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
          >
            Ver reporte
          </button>
          <a href={descargar("reporte.pdf")} className={btn}>
            Descargar PDF
          </a>
          <a href={descargar("reporte.pptx")} className={btn}>
            Descargar PowerPoint
          </a>
        </div>
      </div>
      {abierto && (
        <VisorLaminas
          total={reporte.laminas}
          urlLamina={urlLamina}
          titulo={`Reporte final · ${nombre}`}
          onCerrar={() => setAbierto(false)}
          acciones={
            <a href={descargar("reporte.pdf")} className="rounded-md px-3 py-1.5 text-sm bg-white/10 text-white hover:bg-white/20">
              PDF
            </a>
          }
        />
      )}
    </section>
  );
}
