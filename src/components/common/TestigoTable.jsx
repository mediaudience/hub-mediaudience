import { useCallback, useEffect, useState } from "react";
import Card from "./Card";

// El Sheet a veces trae en la columna Testigo solo un nombre de archivo
// (ej. "Testigo Cyber WOW Abril") en vez de un link real de Drive -- eso
// no debe renderizarse como <a href>, porque el navegador lo interpreta
// como ruta relativa y termina navegando dentro del propio hub.
function esLinkValido(link) {
  return typeof link === "string" && /^https?:\/\//i.test(link.trim());
}

function EstadoBadge({ estado }) {
  const esVerificado = estado === "Verificado";
  return (
    <span
      className={`px-2 py-0.5 rounded-md text-xs font-medium ${
        esVerificado ? "bg-green-100 text-green-700" : "bg-semaphore-orange/10 text-semaphore-orange"
      }`}
    >
      {estado}
    </span>
  );
}

// Testigos que Raiza publica desde Admin > Preview Testigos (2026-12-14):
// llegan en `r.hub` ([{id, medio, tamano, url, vistas, v}], ver server/dataAccess.js).
const urlHub = (h, vista, descargar = false) =>
  `/api/canal/testigos-hub/${h.id}/${vista}?v=${encodeURIComponent(h.v || "")}${descargar ? "&descargar=1" : ""}`;

const NOMBRES_VISTA = { lamina: "Lámina 16:9", desktop: "Desktop", mobile: "Mobile" };
const vistasVisor = (h) => ["lamina", "desktop", "mobile"].filter((v) => h.vistas.includes(v));

function Miniatura({ h, onAbrir }) {
  const vista = h.vistas.includes("miniatura") ? "miniatura" : vistasVisor(h)[0];
  return (
    <button
      type="button"
      onClick={onAbrir}
      title={`Ver testigo en ${h.medio}`}
      className="group shrink-0 w-[92px] text-left"
    >
      <span className="block h-[52px] w-[92px] overflow-hidden rounded border border-line bg-ink-deep group-hover:border-brand-magenta">
        {vista && <img src={urlHub(h, vista)} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </span>
      <span className="mt-0.5 block truncate text-[12px] text-gray-500 group-hover:text-brand-magenta">{h.medio}</span>
      {h.tamano && <span className="block font-mono text-[11px] text-gray-400">{h.tamano}</span>}
    </button>
  );
}

function Visor({ fila, inicio, onCerrar }) {
  const [i, setI] = useState(inicio);
  const h = fila.hub[i];
  const vistas = vistasVisor(h);
  const [vista, setVista] = useState(vistas[0]);
  const vistaActual = vistas.includes(vista) ? vista : vistas[0];
  const total = fila.hub.length;
  const mover = useCallback((d) => setI((x) => (x + d + total) % total), [total]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowRight" && total > 1) mover(1);
      if (e.key === "ArrowLeft" && total > 1) mover(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar, mover, total]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Testigo de ${fila.campana} en ${h.medio}`}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-6xl max-h-full flex flex-col rounded-md border border-line bg-surface overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">{fila.campana}</p>
            <p className="label-mono text-[11px] text-gray-500 truncate">
              {[h.medio, h.tamano].filter(Boolean).join(" · ")}
              {total > 1 && ` · ${i + 1} de ${total}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {vistas.length > 1 && (
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden" role="tablist">
                {vistas.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={vistaActual === v}
                    onClick={() => setVista(v)}
                    className={`px-3 py-1.5 text-xs ${
                      vistaActual === v ? "bg-gray-100 text-gray-900 shadow-[inset_0_-2px_0_var(--color-brand-magenta)]" : "text-gray-500 hover:text-gray-900"
                    }`}
                  >
                    {NOMBRES_VISTA[v]}
                  </button>
                ))}
              </div>
            )}
            <a
              href={urlHub(h, vistaActual, true)}
              className="inline-flex items-center rounded-lg bg-brand-magenta px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
            >
              Descargar PNG
            </a>
            <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-gray-500 hover:text-gray-900 text-xl leading-none px-2">
              ×
            </button>
          </div>
        </div>
        <div className="relative flex-1 min-h-0 flex items-center justify-center bg-ink-deep p-3">
          <img
            key={`${h.id}-${vistaActual}`}
            src={urlHub(h, vistaActual)}
            alt={`Testigo ${NOMBRES_VISTA[vistaActual]} en ${h.medio}`}
            className="max-w-full max-h-[72vh] object-contain"
          />
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => mover(-1)}
                aria-label="Testigo anterior"
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-white hover:bg-black/70"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => mover(1)}
                aria-label="Testigo siguiente"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-white hover:bg-black/70"
              >
                ›
              </button>
            </>
          )}
        </div>
        <div className="px-4 py-2 border-t border-line text-xs text-gray-500 truncate">
          {h.url ? (
            <a href={h.url} target="_blank" rel="noopener noreferrer" className="hover:text-brand-magenta">
              {h.url}
            </a>
          ) : (
            "Formato para aplicaciones: el usuario elige ver el video y recibe una recompensa."
          )}
        </div>
      </div>
    </div>
  );
}

// `columns` son las columnas informativas propias de cada servicio (Campaña,
// Anunciante, Motivo, Formato, Mes -- definidas en canalMetricas.js); Estado
// y Testigo se calculan siempre igual a partir de `link` / `hub` y se agregan
// fijas al final.
export default function TestigoTable({ rows, columns }) {
  const [visor, setVisor] = useState(null);

  return (
    <Card hover={false} className="overflow-x-auto">
      <table className="w-full text-sm min-w-[700px]">
        <thead>
          <tr className="bg-surface-2 text-gray-500 text-left label-mono">
            {columns.map((col) => (
              <th key={col.key} className="px-4 py-3 font-semibold">
                {col.label}
              </th>
            ))}
            <th className="px-4 py-3 font-semibold">Estado</th>
            <th className="px-4 py-3 font-semibold">Testigo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const hub = r.hub ?? [];
            const estado = r.link || hub.length ? "Verificado" : "Pendiente";
            return (
              <tr
                key={i}
                className={`transition-colors hover:bg-brand-purple/5 ${i % 2 === 0 ? "bg-white" : "bg-slate-50"}`}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-2.5 text-gray-800 whitespace-nowrap">
                    {r[col.key]}
                  </td>
                ))}
                <td className="px-4 py-2.5">
                  <EstadoBadge estado={estado} />
                </td>
                <td className="px-4 py-2.5">
                  {hub.length > 0 && (
                    <div className="flex gap-2 max-w-[420px] overflow-x-auto pb-1">
                      {hub.map((h, k) => (
                        <Miniatura key={h.id} h={h} onAbrir={() => setVisor({ fila: r, inicio: k })} />
                      ))}
                    </div>
                  )}
                  {r.link ? (
                    esLinkValido(r.link) ? (
                      <a
                        href={r.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`text-blue-600 hover:underline truncate block max-w-[220px] ${hub.length ? "mt-1 text-xs" : ""}`}
                      >
                        {hub.length ? "Ver carpeta en Drive" : r.link}
                      </a>
                    ) : (
                      <span
                        className="text-gray-500 italic truncate block max-w-[220px]"
                        title={`"${r.link}" no es un link de Drive válido`}
                      >
                        {r.link}
                      </span>
                    )
                  ) : (
                    hub.length === 0 && <span className="text-gray-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {visor && <Visor key={`${visor.fila.campana}-${visor.inicio}`} fila={visor.fila} inicio={visor.inicio} onCerrar={() => setVisor(null)} />}
    </Card>
  );
}
