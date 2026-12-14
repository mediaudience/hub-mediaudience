import { diasEntre, fechaCorta, nombreAnunciante } from "./util";
import { EstadoChip, estadoCampana } from "./ListaCampanas";

const Chip = ({ children }) => (
  <span className="inline-flex items-center h-7 px-2.5 rounded border border-line bg-surface text-[12.5px] text-gray-700">{children}</span>
);

// Encabezado de la campaña elegida: nombre legible, anunciante, fechas,
// piezas, estado y el código crudo del Sheet debajo (para el equipo).
export default function CabeceraCampana({ info, servicio, onVolver, testigosMedios = 0 }) {
  const dias = info.inicio && info.fin ? diasEntre(info.inicio, info.fin) : null;
  return (
    <div className="rep-entra mb-4 flex flex-col gap-2">
      {onVolver && (
        <button type="button" onClick={onVolver} className="self-start text-[13px] text-brand-purple hover:underline">
          ‹ Todas las campañas
        </button>
      )}
      <p className="label-mono text-[10.5px] text-gray-500">{servicio} · Reporte de campaña</p>
      <h2 className="font-display text-[30px] md:text-[36px] font-medium text-gray-900 leading-[1.1] tracking-tight">{info.nombre}</h2>
      <div className="flex flex-wrap items-center gap-2 mt-1">
        {info.anunciante && <Chip>{nombreAnunciante(info.anunciante)}</Chip>}
        {info.inicio && (
          <Chip>
            {fechaCorta(info.inicio)} – {fechaCorta(info.fin)} {info.fin?.slice(0, 4)}
            {dias ? ` · ${dias} ${dias === 1 ? "día" : "días"}` : ""}
          </Chip>
        )}
        {info.piezas > 0 && (
          <Chip>
            {info.piezas} {info.piezas === 1 ? "pieza" : "piezas"}
            {testigosMedios > 0 ? ` · ${testigosMedios} ${testigosMedios === 1 ? "medio" : "medios"} con testigo` : ""}
          </Chip>
        )}
        <EstadoChip estado={estadoCampana(info.fin)} />
      </div>
      <p className="font-mono text-[11px] text-gray-400 break-all">{info.campana}</p>
    </div>
  );
}
