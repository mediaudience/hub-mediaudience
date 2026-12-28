import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../../../components/common/Card";
import Spinner from "../../../components/common/Spinner";
import { APPS_DEMO, PASOS_REWARD, RECOMPENSAS } from "../../../../shared/previewTestigos";
import { cargarFuentes, fechaLima } from "../../../utils/testigoRender";
import { cargarArte, esSimulacion, renderLaminaReward, renderPaso, renderRecorrido } from "../../../utils/videoRewardRender";
import { fondoDemo } from "../../../utils/videoRewardArte";
import {
  API, OTRO_NOMBRE, TarjetaHub, apiFetch, btnClass, btnPrimario, cargarImagen, descargarCanvas, inputClass, miniaturaDe, publicarImagenes,
} from "./comunes";

// Testigo de Video Reward (formato de apps): se elige una app, se sube el video
// y sale el recorrido en 5 pantallas. El video no se sube al servidor: el
// navegador saca un cuadro del inicio y otro del final, y solo se guardan esos.

const LADO_MAXIMO = 1600; // px del cuadro guardado
const VISTAS = [["lamina", "Lámina 16:9"], ["recorrido", "Recorrido"], ...PASOS_REWARD.map((p, i) => [p.id, String(i + 1), p.nombre])];

const nombreArchivo = (t, sufijo) => `VideoReward_${t.cliente_nombre ? `${t.cliente_nombre}_` : ""}${t.nombre}_${sufijo}.png`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, "_");

const segundos = (s) => `${s.toFixed(1).replace(".", ",")} s`;

function esperar(el, evento, ms = 12000) {
  return new Promise((resolve, reject) => {
    const fin = (fn, v) => {
      clearTimeout(timer);
      el.removeEventListener(evento, ok);
      el.removeEventListener("error", mal);
      fn(v);
    };
    const ok = () => fin(resolve);
    const mal = () => fin(reject, new Error("Este navegador no puede leer el video. Conviértelo a MP4 (H.264) y vuelve a subirlo."));
    const timer = setTimeout(mal, ms);
    el.addEventListener(evento, ok);
    el.addEventListener("error", mal);
  });
}

async function subirImagen(ruta, metodo, cuerpo, nombre = "") {
  const res = await fetch(`${API}${ruta}`, {
    method: metodo,
    credentials: "include",
    headers: { "Content-Type": "application/octet-stream", "X-Nombre-Archivo": encodeURIComponent(nombre) },
    body: cuerpo,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || (res.status === 413 ? "La imagen es demasiado grande" : "No se pudo subir"));
  return data;
}

function BotonArchivo({ id, accept, onArchivo, disabled, className = btnClass, children }) {
  return (
    <label htmlFor={id} className={`${className} cursor-pointer focus-within:ring-2 focus-within:ring-brand-magenta ${disabled ? "opacity-50 pointer-events-none" : ""}`}>
      {children}
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const f = e.target.files[0];
          e.target.value = "";
          if (f) onArchivo(f);
        }}
      />
    </label>
  );
}

export default function EditorReward({ inicial, clientes, appsIniciales }) {
  const id = inicial.id;
  const [t, setT] = useState(inicial);
  const [apps, setApps] = useState(appsIniciales);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [vista, setVista] = useState("lamina");
  const [sucio, setSucio] = useState(!!inicial.cambios_sin_publicar);
  const [publicando, setPublicando] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [arte, setArte] = useState(null);
  const [imgs, setImgs] = useState({});
  const [pantallaReal, setPantallaReal] = useState(null);
  const [nuevaApp, setNuevaApp] = useState(null);
  // Video abierto en esta visita: { url, nombre, duracion, inicio, final }
  const [video, setVideo] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const guardarTimer = useRef(null);
  const pendiente = useRef({});
  const tomaTimer = useRef(null);
  const tomas = useRef(Promise.resolve());

  const reward = t.reward;
  const app = apps.find((a) => a.clave === reward.app);
  const faltaVideo = ["inicio", "final"].some((p) => !t.piezas[`video_${p}`] && !t.piezas[`paso_${p}`]);

  const guardarYa = useCallback(async () => {
    clearTimeout(guardarTimer.current);
    const cambios = pendiente.current;
    pendiente.current = {};
    if (!Object.keys(cambios).length) return;
    await apiFetch(`${API}/${id}`, { method: "PATCH", body: JSON.stringify({ reward: cambios }) }).catch((err) =>
      setError(`No se guardó el último cambio: ${err.message}`)
    );
  }, [id]);
  useEffect(
    () => () => {
      clearTimeout(tomaTimer.current);
      guardarYa();
    },
    [guardarYa]
  );

  function cambiar(cambios) {
    setT((prev) => ({ ...prev, reward: { ...prev.reward, ...cambios } }));
    setSucio(true);
    pendiente.current = { ...pendiente.current, ...cambios };
    clearTimeout(guardarTimer.current);
    guardarTimer.current = setTimeout(guardarYa, 500);
  }

  // Respuesta del servidor: trae piezas y publicación; la configuración local
  // manda, porque puede tener cambios que todavía no se guardaron.
  const recibir = useCallback((nuevo, cambio = true) => {
    setT((prev) => ({ ...nuevo, reward: prev.reward }));
    if (cambio) setSucio(true);
  }, []);

  // --- Imágenes para dibujar
  useEffect(() => {
    let vivo = true;
    Promise.all([cargarArte({ app: reward.app, unidad: reward.unidad }), cargarFuentes()])
      .then(([a]) => vivo && setArte(a))
      .catch((err) => vivo && setError(err.message));
    return () => {
      vivo = false;
    };
  }, [reward.app, reward.unidad]);

  const firmaPiezas = Object.entries(t.piezas).map(([k, p]) => `${k}:${p.v}`).join(",");
  useEffect(() => {
    let vivo = true;
    Promise.all(Object.entries(t.piezas).map(async ([k, p]) => [k, await cargarImagen(`${API}/${id}/piezas/${k}?v=${p.v}`).catch(() => null)])).then(
      (pares) => vivo && setImgs(Object.fromEntries(pares.filter(([, img]) => img)))
    );
    return () => {
      vivo = false;
    };
  }, [firmaPiezas, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const appId = app && !app.demo ? app.id : null;
  useEffect(() => {
    let vivo = true;
    setPantallaReal(null);
    if (appId) {
      cargarImagen(`${API}/apps/${appId}/pantalla`)
        .then((img) => vivo && setPantallaReal(img))
        .catch(() => vivo && setError("No se pudo cargar la pantalla de la app"));
    }
    return () => {
      vivo = false;
    };
  }, [appId]);

  const artListo = arte && arte.deApp === reward.app && arte.deUnidad === reward.unidad && (!appId || pantallaReal);
  const listo = !!artListo && !faltaVideo && Object.keys(t.piezas).every((k) => imgs[k]);

  const datos = useMemo(() => ({ reward, arte, piezas: imgs, pantallaReal }), [reward, arte, imgs, pantallaReal]);
  const lamina = useCallback(
    () =>
      renderLaminaReward(datos, {
        campana: t.campana || t.nombre,
        cliente: t.cliente_nombre,
        appNombre: app?.nombre || "App",
        fecha: fechaLima(t.created_at),
      }),
    [datos, t.campana, t.nombre, t.cliente_nombre, t.created_at, app?.nombre]
  );
  const dibujar = useCallback((v) => (v === "lamina" ? lamina() : v === "recorrido" ? renderRecorrido(datos) : renderPaso(v, datos)), [lamina, datos]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !artListo) return;
    const c = dibujar(vista);
    cv.width = c.width;
    cv.height = c.height;
    cv.getContext("2d").drawImage(c, 0, 0);
  }, [dibujar, vista, artListo]);

  useEffect(() => {
    if (!aviso) return undefined;
    const timer = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(timer);
  }, [aviso]);

  // --- Video
  const urlVideo = video?.url;
  useEffect(() => () => urlVideo && URL.revokeObjectURL(urlVideo), [urlVideo]);

  // Saca el cuadro de `cual` ("inicio" | "final") y lo guarda. En fila: hay un
  // solo elemento <video> y no puede estar en dos momentos a la vez.
  function tomarCuadro(cual, segundo) {
    tomas.current = tomas.current
      .then(async () => {
        const v = videoRef.current;
        if (!v) return;
        if (Math.abs(v.currentTime - segundo) > 0.01) {
          const llego = esperar(v, "seeked");
          v.currentTime = segundo;
          await llego;
        }
        // "seeked" puede llegar antes de que el cuadro nuevo esté pintado.
        await new Promise((r) => (v.requestVideoFrameCallback ? Promise.race([new Promise((k) => v.requestVideoFrameCallback(k)), new Promise((k) => setTimeout(k, 250))]).then(r) : setTimeout(r, 120)));
        const k = Math.min(1, LADO_MAXIMO / Math.max(v.videoWidth, v.videoHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(v.videoWidth * k);
        c.height = Math.round(v.videoHeight * k);
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
        const r = await subirImagen(`/${id}/piezas/video_${cual}`, "PUT", blob);
        recibir(r.testigo);
        cambiar({ [`seg_${cual}`]: Math.round(segundo * 10) / 10 });
      })
      .catch((err) => setError(err.message));
    return tomas.current;
  }

  async function abrirVideo(archivo) {
    setError("");
    setOcupado("Leyendo el video…");
    const url = URL.createObjectURL(archivo);
    try {
      const v = videoRef.current;
      const cargo = esperar(v, "loadeddata");
      v.src = url;
      v.load();
      await cargo;
      if (!v.videoWidth || !Number.isFinite(v.duration)) throw new Error("No se pudo leer el video. Conviértelo a MP4 (H.264) y vuelve a subirlo.");
      const d = v.duration;
      const inicio = Math.min(2, d * 0.2);
      const final = Math.max(inicio, d - Math.min(2, d * 0.15));
      setVideo({ url, nombre: archivo.name, duracion: d, inicio, final });
      cambiar({
        video: archivo.name,
        duracion: Math.min(180, Math.max(5, Math.round(d))),
        ajuste: v.videoWidth > v.videoHeight ? "completo" : "cubrir",
      });
      await tomarCuadro("inicio", inicio);
      await tomarCuadro("final", final);
      setAviso("Video listo: ya está en las pantallas 2 y 3.");
    } catch (err) {
      URL.revokeObjectURL(url);
      setError(err.message);
    } finally {
      setOcupado("");
    }
  }

  function moverCuadro(cual, valor) {
    setVideo((v) => ({ ...v, [cual]: valor }));
    clearTimeout(tomaTimer.current);
    tomaTimer.current = setTimeout(() => tomarCuadro(cual, valor), 350);
  }

  // --- Apps y capturas reales
  function elegirApp(a) {
    const demo = APPS_DEMO.find((d) => `demo:${d.id}` === a.clave);
    cambiar({ app: a.clave, ...(demo ? { cantidad: demo.cantidad, unidad: demo.unidad, saldo: demo.saldo } : {}) });
  }

  async function agregarApp(e) {
    e.preventDefault();
    setOcupado("Subiendo la pantalla…");
    setError("");
    try {
      const r = await subirImagen("/apps", "POST", nuevaApp.archivo, nuevaApp.nombre.trim());
      setApps(r.apps);
      cambiar({ app: r.clave });
      setNuevaApp(null);
      setAviso("App agregada: queda en la galería para los próximos testigos.");
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado("");
    }
  }

  async function quitarApp(a) {
    if (!window.confirm(`¿Quitar ${a.nombre} de la galería? Los testigos que ya la usan no cambian.`)) return;
    try {
      const r = await apiFetch(`${API}/apps/${a.id}`, { method: "DELETE" });
      // Si es la de este testigo se sigue mostrando, para no dejarlo sin app.
      setApps(reward.app === a.clave ? [...r.apps, a] : r.apps);
      setAviso(`${a.nombre} salió de la galería.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function subirPaso(paso, archivo) {
    setOcupado("Subiendo la captura…");
    setError("");
    try {
      const r = await subirImagen(`/${id}/piezas/paso_${paso.id}`, "PUT", archivo);
      recibir(r.testigo);
      setAviso(`La pantalla "${paso.nombre}" ahora usa tu captura.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado("");
    }
  }

  async function quitarPaso(paso) {
    try {
      const r = await apiFetch(`${API}/${id}/piezas/paso_${paso.id}`, { method: "DELETE" });
      recibir(r.testigo);
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Publicar y descargar
  async function publicar() {
    setPublicando(true);
    setError("");
    try {
      await tomas.current;
      await guardarYa();
      const l = lamina();
      const primera = !t.publicado_at;
      const r = await publicarImagenes(id, { lamina: l, miniatura: miniaturaDe(l) });
      recibir(r.testigo, false);
      setSucio(false);
      setAviso(primera ? "Publicado: el cliente ya lo ve en la pestaña Testigo de su campaña." : "Listo: el cliente ya ve la versión nueva.");
    } catch (err) {
      setError(err.message);
    } finally {
      setPublicando(false);
    }
  }

  async function quitarDelHub() {
    try {
      const r = await apiFetch(`${API}/${id}/despublicar`, { method: "POST" });
      recibir(r.testigo, false);
      setAviso("Se quitó del hub del cliente.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function cambiarDestino(v) {
    const igual = (a, b) => String(a || "") === String(b || "");
    const cambiaLugar = !igual(v.cliente_id, t.cliente_id) || !igual(v.canal, t.canal) || !igual(v.campana, t.campana);
    if (t.publicado_at && cambiaLugar && !window.confirm("Este testigo ya está publicado. Si cambias la campaña, se quita del hub del cliente hasta que lo vuelvas a publicar. ¿Seguir?")) {
      return;
    }
    try {
      const r = await apiFetch(`${API}/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ cliente_id: v.cliente_id || null, canal: v.canal || null, campana: v.campana === OTRO_NOMBRE ? null : v.campana || null }),
      });
      recibir(r.testigo);
      if (r.sacado_del_hub) setAviso("Se quitó del hub del cliente porque cambió la campaña. Publícalo de nuevo cuando esté listo.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function descargar(vistas) {
    for (const v of vistas) await descargarCanvas(dibujar(v), nombreArchivo(t, v));
    setAviso(vistas.length === 1 ? "Descargado." : "Descargados: lámina y recorrido.");
  }

  const simulacion = esSimulacion(t.piezas);
  const numero = (clave, etiqueta, min, max) => (
    <div>
      <label htmlFor={`vr-${clave}`} className="block text-xs text-gray-500 mb-1">
        {etiqueta}
      </label>
      <input
        id={`vr-${clave}`}
        type="number"
        min={min}
        max={max}
        className={inputClass}
        key={`${clave}-${reward[clave]}`}
        defaultValue={reward[clave]}
        onBlur={(e) => {
          const n = Math.round(Number(e.target.value));
          const v = e.target.value === "" || !Number.isFinite(n) ? reward[clave] : Math.min(Math.max(n, min), max);
          e.target.value = v;
          if (v !== reward[clave]) cambiar({ [clave]: v });
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </div>
  );

  return (
    <div className="max-w-[1500px]">
      <Link to="/admin/preview-testigos" className="text-sm text-gray-500 hover:text-gray-900">
        ← Preview Testigos
      </Link>
      <div className="mt-2 mb-5 min-w-0">
        <div className="label-mono text-gray-400">{[t.cliente_nombre, "Video Reward"].filter(Boolean).join(" · ")}</div>
        <h1 className="font-display font-medium text-gray-900 text-[26px] md:text-[30px] leading-tight tracking-tight break-words">{t.nombre}</h1>
      </div>

      <TarjetaHub
        t={t}
        clientes={clientes}
        sucio={sucio}
        publicando={publicando}
        listo={listo && !ocupado}
        motivo={faltaVideo ? "Sube el video para poder publicar" : "Espera a que cargue la vista previa"}
        onPublicar={publicar}
        onQuitar={quitarDelHub}
        onDestino={cambiarDestino}
      />

      {error && (
        <div role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600 flex justify-between gap-3">
          <span>{error}</span>
          <button type="button" className="text-xs underline shrink-0" onClick={() => setError("")}>
            Cerrar
          </button>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
        <Card className="divide-y divide-line" hover={false}>
          <section className="p-4">
            <h2 className="font-display text-sm font-semibold text-gray-900 mb-3">Video</h2>
            <video ref={videoRef} muted playsInline preload="auto" className="hidden" />
            <BotonArchivo id="vr-video" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" onArchivo={abrirVideo} disabled={!!ocupado} className={`${faltaVideo ? btnPrimario : btnClass} w-full`}>
              {ocupado === "Leyendo el video…" ? ocupado : faltaVideo ? "Subir video" : "Cambiar video"}
            </BotonArchivo>
            <p className="mt-2 text-xs text-gray-500 break-words">
              {reward.video ? `${reward.video}. ` : "MP4, MOV o WebM, mejor en vertical. "}
              {!video && reward.video && "Para elegir otros momentos, vuelve a subirlo."}
            </p>
            {video && (
              <div className="mt-3 grid gap-3">
                {[
                  ["inicio", "Momento de la pantalla 2"],
                  ["final", "Momento de la pantalla 3"],
                ].map(([cual, etiqueta]) => (
                  <div key={cual}>
                    <label htmlFor={`vr-seg-${cual}`} className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>{etiqueta}</span>
                      <span className="tabular-nums text-gray-900">{segundos(video[cual])}</span>
                    </label>
                    <input
                      id={`vr-seg-${cual}`}
                      type="range"
                      className="w-full accent-brand-magenta"
                      min={0}
                      max={Math.max(0.1, video.duracion - 0.1)}
                      step={0.1}
                      value={video[cual]}
                      disabled={!!ocupado}
                      onChange={(e) => moverCuadro(cual, Number(e.target.value))}
                    />
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              {numero("duracion", "Duración (s)", 5, 180)}
              <div>
                <label htmlFor="vr-ajuste" className="block text-xs text-gray-500 mb-1">
                  Encuadre
                </label>
                <select id="vr-ajuste" className={inputClass} value={reward.ajuste} onChange={(e) => cambiar({ ajuste: e.target.value })}>
                  <option value="cubrir">Llena la pantalla</option>
                  <option value="completo">Video completo</option>
                </select>
              </div>
            </div>
          </section>

          <section className="p-4">
            <h2 className="font-display text-sm font-semibold text-gray-900 mb-3">App</h2>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="App">
              {apps.map((a) => {
                const activa = reward.app === a.clave;
                return (
                  <div key={a.clave} className="relative min-w-0">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      onClick={() => !activa && elegirApp(a)}
                      className={`w-full rounded-lg border p-1.5 text-left ${activa ? "border-brand-magenta bg-brand-magenta/10" : "border-line bg-gray-50 hover:border-brand-magenta"}`}
                    >
                      <img
                        src={a.demo ? fondoDemo(a.clave.slice(5)) : `${API}/apps/${a.id}/pantalla`}
                        alt=""
                        className="h-24 w-full rounded object-cover object-top"
                      />
                      <span className="mt-1 block truncate text-xs text-gray-900" title={a.nombre}>
                        {a.nombre}
                      </span>
                      <span className="block truncate text-[11.5px] text-gray-500">{a.demo ? a.genero : "App real"}</span>
                    </button>
                    {!a.demo && (
                      <button
                        type="button"
                        onClick={() => quitarApp(a)}
                        aria-label={`Quitar ${a.nombre} de la galería`}
                        className="absolute right-2 top-2 h-6 w-6 rounded-full bg-black/70 text-xs text-gray-900 hover:text-red-600"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {!nuevaApp ? (
              <>
                <BotonArchivo id="vr-app" accept="image/png,image/jpeg,image/webp" onArchivo={(f) => setNuevaApp({ archivo: f, nombre: "" })} className={`${btnClass} mt-3 w-full`}>
                  Agregar una app real
                </BotonArchivo>
                <p className="mt-2 text-xs text-gray-500">Sube una captura de pantalla de la app, tomada desde el celular.</p>
              </>
            ) : (
              <form onSubmit={agregarApp} className="mt-3 grid gap-2">
                <label htmlFor="vr-app-nombre" className="text-xs text-gray-500">
                  Nombre de la app
                </label>
                <input id="vr-app-nombre" className={inputClass} required autoFocus maxLength={60} value={nuevaApp.nombre} onChange={(e) => setNuevaApp((n) => ({ ...n, nombre: e.target.value }))} />
                <div className="flex gap-2">
                  <button type="submit" className={btnPrimario} disabled={!!ocupado || !nuevaApp.nombre.trim()}>
                    Agregar
                  </button>
                  <button type="button" className={btnClass} onClick={() => setNuevaApp(null)}>
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="p-4">
            <h2 className="font-display text-sm font-semibold text-gray-900 mb-3">Recompensa</h2>
            <div className="grid grid-cols-2 gap-2">
              {numero("cantidad", "Gana", 1, 100000)}
              <div>
                <label htmlFor="vr-unidad" className="block text-xs text-gray-500 mb-1">
                  De qué
                </label>
                <select id="vr-unidad" className={inputClass} value={reward.unidad} onChange={(e) => cambiar({ unidad: e.target.value })}>
                  {RECOMPENSAS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              {app?.demo && numero("saldo", "Tenía antes", 0, 10000000)}
            </div>
          </section>

          <section className="p-4">
            <h2 className="font-display text-sm font-semibold text-gray-900">Capturas reales</h2>
            <p className="mt-1 mb-3 text-xs text-gray-500">
              Si tienes la captura del anuncio corriendo en la app, súbela en su paso. Con los 5 pasos reales se quita el aviso de simulación.
            </p>
            <ul className="flex flex-col gap-1.5">
              {PASOS_REWARD.map((p, i) => {
                const hay = !!t.piezas[`paso_${p.id}`];
                return (
                  <li key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-gray-700">
                      {i + 1}. {p.nombre}
                    </span>
                    {hay && (
                      <button type="button" className="text-gray-500 hover:text-red-600" onClick={() => quitarPaso(p)}>
                        Quitar
                      </button>
                    )}
                    <BotonArchivo id={`vr-paso-${p.id}`} accept="image/png,image/jpeg,image/webp" disabled={!!ocupado} onArchivo={(f) => subirPaso(p, f)} className={`${btnClass} !px-2 !py-1 !text-xs`}>
                      {hay ? "Cambiar" : "Subir"}
                    </BotonArchivo>
                  </li>
                );
              })}
            </ul>
          </section>
        </Card>

        <Card className="overflow-hidden min-w-0" hover={false}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2.5">
            <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200" role="tablist">
              {VISTAS.map(([v, l, completo]) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={vista === v}
                  aria-label={completo ? `Pantalla ${l}: ${completo}` : undefined}
                  title={completo}
                  onClick={() => setVista(v)}
                  className={`px-3 py-1.5 text-sm whitespace-nowrap ${vista === v ? "bg-gray-100 text-gray-900 shadow-[inset_0_-2px_0_var(--color-brand-magenta)]" : "text-gray-500 hover:text-gray-900"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <span className="flex-1" />
            <span className={`label-mono !text-[11px] rounded border px-1.5 py-0.5 ${simulacion ? "border-semaphore-orange/50 text-semaphore-orange" : "border-green-600/40 text-green-600"}`}>
              {simulacion ? "Simulación" : "Capturas reales"}
            </span>
          </div>
          <div className="relative flex items-center justify-center bg-ink-deep p-4 md:p-6 min-h-[360px]">
            {!artListo && !error && <Spinner />}
            <canvas
              ref={canvasRef}
              role="img"
              aria-label="Vista previa del recorrido de Video Reward"
              className={`h-auto rounded ${artListo ? "block" : "hidden"}`}
              style={{ maxWidth: "100%", maxHeight: vista === "lamina" || vista === "recorrido" ? undefined : 760 }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <span className="basis-full lg:basis-0 lg:flex-1 text-xs text-gray-500 min-w-0" aria-live="polite">
              {ocupado ||
                aviso ||
                (faltaVideo
                  ? "Sube el video para completar las pantallas 2 y 3."
                  : simulacion
                    ? "Las imágenes salen con el aviso «Simulación del formato»: muestran cómo se ve el anuncio, no son prueba de que salió."
                    : "Las 5 pantallas son capturas reales de la app.")}
            </span>
            <button type="button" className={btnClass} disabled={!listo} onClick={() => descargar([vista])}>
              Descargar PNG
            </button>
            <button type="button" className={btnPrimario} disabled={!listo} onClick={() => descargar(["lamina", "recorrido"])}>
              Descargar lámina y recorrido
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
