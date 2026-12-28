import { useEffect, useState } from "react";
import Card from "../../../components/common/Card";

// Piezas que comparten los dos tipos de testigo de Admin > Preview Testigos:
// captura de un medio (PreviewTestigos.jsx) y Video Reward (EditorReward.jsx).

export const API = "/api/preview-testigos";

export async function apiFetch(url, options) {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Ocurrió un error");
  return data;
}

export function formatoFecha(iso) {
  if (!iso) return "";
  return new Date(`${iso.replace(" ", "T")}Z`).toLocaleDateString("es", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export const inputClass =
  "w-full rounded-lg border border-slate-200 bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-magenta";
export const btnClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-gray-800 hover:border-brand-magenta disabled:opacity-50 disabled:cursor-not-allowed";
export const btnPrimario =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-magenta px-3.5 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed";

export function EstadoChip({ estado }) {
  const estilos = {
    listo: "border-green-600/40 text-green-600",
    capturando: "border-brand-magenta/40 text-brand-magenta",
    error: "border-semaphore-orange/50 text-semaphore-orange",
  };
  const textos = { listo: "Listo", capturando: "Capturando", error: "Con error" };
  return (
    <span className={`label-mono !text-[11px] rounded border px-1.5 py-0.5 whitespace-nowrap ${estilos[estado] || ""}`}>
      {textos[estado] || estado}
    </span>
  );
}

// Campañas del cliente en un servicio, con el nombre exacto del Sheet (el
// mismo que ve el cliente en su pestaña Testigo).
function useCampanas(clienteId, canal) {
  const [estado, setEstado] = useState({ clave: "", campanas: [], cargando: false });
  const clave = clienteId && canal ? `${clienteId}|${canal}` : "";
  useEffect(() => {
    if (!clave) return undefined;
    let vivo = true;
    setEstado((e) => ({ ...e, cargando: true }));
    apiFetch(`${API}/opciones/campanas?cliente_id=${encodeURIComponent(clienteId)}&canal=${encodeURIComponent(canal)}`)
      .then((r) => vivo && setEstado({ clave, campanas: r.campanas, cargando: false }))
      .catch(() => vivo && setEstado({ clave, campanas: [], cargando: false }));
    return () => {
      vivo = false;
    };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  return clave && estado.clave === clave ? estado : { campanas: [], cargando: !!clave };
}

export const OTRO_NOMBRE = "__otro__";

// Cliente -> Servicio -> Campaña. `valor` = {cliente_id, canal, campana}.
// Con `permitirOtro`, la campaña puede quedar "por asignar" con un nombre
// libre (la campaña todavía no llegó al Sheet); no se publica hasta elegirla.
export function DestinoSelector({ clientes, valor, onChange, permitirOtro = false, idBase, disabled = false }) {
  const cliente = clientes.find((c) => String(c.id) === String(valor.cliente_id));
  const servicios = cliente?.servicios ?? [];
  const { campanas, cargando } = useCampanas(cliente?.id, valor.canal);
  const opciones = valor.campana && !campanas.some((c) => c.campana === valor.campana) && valor.campana !== OTRO_NOMBRE
    ? [{ campana: valor.campana, anunciante: "", mes: "" }, ...campanas]
    : campanas;

  return (
    <>
      <div>
        <label htmlFor={`${idBase}-cliente`} className="block text-xs text-gray-500 mb-1">
          Cliente
        </label>
        <select
          id={`${idBase}-cliente`}
          className={inputClass}
          disabled={disabled}
          value={valor.cliente_id ?? ""}
          onChange={(e) => {
            const c = clientes.find((x) => String(x.id) === e.target.value);
            const canal = c?.servicios.length === 1 ? c.servicios[0].slug : "";
            onChange({ cliente_id: e.target.value, canal, campana: "" });
          }}
        >
          <option value="">Elige el cliente</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${idBase}-servicio`} className="block text-xs text-gray-500 mb-1">
          Servicio
        </label>
        <select
          id={`${idBase}-servicio`}
          className={inputClass}
          disabled={disabled || !cliente}
          value={valor.canal ?? ""}
          onChange={(e) => onChange({ ...valor, canal: e.target.value, campana: "" })}
        >
          <option value="">{cliente ? "Elige el servicio" : "—"}</option>
          {servicios.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="min-w-0">
        <label htmlFor={`${idBase}-campana`} className="block text-xs text-gray-500 mb-1">
          Campaña
        </label>
        <select
          id={`${idBase}-campana`}
          className={inputClass}
          disabled={disabled || !valor.canal}
          value={valor.campana ?? ""}
          onChange={(e) => onChange({ ...valor, campana: e.target.value })}
        >
          <option value="">{!valor.canal ? "—" : cargando ? "Cargando campañas…" : opciones.length ? "Elige la campaña" : "Sin campañas en el Sheet"}</option>
          {opciones.map((c) => (
            <option key={c.campana} value={c.campana}>
              {c.campana}
            </option>
          ))}
          {permitirOtro && valor.canal && <option value={OTRO_NOMBRE}>Aún no está en el Sheet (asignar después)</option>}
        </select>
      </div>
    </>
  );
}

export function HubChip({ t }) {
  if (!t.campana) {
    return <span className="label-mono !text-[11px] rounded border border-semaphore-orange/50 text-semaphore-orange px-1.5 py-0.5 whitespace-nowrap">Sin campaña</span>;
  }
  if (!t.publicado_at) {
    return <span className="label-mono !text-[11px] rounded border border-slate-300 text-gray-500 px-1.5 py-0.5 whitespace-nowrap">Sin publicar</span>;
  }
  return (
    <span
      className={`label-mono !text-[11px] rounded border px-1.5 py-0.5 whitespace-nowrap ${
        t.cambios_sin_publicar ? "border-brand-magenta/40 text-brand-magenta" : "border-green-600/40 text-green-600"
      }`}
    >
      {t.cambios_sin_publicar ? "Con cambios" : "Publicado"}
    </span>
  );
}

export function cargarImagen(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function descargarCanvas(canvas, nombre) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      resolve();
    }, "image/png");
  });
}

// Imagen liviana de la lámina para la tabla de Testigo del cliente.
export function miniaturaDe(lamina) {
  const mini = document.createElement("canvas");
  mini.width = 480;
  mini.height = Math.round((lamina.height * 480) / lamina.width);
  const ctx = mini.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(lamina, 0, 0, mini.width, mini.height);
  return mini;
}

// Sube las imágenes ya armadas ({ vista: canvas }) y las publica de una vez.
export async function publicarImagenes(id, canvases) {
  const vistas = Object.keys(canvases);
  for (const v of vistas) {
    const blob = await new Promise((resolve) => canvases[v].toBlob(resolve, "image/png"));
    const res = await fetch(`${API}/${id}/publicado/${v}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "image/png" },
      body: blob,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "No se pudo subir la imagen");
  }
  return apiFetch(`${API}/${id}/publicar`, { method: "POST", body: JSON.stringify({ vistas }) });
}

// Campaña del testigo + publicar / quitar del hub del cliente.
export function TarjetaHub({ t, clientes, sucio, publicando, listo, motivo, onPublicar, onQuitar, onDestino }) {
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  return (
      <Card className="p-4 mb-4" hover={false}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-semibold text-gray-900">Campaña en el hub del cliente</h2>
          <HubChip t={{ ...t, cambios_sin_publicar: sucio }} />
        </div>
        <div className="grid gap-3 lg:grid-cols-[1fr_0.8fr_2fr_auto] items-end">
          <DestinoSelector
            idBase="pt-destino"
            clientes={clientes}
            valor={{ cliente_id: t.cliente_id ?? "", canal: t.canal ?? "", campana: t.campana ?? "" }}
            onChange={onDestino}
            disabled={publicando}
          />
          <div className="flex flex-wrap gap-2">
            {(!t.publicado_at || sucio) && (
              <button
                type="button"
                className={btnPrimario}
                disabled={publicando || !listo || !t.campana}
                onClick={onPublicar}
                title={!t.campana ? "Elige la campaña para poder publicar" : !listo ? motivo : undefined}
              >
                {publicando ? "Publicando…" : t.publicado_at ? "Publicar cambios" : "Publicar"}
              </button>
            )}
            {t.publicado_at &&
              (confirmarQuitar ? (
                <span className="inline-flex items-center gap-2">
                  <span className="text-xs text-gray-500">¿Quitar del hub?</span>
                  <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => {
                      setConfirmarQuitar(false);
                      onQuitar();
                    }}>
                    Sí, quitar
                  </button>
                  <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => setConfirmarQuitar(false)}>
                    No
                  </button>
                </span>
              ) : (
                <button type="button" className={btnClass} onClick={() => setConfirmarQuitar(true)}>
                  Quitar del hub
                </button>
              ))}
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {!t.campana
            ? `Elige la campaña tal como figura en el Sheet${t.nombre ? ` (este testigo se llamaba "${t.nombre}")` : ""}. Después podrás publicarlo.`
            : t.publicado_at
              ? `Publicado el ${formatoFecha(t.publicado_at)}. El cliente lo ve en ${t.canal_nombre || "su servicio"} › Rendimiento General › Testigo.${
                  sucio ? " Hiciste cambios: publícalos para que el cliente vea la versión nueva." : ""
                }`
              : "Revisa el testigo y publícalo cuando esté listo: el cliente lo verá en la pestaña Testigo de esta campaña."}
        </p>
      </Card>
  );
}
