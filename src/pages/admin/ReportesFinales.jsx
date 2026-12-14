import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Card from "../../components/common/Card";
import Spinner from "../../components/common/Spinner";
import EmptyState from "../../components/common/EmptyState";
import VisorLaminas, { numLamina } from "../../components/reporte/VisorLaminas";
import { nombreCampana, nombreAnunciante, fechaCorta } from "../../components/reporte/util";
import { formatNumber } from "../../utils/format";
import { useAuth } from "../../context/AuthContext";

// Admin > Reportes Finales (2026-12-14): cuando termina una campaña, el
// equipo llena la Entrega final, el hub arma el reporte de cierre (diseño
// Signal + análisis escrito por IA) como borrador, alguien con permiso lo
// revisa y lo publica en la campaña del cliente. Backend en
// server/reportesFinalesRoutes.js.

const API = "/api/reportes-finales";

async function apiFetch(url, options) {
  const res = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...options });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Ocurrió un error");
  return data;
}

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-magenta";
const btnClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-gray-800 hover:border-brand-magenta disabled:opacity-50 disabled:cursor-not-allowed";
const btnPrimario =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-magenta px-3.5 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed";

function fechaHora(s) {
  if (!s) return "";
  return new Date(`${s.replace(" ", "T")}Z`).toLocaleString("es", {
    timeZone: "America/Lima",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Estado de la campaña para el equipo: qué falta hacer.
function estadoDe(c) {
  const r = c.reporte;
  if (!r) return { key: "pendiente", label: "Falta entrega final", clase: "bg-semaphore-orange/10 text-semaphore-orange" };
  if (r.estado === "generando") return { key: "generando", label: "Generando…", clase: "bg-sky-100 text-sky-700" };
  if (r.estado === "error") return { key: "error", label: "Error al generar", clase: "bg-red-100 text-red-700" };
  if (r.publicadoAt && !r.hayCambiosSinPublicar) return { key: "publicado", label: "Publicado", clase: "bg-emerald-100 text-emerald-700" };
  if (r.publicadoAt) return { key: "borrador", label: "Cambios sin publicar", clase: "bg-violet-100 text-violet-700" };
  return { key: "borrador", label: "Borrador por aprobar", clase: "bg-violet-100 text-violet-700" };
}

function Chip({ estado }) {
  return <span className={`px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${estado.clase}`}>{estado.label}</span>;
}

const FILTROS = [
  { key: "pendiente", label: "Falta entrega final" },
  { key: "borrador", label: "Por aprobar" },
  { key: "publicado", label: "Publicados" },
  { key: "todos", label: "Todos" },
];
const PERIODOS = [
  { key: "60", label: "Últimos 60 días" },
  { key: "180", label: "Últimos 6 meses" },
  { key: "todo", label: "Todo" },
];

function hace(dias) {
  const d = new Date(Date.now() - dias * 86400000);
  return d.toISOString().slice(0, 10);
}

function Lista() {
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [filtro, setFiltro] = useState("pendiente");
  const [periodo, setPeriodo] = useState("60");
  const [buscar, setBuscar] = useState("");
  const [pais, setPais] = useState("");

  useEffect(() => {
    apiFetch(`${API}/campanas`).then(setDatos, (e) => setError(e.message));
  }, []);

  const paises = useMemo(
    () => [...new Map((datos?.campanas ?? []).filter((c) => c.pais).map((c) => [c.pais, c.paisNombre || c.pais])).entries()],
    [datos]
  );

  const visibles = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const desde = periodo === "todo" ? "" : hace(Number(periodo));
    return (datos?.campanas ?? []).filter((c) => {
      const e = estadoDe(c).key;
      if (filtro === "pendiente" && !(e === "pendiente" || e === "error")) return false;
      if (filtro === "borrador" && !(e === "borrador" || e === "generando")) return false;
      if (filtro === "publicado" && e !== "publicado") return false;
      if (desde && c.fin < desde && filtro !== "borrador") return false;
      if (pais && c.pais !== pais) return false;
      if (q && !`${c.cliente} ${c.campana} ${c.canalNombre}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [datos, filtro, periodo, buscar, pais]);

  const cuenta = (k) =>
    (datos?.campanas ?? []).filter((c) => {
      const e = estadoDe(c).key;
      return k === "pendiente" ? (e === "pendiente" || e === "error") && c.fin >= hace(60) : k === "borrador" ? e === "borrador" || e === "generando" : false;
    }).length;

  if (error) return <EmptyState title="No se pudo cargar" description={error} />;
  if (!datos) return <div className="py-20 flex justify-center"><Spinner /></div>;

  return (
    <div className="flex flex-col gap-4">
      {!datos.iaConfigurada && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          La IA todavía no está configurada en el servidor: los reportes se generan con textos de plantilla. Quien revisa
          puede editarlos antes de publicar.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => {
          const n = f.key === "pendiente" || f.key === "borrador" ? cuenta(f.key) : null;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFiltro(f.key)}
              className={`rounded-full px-3.5 py-1.5 text-sm border ${
                filtro === f.key ? "bg-brand-magenta text-on-accent border-brand-magenta" : "bg-white border-slate-200 text-gray-700 hover:border-brand-magenta"
              }`}
            >
              {f.label}
              {n ? <span className="ml-1.5 font-semibold">{n}</span> : null}
            </button>
          );
        })}
        <div className="flex-1" />
        {paises.length > 1 && (
          <select value={pais} onChange={(e) => setPais(e.target.value)} className={`${inputClass} w-auto`} aria-label="País">
            <option value="">Todos los países</option>
            {paises.map(([c, nombre]) => (
              <option key={c} value={c}>
                {nombre}
              </option>
            ))}
          </select>
        )}
        <select value={periodo} onChange={(e) => setPeriodo(e.target.value)} className={`${inputClass} w-auto`} aria-label="Periodo">
          {PERIODOS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente o campaña" className={`${inputClass} w-60`} />
      </div>

      <Card>
        {visibles.length === 0 ? (
          <p className="py-12 text-center text-sm text-gray-500">No hay campañas en esta vista.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-label border-b border-slate-100">
                  <th className="px-4 py-2.5 font-medium">Campaña</th>
                  <th className="px-4 py-2.5 font-medium">Cliente</th>
                  <th className="px-4 py-2.5 font-medium">Servicio</th>
                  <th className="px-4 py-2.5 font-medium">Fechas</th>
                  <th className="px-4 py-2.5 font-medium text-right">Impresiones</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visibles.map((c) => {
                  const est = estadoDe(c);
                  const abrir = () =>
                    c.reporte
                      ? navigate(`/admin/reportes-finales/${c.reporte.id}`)
                      : navigate(`/admin/reportes-finales/nuevo?cliente=${c.clienteId}&canal=${encodeURIComponent(c.canal)}&campana=${encodeURIComponent(c.campana)}`);
                  return (
                    <tr key={`${c.clienteId}-${c.canal}-${c.campana}`} className="border-b border-slate-50 hover:bg-gray-50 cursor-pointer" onClick={abrir}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-gray-900">{nombreCampana(c.campana, c.motivo)}</p>
                        <p className="font-mono text-[11px] text-gray-400 break-all">{c.campana}</p>
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{c.cliente}</td>
                      <td className="px-4 py-2.5 text-gray-700">{c.canalNombre}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">
                        {fechaCorta(c.inicio)} – {fechaCorta(c.fin)} {c.fin?.slice(0, 4)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{formatNumber(c.imp)}</td>
                      <td className="px-4 py-2.5">
                        <Chip estado={est} />
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button type="button" className={est.key === "pendiente" ? btnPrimario : btnClass} onClick={(e) => (e.stopPropagation(), abrir())}>
                          {est.key === "pendiente" ? "Llenar entrega final" : "Abrir"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

const ENTREGA_VACIA = { objetivoTipo: "", objetivoValor: "", inversionFacturada: "", moneda: "US$", nombreVisible: "", comentarios: "" };

function FormEntrega({ inicial, enviando, onEnviar, textoBoton, conReescribir }) {
  const [e, setE] = useState({ ...ENTREGA_VACIA, ...inicial });
  const [reescribir, setReescribir] = useState(false);
  const set = (k) => (ev) => setE((x) => ({ ...x, [k]: ev.target.value }));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        onEnviar(
          {
            ...e,
            objetivoTipo: e.objetivoTipo || null,
            objetivoValor: e.objetivoTipo ? Number(String(e.objetivoValor).replace(/\./g, "").replace(",", ".")) : null,
            inversionFacturada: e.inversionFacturada === "" ? null : Number(String(e.inversionFacturada).replace(/\./g, "").replace(",", ".")),
          },
          reescribir
        );
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Objetivo contratado</label>
          <select value={e.objetivoTipo || ""} onChange={set("objetivoTipo")} className={inputClass}>
            <option value="">Sin objetivo (no se muestra cumplimiento)</option>
            <option value="impresiones">Impresiones</option>
            <option value="clics">Clics</option>
            <option value="vistas">Vistas</option>
            <option value="alcance">Alcance (personas)</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Meta</label>
          <input
            value={e.objetivoValor ?? ""}
            onChange={set("objetivoValor")}
            disabled={!e.objetivoTipo}
            inputMode="numeric"
            placeholder="Ej. 8500"
            className={inputClass}
            required={!!e.objetivoTipo}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Inversión facturada</label>
          <div className="flex gap-2">
            <select value={e.moneda} onChange={set("moneda")} className={`${inputClass} w-28`} aria-label="Moneda">
              {["US$", "S/", "MXN$", "COP$", "CLP$"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input value={e.inversionFacturada ?? ""} onChange={set("inversionFacturada")} inputMode="decimal" placeholder="Opcional" className={inputClass} />
          </div>
          <p className="mt-1 text-xs text-slate-label">Si se deja vacío, se usa la inversión del Sheet (si la trae).</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Nombre para la portada</label>
          <input value={e.nombreVisible} onChange={set("nombreVisible")} maxLength={60} placeholder="Opcional, ej. Campaña ADN" className={inputClass} />
          <p className="mt-1 text-xs text-slate-label">Vacío: lo propone la IA a partir del nombre de la campaña.</p>
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">Contexto para el análisis</label>
        <textarea
          value={e.comentarios}
          onChange={set("comentarios")}
          rows={4}
          maxLength={2000}
          placeholder="Opcional: objetivo de la marca, qué se buscaba, cambios durante la campaña, algo que el cliente pidió destacar…"
          className={inputClass}
        />
      </div>
      {conReescribir && (
        <label className="flex items-start gap-2.5 text-sm text-gray-700">
          <input type="checkbox" checked={reescribir} onChange={(ev) => setReescribir(ev.target.checked)} className="mt-0.5 rounded border-slate-300 text-brand-magenta" />
          <span>
            Volver a escribir el análisis con IA
            <span className="block text-xs text-slate-label">Si no lo marcas, se mantienen los textos actuales (incluidos los que se editaron a mano).</span>
          </span>
        </label>
      )}
      <div>
        <button type="submit" className={btnPrimario} disabled={enviando}>
          {enviando ? "Enviando…" : textoBoton}
        </button>
      </div>
    </form>
  );
}

function Nuevo() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const clienteId = Number(params.get("cliente"));
  const canal = params.get("canal");
  const campana = params.get("campana");
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    apiFetch(`${API}/campanas`).then(
      (d) => {
        const c = d.campanas.find((x) => x.clienteId === clienteId && x.canal === canal && x.campana === campana);
        if (c?.reporte) navigate(`/admin/reportes-finales/${c.reporte.id}`, { replace: true });
        else setInfo(c ?? false);
      },
      (e) => setError(e.message)
    );
  }, [clienteId, canal, campana, navigate]);

  if (error) return <EmptyState title="No se pudo cargar" description={error} />;
  if (info === null) return <div className="py-20 flex justify-center"><Spinner /></div>;
  if (!info) return <EmptyState title="Campaña no encontrada" description="Vuelve a la lista y elígela de nuevo." />;

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <CabeceraDetalle cliente={info.cliente} canalNombre={info.canalNombre} campana={info.campana} motivo={info.motivo} info={info} />
      <Card>
        <div className="p-5">
          <h3 className="font-semibold text-gray-900">Entrega final</h3>
          <p className="text-sm text-gray-500 mt-0.5 mb-4">
            Completa lo que no está en el Sheet. Al enviar, el hub arma el borrador del reporte (tarda 1 a 2 minutos) y
            queda listo para revisar y publicar.
          </p>
          {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
          <FormEntrega
            inicial={{}}
            enviando={enviando}
            textoBoton="Generar reporte"
            onEnviar={async (entrega) => {
              setEnviando(true);
              setError(null);
              try {
                const d = await apiFetch(API, { method: "POST", body: JSON.stringify({ clienteId, canal, campana, entrega }) });
                navigate(`/admin/reportes-finales/${d.reporte.id}`, { replace: true });
              } catch (e) {
                setError(e.message);
                setEnviando(false);
              }
            }}
          />
        </div>
      </Card>
    </div>
  );
}

function CabeceraDetalle({ cliente, canalNombre, campana, motivo, info }) {
  return (
    <div>
      <Link to="/admin/reportes-finales" className="text-sm text-brand-magenta hover:underline">
        ‹ Todas las campañas
      </Link>
      <h2 className="mt-2 text-xl font-semibold text-gray-900">{nombreCampana(campana, motivo)}</h2>
      <p className="text-sm text-gray-600">
        {cliente} · {canalNombre}
        {info?.inicio ? ` · ${fechaCorta(info.inicio)} – ${fechaCorta(info.fin)} ${info.fin.slice(0, 4)}` : ""}
        {info?.anunciante ? ` · ${nombreAnunciante(info.anunciante)}` : ""}
      </p>
      <p className="font-mono text-[11px] text-gray-400 break-all">{campana}</p>
    </div>
  );
}

const ETIQUETAS_ANALISIS = [
  ["titulo_campana", "Nombre de la campaña (portada)"],
  ["bajada_portada", "Bajada de la portada"],
  ["titular_resumen", "Titular del resumen ejecutivo"],
  ["descripcion_campana", "Descripción de la campaña"],
  ["titular_evolucion", "Titular de la evolución diaria"],
];
const ETIQUETAS_ITEM = [
  ["lectura_kpis", "Lectura de resultados"],
  ["lectura_formatos", "Lectura de formatos / piezas"],
  ["lectura_geo", "Lectura de ubicaciones"],
  ["lectura_embudo", "Lectura del video"],
  ["lectura_cumplimiento", "Lectura del cumplimiento"],
];
const ETIQUETAS_LISTA = [
  ["hallazgos", "Hallazgos del resumen ejecutivo"],
  ["conclusiones", "Conclusiones"],
  ["recomendaciones", "Próximos pasos"],
];

function EditorAnalisis({ analisis, enviando, onGuardar }) {
  const [a, setA] = useState(analisis);
  useEffect(() => setA(analisis), [analisis]);
  const setTxt = (k) => (ev) => setA((x) => ({ ...x, [k]: ev.target.value }));
  const setItem = (k, campo) => (ev) => setA((x) => ({ ...x, [k]: { ...x[k], [campo]: ev.target.value } }));
  const setLista = (k, i, campo) => (ev) =>
    setA((x) => ({ ...x, [k]: x[k].map((it, j) => (j === i ? { ...it, [campo]: ev.target.value } : it)) }));
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(ev) => {
        ev.preventDefault();
        onGuardar(a);
      }}
    >
      {ETIQUETAS_ANALISIS.map(([k, label]) => (
        <div key={k}>
          <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
          <textarea value={a[k] ?? ""} onChange={setTxt(k)} rows={k === "descripcion_campana" ? 3 : 1} className={inputClass} />
        </div>
      ))}
      {ETIQUETAS_ITEM.map(([k, label]) =>
        a[k]?.titulo || a[k]?.detalle ? (
          <div key={k}>
            <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
            <input value={a[k].titulo} onChange={setItem(k, "titulo")} className={`${inputClass} mb-1.5`} placeholder="Título" />
            <textarea value={a[k].detalle} onChange={setItem(k, "detalle")} rows={2} className={inputClass} placeholder="Detalle" />
          </div>
        ) : null
      )}
      {ETIQUETAS_LISTA.map(([k, label]) => (
        <div key={k}>
          <p className="text-sm font-medium text-gray-700 mb-1.5">{label}</p>
          <div className="flex flex-col gap-3">
            {(a[k] ?? []).map((it, i) => (
              <div key={i} className="grid grid-cols-[24px_1fr] gap-2">
                <span className="text-xs font-semibold text-gray-400 pt-2.5">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <input value={it.titulo} onChange={setLista(k, i, "titulo")} className={`${inputClass} mb-1.5`} placeholder="Título" />
                  <textarea value={it.detalle} onChange={setLista(k, i, "detalle")} rows={2} className={inputClass} placeholder="Detalle" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div>
        <button type="submit" className={btnPrimario} disabled={enviando}>
          Guardar textos y regenerar
        </button>
      </div>
    </form>
  );
}

function Detalle({ id }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [visor, setVisor] = useState(null);
  const [panel, setPanel] = useState(null); // "entrega" | "textos"

  const cargar = useCallback(() => apiFetch(`${API}/${id}`).then(setD, (e) => setError(e.message)), [id]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const generando = d?.reporte.estado === "generando";
  useEffect(() => {
    if (!generando) return undefined;
    const t = setInterval(async () => {
      try {
        const e = await apiFetch(`${API}/${id}/estado`);
        if (e.reporte.estado !== "generando") cargar();
        else setD((x) => ({ ...x, reporte: e.reporte }));
      } catch {
        /* se reintenta en el próximo ciclo */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [generando, id, cargar]);

  const accion = async (fn, ok) => {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await fn();
      await cargar();
      if (ok) setAviso(ok);
      setPanel(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  };

  if (!d && error) return <EmptyState title="No se pudo cargar" description={error} />;
  if (!d) return <div className="py-20 flex justify-center"><Spinner /></div>;

  const r = d.reporte;
  const b = d.borrador;
  const v = (tipo) => encodeURIComponent((tipo === "borrador" ? b?.at : d.publicado?.at) || "");
  const urlArchivo = (tipo, archivo, descargar) => `${API}/${id}/archivo/${tipo}/${archivo}?v=${v(tipo)}${descargar ? "&descargar=1" : ""}`;
  const info = b?.info || r.analisisInfo;
  const fuenteTexto =
    info?.fuente === "ia"
      ? `Análisis escrito por IA${info.editado ? ` y editado por ${info.editadoPor}` : ""}`
      : info?.fuente === "plantilla"
        ? `Textos de plantilla (${info.motivo || "sin IA"})${info.editado ? `, editados por ${info.editadoPor}` : ""}`
        : info?.editado
          ? `Textos editados por ${info.editadoPor}`
          : null;

  return (
    <div className="flex flex-col gap-4">
      <CabeceraDetalle cliente={d.cliente} canalNombre={d.canalNombre} campana={r.campana} motivo={d.campanaInfo?.motivo} info={d.campanaInfo} />

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {aviso && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{aviso}</div>}

      {generando && (
        <Card>
          <div className="p-6 flex items-center gap-4">
            <Spinner />
            <div>
              <p className="font-medium text-gray-900">Generando el reporte…</p>
              <p className="text-sm text-gray-500">{r.fase || "En cola"}. Tarda 1 a 2 minutos; puedes salir de esta página.</p>
            </div>
          </div>
        </Card>
      )}
      {r.estado === "error" && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          No se pudo generar: {r.error}. Revisa los datos y vuelve a intentarlo desde “Entrega final”.
        </div>
      )}

      {b && (
        <Card>
          <div className="p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[240px]">
                <h3 className="font-semibold text-gray-900">
                  {r.publicadoAt && !r.hayCambiosSinPublicar ? "Reporte publicado" : "Borrador para revisar"}
                </h3>
                <p className="text-sm text-gray-500">
                  {b.laminas} láminas · generado {fechaHora(b.at)} por {b.por}
                  {fuenteTexto ? ` · ${fuenteTexto}` : ""}
                </p>
                <p className="text-sm mt-1">
                  {r.publicadoAt ? (
                    <span className="text-emerald-700">
                      Publicado en la campaña del cliente el {fechaHora(r.publicadoAt)}
                      {r.publicadoPor ? ` por ${r.publicadoPor}` : ""}.
                      {r.hayCambiosSinPublicar && <span className="text-violet-700"> Este borrador tiene cambios que el cliente todavía no ve.</span>}
                    </span>
                  ) : (
                    <span className="text-violet-700">El cliente todavía no lo ve: revísalo y presiona Publicar.</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a className={btnClass} href={urlArchivo("borrador", "reporte.pdf", true)}>
                  PDF
                </a>
                <a className={btnClass} href={urlArchivo("borrador", "reporte.pptx", true)}>
                  PowerPoint
                </a>
                {(!r.publicadoAt || r.hayCambiosSinPublicar) && (
                  <button
                    type="button"
                    className={btnPrimario}
                    disabled={ocupado || generando}
                    onClick={() => {
                      if (window.confirm("¿Publicar este reporte en la campaña del cliente? Lo verán todos los usuarios con acceso a esa campaña."))
                        accion(() => apiFetch(`${API}/${id}/publicar`, { method: "POST" }), "Publicado: el cliente ya lo ve en su campaña.");
                    }}
                  >
                    {r.publicadoAt ? "Publicar cambios" : "Publicar al cliente"}
                  </button>
                )}
                {r.publicadoAt && (
                  <button
                    type="button"
                    className={btnClass}
                    disabled={ocupado}
                    onClick={() => {
                      if (window.confirm("¿Quitar el reporte de la campaña del cliente? El borrador se conserva."))
                        accion(() => apiFetch(`${API}/${id}/despublicar`, { method: "POST" }), "Quitado del hub del cliente.");
                    }}
                  >
                    Quitar del hub
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: b.laminas }, (_, i) => i + 1).map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setVisor(i)}
                  className="group relative rounded-md overflow-hidden border border-slate-200 hover:border-brand-magenta focus:outline-none focus:ring-2 focus:ring-brand-magenta"
                >
                  <img src={urlArchivo("borrador", numLamina(i))} alt={`Lámina ${i}`} loading="lazy" className="w-full aspect-video object-cover bg-gray-900" />
                  <span className="absolute bottom-1 right-1.5 text-[10px] font-mono text-white/80 bg-black/50 rounded px-1">{i}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={panel === "entrega" ? btnPrimario : btnClass} onClick={() => setPanel(panel === "entrega" ? null : "entrega")} disabled={generando}>
          Entrega final
        </button>
        {r.analisis && (
          <button type="button" className={panel === "textos" ? btnPrimario : btnClass} onClick={() => setPanel(panel === "textos" ? null : "textos")} disabled={generando}>
            Editar textos del análisis
          </button>
        )}
      </div>

      {panel === "entrega" && (
        <Card>
          <div className="p-5">
            <h3 className="font-semibold text-gray-900 mb-3">Entrega final</h3>
            <FormEntrega
              inicial={r.entrega}
              enviando={ocupado}
              conReescribir={!!r.analisis}
              textoBoton="Guardar y regenerar"
              onEnviar={(entrega, reescribirAnalisis) =>
                accion(() => apiFetch(`${API}/${id}/entrega`, { method: "PUT", body: JSON.stringify({ entrega, reescribirAnalisis }) }))
              }
            />
          </div>
        </Card>
      )}
      {panel === "textos" && r.analisis && (
        <Card>
          <div className="p-5">
            <h3 className="font-semibold text-gray-900">Textos del análisis</h3>
            <p className="text-sm text-gray-500 mb-4">Corrige lo que haga falta; al guardar se regenera el borrador con estos textos (sin volver a llamar a la IA).</p>
            <EditorAnalisis
              analisis={r.analisis}
              enviando={ocupado}
              onGuardar={(analisis) => accion(() => apiFetch(`${API}/${id}/analisis`, { method: "PUT", body: JSON.stringify({ analisis }) }))}
            />
          </div>
        </Card>
      )}

      {visor && b && (
        <VisorLaminas
          total={b.laminas}
          inicial={visor}
          urlLamina={(i) => urlArchivo("borrador", numLamina(i))}
          titulo={`Borrador · ${nombreCampana(r.campana, d.campanaInfo?.motivo)}`}
          onCerrar={() => setVisor(null)}
        />
      )}
    </div>
  );
}

export default function ReportesFinales() {
  const { id } = useParams();
  const { user } = useAuth();
  if (!user?.puedeReportesFinales) {
    return <EmptyState title="Sin acceso" description="Pide a un Super Admin el permiso de aprobar reportes finales (Administración > Usuarios)." />;
  }
  return (
    <div>
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-gray-900">Reportes Finales</h1>
        <p className="text-sm text-gray-500 mt-1">
          Campañas terminadas: llena la entrega final, revisa el borrador que arma el hub y publícalo en la campaña del cliente.
        </p>
      </div>
      {id === "nuevo" ? <Nuevo /> : id ? <Detalle id={id} /> : <Lista />}
    </div>
  );
}
