import { useState } from "react";
import { diasEntre, fechaCorta, fechaLarga, nombreAnunciante, nombreMotivo } from "./util";
import { EstadoChip, estadoCampana } from "./ListaCampanas";

const Chip = ({ children }) => (
  <span className="inline-flex items-center h-7 px-2.5 rounded border border-line bg-surface text-[13.5px] text-gray-700">{children}</span>
);

// Fecha de fin de la campaña (2026-12-15): solo Admin/Super Admin la ven y la
// editan; con ella el hub sabe si la campaña sigue en curso o ya terminó.
function FechaFin({ estadoFin, ultimoDato, onGuardar }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(estadoFin?.fechaFin ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const fecha = estadoFin?.fechaFin;

  const guardar = async (nueva) => {
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(nueva);
      setEditando(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const enlace = "text-brand-purple hover:underline font-medium";
  return (
    <div className="flex flex-col gap-1.5 mt-1">
      <div className="flex flex-wrap items-center gap-2 text-[14px]">
        {editando ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (valor) guardar(valor);
            }}
          >
            <label htmlFor="fecha-fin" className="text-gray-600">
              Fecha de fin
            </label>
            <input
              id="fecha-fin"
              type="date"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              required
              autoFocus
              className="h-8 rounded border border-line bg-surface px-2 text-[14px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-purple"
            />
            <button
              type="submit"
              disabled={guardando || !valor}
              className="h-8 px-3 rounded bg-brand-purple text-on-accent text-[13.5px] font-semibold disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" onClick={() => (setEditando(false), setValor(fecha ?? ""), setError(null))} className="h-8 px-2 text-gray-600 hover:text-gray-900">
              Cancelar
            </button>
            {fecha && (
              <button type="button" disabled={guardando} onClick={() => guardar(null)} className="h-8 px-2 text-gray-500 hover:text-red-600">
                Quitar fecha
              </button>
            )}
          </form>
        ) : fecha ? (
          <span className="inline-flex items-center gap-2 h-7 px-2.5 rounded border border-line bg-surface text-gray-700">
            Fecha de fin: <strong className="font-semibold text-gray-900">{fechaLarga(fecha)}</strong>
            <button type="button" onClick={() => (setValor(fecha), setEditando(true))} className={enlace}>
              Editar
            </button>
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-2 h-7 px-2.5 rounded border ${
              estadoFin?.historica ? "border-line bg-surface text-gray-600" : "border-semaphore-orange/50 bg-semaphore-orange/10 text-semaphore-orange"
            }`}
          >
            {estadoFin?.historica ? "Sin fecha de fin (anterior a diciembre: se toma como terminada)" : "Falta fecha de fin"}
            <button type="button" onClick={() => (setValor(""), setEditando(true))} className={enlace}>
              Agregar
            </button>
          </span>
        )}
        {!editando && <span className="text-[12.5px] text-gray-400">Solo lo ve el equipo</span>}
      </div>
      {estadoFin?.datosDespues && !editando && (
        <p className="text-[13.5px] text-semaphore-orange">
          El Sheet trae datos hasta el {fechaLarga(ultimoDato)}, después de la fecha de fin. Si la campaña se extendió, actualiza la fecha.
        </p>
      )}
      {error && <p className="text-[13.5px] text-red-600">{error}</p>}
    </div>
  );
}

// Encabezado de la campaña elegida: nombre legible, anunciante, fechas,
// piezas, estado y el código crudo del Sheet debajo (para el equipo).
export default function CabeceraCampana({ info, servicio, onVolver, testigosMedios = 0, estadoFin, esStaff = false, onGuardarFechaFin }) {
  const dias = info.inicio && info.fin ? diasEntre(info.inicio, info.fin) : null;
  return (
    <div className="rep-entra mb-4 flex flex-col gap-2">
      {onVolver && (
        <button type="button" onClick={onVolver} className="self-start text-[14px] text-brand-purple hover:underline">
          ‹ Todas las campañas
        </button>
      )}
      <p className="label-mono text-[11.5px] text-gray-500">{servicio} · Reporte de campaña</p>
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
        <EstadoChip estado={estadoCampana(info.fin, estadoFin)} />
      </div>
      {info.motivos?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-1">
          <span className="label-mono text-[11.5px] text-gray-500">{info.motivos.length === 1 ? "Motivo" : `${info.motivos.length} motivos`}</span>
          {info.motivos.map((m) => (
            <span key={m} title={m} className="inline-flex items-center h-7 px-2.5 rounded border border-brand-purple/35 bg-brand-purple/5 text-[13.5px] text-gray-800">
              {nombreMotivo(m)}
            </span>
          ))}
        </div>
      )}
      {esStaff && onGuardarFechaFin && (
        <FechaFin key={info.campana} estadoFin={estadoFin} ultimoDato={estadoFin?.ultimoDato ?? info.fin} onGuardar={onGuardarFechaFin} />
      )}
      <p className="font-mono text-[12px] text-gray-400 break-all">{info.campana}</p>
    </div>
  );
}
