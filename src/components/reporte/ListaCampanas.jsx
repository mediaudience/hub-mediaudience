import { useMemo, useState } from "react";
import { formatNumber } from "../../utils/format";
import { cascada, fechaCorta, fmtPct, hoyLima, nombreAnunciante, nombreCampana, nombreMotivo, pct, suma } from "./util";

// Con la fecha de fin cargada por el equipo (estado del servidor) manda esa;
// solo si no llegó (datos viejos en caché) se cae al criterio anterior.
export function estadoCampana(fin, estadoFin) {
  if (estadoFin) return estadoFin.estado === "terminada" ? "FINALIZADA" : "EN CURSO";
  if (!fin) return null;
  // El Sheet se sincroniza a diario: si el último dato es de ayer o de hoy,
  // la campaña sigue entregando.
  const hoy = hoyLima();
  const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return fin >= ayer ? "EN CURSO" : "FINALIZADA";
}

export function EstadoChip({ estado }) {
  if (!estado) return null;
  const enCurso = estado === "EN CURSO";
  return (
    <span
      className={`inline-flex items-center gap-1.5 h-6 px-2 rounded border font-mono text-[11px] tracking-[0.14em] ${
        enCurso ? "border-semaphore-green/45 text-semaphore-green" : "border-brand-purple/50 text-brand-purple"
      }`}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${enCurso ? "bg-semaphore-green rep-late" : "bg-brand-purple rep-late-azul"}`} />
      {estado}
    </span>
  );
}

// Motivos de una campaña, el más reciente primero.
export function motivosDe(rs) {
  const ult = new Map();
  for (const r of rs) if (r.motivo && String(r.fecha ?? "") >= (ult.get(r.motivo) ?? "")) ult.set(r.motivo, String(r.fecha ?? ""));
  return [...ult.entries()].sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0])).map(([m]) => m);
}

// Datos por campaña a partir de las filas diarias ya filtradas.
export function resumirCampanas(filas) {
  const m = new Map();
  for (const r of filas) {
    if (!r.campana) continue;
    if (!m.has(r.campana)) m.set(r.campana, []);
    m.get(r.campana).push(r);
  }
  return [...m.entries()].map(([campana, rs]) => {
    // Sin las filas en cero que el equipo deja cargadas para días que todavía
    // no pasan (si no, una campaña en curso mostraría "1 dic – 31 dic").
    const conDatos = rs.filter((r) => ["impresionesTotales", "clicsTotales", "vistasTotales", "alcance"].some((k) => Number(r[k]) > 0));
    const fechas = (conDatos.length ? conDatos : rs).map((r) => r.fecha).filter(Boolean).sort();
    return {
      campana,
      anunciante: rs[0].anunciante,
      motivo: rs.find((r) => r.motivo)?.motivo,
      // Nombre desde la columna Campaña del Sheet (2026-12-17, Jose: antes
      // salía el primer motivo). Los motivos van dentro de la campaña.
      nombre: nombreCampana(campana),
      motivos: motivosDe(rs),
      inicio: fechas[0],
      fin: fechas[fechas.length - 1],
      piezas: new Set(rs.map((r) => r.formato).filter(Boolean)).size,
      imp: suma(rs, "impresionesTotales"),
      cli: suma(rs, "clicsTotales"),
      vis: suma(rs, "vistasTotales"),
      // Performance (CPA/leads): conversiones aprobadas en vez de CTR.
      conv: rs.some((r) => "convAprobadas" in r) ? suma(rs, "convAprobadas") : null,
    };
  });
}

const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// Más recientes primero; las tarjetas se separan por estado (2026-12-17,
// pedido de Jose: En curso en verde, Finalizadas en azul).
const masRecientes = (a, b) => String(b.fin).localeCompare(String(a.fin)) || b.imp - a.imp;
const FILTROS = {
  "EN CURSO": { label: "En curso", activo: "bg-semaphore-green text-on-accent", texto: "text-semaphore-green" },
  FINALIZADA: { label: "Finalizadas", activo: "bg-brand-purple text-on-accent", texto: "text-brand-purple" },
};

// Vista de entrada cuando no hay una campaña elegida: tarjetas con lo
// esencial de cada campaña del periodo/filtros; un clic abre su Resumen.
// `estados`: campaña → estado según su fecha de fin (Map). `reportesPorCampana`:
// campaña → "final" | "parcial" (el reporte publicado más importante).
// `esStaff`: Admin/Super Admin ven además el aviso "Sin fecha de fin".
export default function ListaCampanas({ filas, metricas, onElegir, servicio, prefiereVistas = false, reportesPorCampana, estados, esStaff = false }) {
  const todas = useMemo(
    () => resumirCampanas(filas).map((c) => ({ ...c, estado: estadoCampana(c.fin, estados?.get(c.campana)) ?? "FINALIZADA" })).sort(masRecientes),
    [filas, estados]
  );
  const cuenta = (e) => todas.filter((c) => c.estado === e).length;
  const [elegido, setElegido] = useState(null);
  // Por defecto En curso; si no hay ninguna en curso, Finalizadas.
  const filtro = elegido && cuenta(elegido) > 0 ? elegido : cuenta("EN CURSO") > 0 ? "EN CURSO" : "FINALIZADA";
  const campanas = useMemo(() => todas.filter((c) => c.estado === filtro), [todas, filtro]);
  // Dos campañas con el mismo nombre legible (p. ej. la misma creatividad
  // en dos tandas) se distinguen por su fecha de inicio.
  const repetidos = useMemo(() => {
    const n = new Map();
    for (const c of todas) n.set(c.nombre, (n.get(c.nombre) ?? 0) + 1);
    return n;
  }, [todas]);
  const conClics = metricas.clics && !(prefiereVistas && metricas.vistas);
  const conVistas = !conClics && metricas.vistas;
  const totImp = campanas.reduce((s, c) => s + c.imp, 0);
  const totK = campanas.reduce((s, c) => s + (conClics ? c.cli : conVistas ? c.vis : 0), 0);

  // Las tarjetas se agrupan por el mes en que terminó cada campaña (con 60+
  // campañas en el histórico, así se ubican rápido).
  const grupos = useMemo(() => {
    const m = new Map();
    for (const c of campanas) {
      const [y, mm] = String(c.fin ?? "").split("-");
      const t = y ? `${MESES_LARGOS[Number(mm) - 1]} ${y}` : "Sin fecha";
      if (!m.has(t)) m.set(t, []);
      m.get(t).push(c);
    }
    return [...m.entries()].map(([titulo, items]) => ({ titulo, items }));
  }, [campanas]);

  if (!todas.length) return null;
  return (
    <div className="flex flex-col gap-4">
      <div className="rep-entra flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-mono text-[11.5px] text-gray-500">{servicio}</p>
          <h2 className="font-display text-[26px] font-medium text-gray-900 leading-tight mt-1">
            {campanas.length} {campanas.length === 1 ? "campaña" : "campañas"} <span className={FILTROS[filtro].texto}>{filtro === "EN CURSO" ? "en curso" : campanas.length === 1 ? "finalizada" : "finalizadas"}</span>
          </h2>
          <p className="text-[14px] text-gray-500 mt-1">
            {formatNumber(totImp)} impresiones
            {conClics || conVistas ? ` · ${formatNumber(totK)} ${conClics ? "clics" : "vistas"}` : ""}. Elige una para ver su reporte.
          </p>
        </div>
        <div className="inline-flex rounded-md border border-line overflow-hidden" role="group" aria-label="Estado de las campañas">
          {Object.entries(FILTROS).map(([key, f]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filtro === key}
              disabled={cuenta(key) === 0}
              onClick={() => setElegido(key)}
              className={`h-9 px-3.5 text-[13.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                filtro === key ? f.activo : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {f.label} ({cuenta(key)})
            </button>
          ))}
        </div>
      </div>
      {grupos.map(({ titulo, items }) => (
      <div key={titulo || "todas"} className="flex flex-col gap-3">
      {titulo && <h3 className="rep-entra label-mono text-[12px] text-gray-500 mt-2">{titulo} · {items.length} {items.length === 1 ? "campaña" : "campañas"}</h3>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((c, i) => {
          const k = conClics ? c.cli : conVistas ? c.vis : null;
          return (
            <button
              key={c.campana}
              type="button"
              onClick={() => onElegir(c.campana)}
              className="rep-entra group text-left bg-surface border border-line rounded-md p-5 flex flex-col gap-3 transition-all duration-200 hover:-translate-y-1 hover:border-brand-purple/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-purple"
              style={cascada(Math.min(i, 14), 0.1)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-[18px] font-medium text-gray-900 leading-snug group-hover:text-brand-purple transition-colors">{c.nombre}
                    {repetidos.get(c.nombre) > 1 && c.inicio ? <span className="text-gray-500"> · desde {fechaCorta(c.inicio)}</span> : null}
                  </p>
                  <p className="text-[13.5px] text-gray-500 mt-1">
                    {nombreAnunciante(c.anunciante)} · {fechaCorta(c.inicio)} – {fechaCorta(c.fin)}
                    {c.piezas > 0 ? ` · ${c.piezas} ${c.piezas === 1 ? "pieza" : "piezas"}` : ""}
                  </p>
                  {c.motivos.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {c.motivos.slice(0, 3).map((mo) => (
                        <span key={mo} title={mo} className="max-w-full truncate text-[12px] leading-5 px-2 rounded border border-line text-gray-600">
                          {nombreMotivo(mo)}
                        </span>
                      ))}
                      {c.motivos.length > 3 && (
                        <span className="text-[12px] leading-5 px-2 rounded border border-line text-gray-500" title={c.motivos.slice(3).join("\n")}>
                          +{c.motivos.length - 3} {c.motivos.length - 3 === 1 ? "motivo" : "motivos"}
                        </span>
                      )}
                    </div>
                  )}
                  <p className="font-mono text-[11px] text-gray-400 mt-2 break-all">{c.campana}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <EstadoChip estado={c.estado} />
                  {reportesPorCampana?.get(c.campana) && (
                    <span className="label-mono text-[10.5px] px-2 py-0.5 rounded border border-brand-purple/40 text-brand-purple whitespace-nowrap">
                      {reportesPorCampana.get(c.campana) === "final" ? "Reporte final" : "Reporte parcial"}
                    </span>
                  )}
                  {esStaff && estados?.get(c.campana)?.estado === "sin_fecha" && (
                    <span
                      className="label-mono text-[10.5px] px-2 py-0.5 rounded border border-semaphore-orange/50 text-semaphore-orange whitespace-nowrap"
                      title="Solo lo ve el equipo. Abre la campaña y carga su fecha de fin."
                    >
                      Sin fecha de fin
                    </span>
                  )}
                  {esStaff && estados?.get(c.campana)?.datosDespues && (
                    <span
                      className="label-mono text-[10.5px] px-2 py-0.5 rounded border border-semaphore-orange/50 text-semaphore-orange whitespace-nowrap"
                      title="El Sheet trae datos después de la fecha de fin. ¿Se extendió?"
                    >
                      Revisar fecha de fin
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 border-t border-line pt-3">
                <div>
                  <p className="label-mono text-[10.5px] text-gray-400">Impresiones</p>
                  <p className="font-display text-[19px] font-medium text-gray-900 tabular-nums mt-0.5">{formatNumber(c.imp)}</p>
                </div>
                {k != null && (
                  <div>
                    <p className="label-mono text-[10.5px] text-gray-400">{conClics ? "Clics" : "Vistas"}</p>
                    <p className="font-display text-[19px] font-medium text-gray-900 tabular-nums mt-0.5">{formatNumber(k)}</p>
                  </div>
                )}
                {c.conv != null ? (
                  <div>
                    <p className="label-mono text-[10.5px] text-gray-400">Conversiones</p>
                    <p className="font-display text-[19px] font-medium text-gray-900 tabular-nums mt-0.5">{formatNumber(c.conv)}</p>
                  </div>
                ) : k != null && (
                  <div>
                    <p className="label-mono text-[10.5px] text-gray-400">{conClics ? "CTR" : "VTR"}</p>
                    <p className="font-display text-[19px] font-medium text-gray-900 tabular-nums mt-0.5">{fmtPct(pct(k, c.imp))}</p>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
      </div>
      ))}
    </div>
  );
}
