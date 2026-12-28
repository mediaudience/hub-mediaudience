import { useEffect, useState } from "react";
import { FORMATOS_TESTIGO, TAG_MAX_CARACTERES, tamanoDeTag } from "../../../../shared/previewTestigos";
import { API, apiFetch, btnClass, btnPrimario, inputClass } from "./comunes";

// Creatividades que llegan como tag (script o iframe): se pega el código, el
// servidor lo abre y le saca fotos en varios segundos, y Raiza elige cuál
// queda como creatividad. Desde ahí funciona igual que una imagen subida.
export default function CreativosTag({ testigo, antes, onCambio, onTags, onError, soloLista = false }) {
  const [abierto, setAbierto] = useState(false);
  const [tag, setTag] = useState("");
  const [nombre, setNombre] = useState("");
  const [tamano, setTamano] = useState("");
  const [enviando, setEnviando] = useState(false);
  const detectado = tamanoDeTag(tag);
  const elegido = tamano || (detectado ? `${detectado.ancho}x${detectado.alto}` : "");
  const base = `${API}/${testigo.id}/tags`;

  const cargando = testigo.tags.some((g) => g.estado === "cargando");
  useEffect(() => {
    if (!cargando) return undefined;
    let vivo = true;
    const timer = setInterval(async () => {
      try {
        // Solo se traen los tags: el resto puede estar editándose ahora mismo.
        const r = await apiFetch(`${API}/${testigo.id}`);
        if (vivo) onTags(r.testigo.tags, r.testigo);
      } catch {
        // Se reintenta en la próxima vuelta.
      }
    }, 2500);
    return () => {
      vivo = false;
      clearInterval(timer);
    };
  }, [cargando, testigo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pedir(ruta, opciones) {
    try {
      await antes();
      const r = await apiFetch(`${base}${ruta}`, opciones);
      onCambio(r.testigo);
      return true;
    } catch (err) {
      onError(err.message);
      return false;
    }
  }

  async function elegir(g, n) {
    try {
      await antes();
      const r = await apiFetch(`${base}/${g.id}/elegir`, { method: "POST", body: JSON.stringify({ cuadro: n }) });
      const nuevo = r.testigo.tags.find((x) => x.id === g.id)?.creativo_id;
      const puesta = Object.values(r.testigo.asignaciones).includes(nuevo);
      onCambio(r.testigo, puesta ? "Creatividad lista y colocada en su espacio." : "Creatividad lista. Elígela en el espacio donde va.");
    } catch (err) {
      onError(err.message);
    }
  }

  async function enviar(e) {
    e.preventDefault();
    setEnviando(true);
    onError("");
    const [ancho, alto] = elegido.split("x").map(Number);
    const ok = await pedir("", { method: "POST", body: JSON.stringify({ tag, nombre, ancho, alto }) });
    setEnviando(false);
    if (!ok) return;
    setTag("");
    setNombre("");
    setTamano("");
    setAbierto(false);
  }

  return (
    <div className="mt-2">
      {!soloLista && !abierto && (
        <button type="button" className={`${btnClass} w-full`} onClick={() => setAbierto(true)}>
          Pegar un tag
        </button>
      )}
      {abierto && (
        <form onSubmit={enviar} className="grid gap-2 rounded-lg border border-slate-200 p-3">
          <div>
            <label htmlFor="pt-tag" className="block text-xs text-gray-500 mb-1">
              Código del tag
            </label>
            <textarea
              id="pt-tag"
              className={`${inputClass} font-mono !text-xs`}
              rows={6}
              required
              autoFocus
              spellCheck={false}
              maxLength={TAG_MAX_CARACTERES}
              placeholder={'<script src="https://…"></script>'}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pt-tag-tamano" className="block text-xs text-gray-500 mb-1">
                Tamaño
              </label>
              <select id="pt-tag-tamano" className={inputClass} required value={elegido} onChange={(e) => setTamano(e.target.value)}>
                <option value="">Elige</option>
                {FORMATOS_TESTIGO.map((f) => (
                  <option key={`${f.ancho}x${f.alto}`} value={`${f.ancho}x${f.alto}`}>
                    {f.ancho}×{f.alto}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pt-tag-nombre" className="block text-xs text-gray-500 mb-1">
                Nombre (opcional)
              </label>
              <input id="pt-tag-nombre" className={inputClass} maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-gray-500">El tag se abre una sola vez y sin hacer clic. Esa carga puede contar como una impresión en la plataforma.</p>
          <div className="flex gap-2">
            <button type="submit" className={btnPrimario} disabled={enviando || !tag.trim() || !elegido}>
              {enviando ? "Enviando…" : "Cargar tag"}
            </button>
            <button type="button" className={btnClass} onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {testigo.tags.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {testigo.tags.map((g) => (
            <li key={g.id} className="rounded-lg border border-line bg-gray-50 p-2.5">
              <div className="flex items-center gap-2">
                <span className="label-mono !text-[11px] rounded border border-brand-magenta/40 text-brand-magenta px-1.5 py-0.5">Tag</span>
                <span className="min-w-0 flex-1 truncate text-xs text-gray-900" title={g.nombre}>
                  {g.nombre}
                </span>
                <span className="font-mono text-[11.5px] text-gray-500">
                  {g.ancho}×{g.alto}
                </span>
              </div>
              {g.estado === "cargando" && (
                <p className="mt-2 text-xs text-brand-magenta" role="status">
                  {testigo.estado === "capturando"
                    ? "En espera: se abre apenas termine la captura del sitio."
                    : "Abriendo el tag y sacando fotos. Tarda unos 20 segundos…"}
                </p>
              )}
              {g.estado === "error" && <p className="mt-2 text-xs text-semaphore-orange">{g.error}</p>}
              {g.estado === "listo" && (
                <>
                  <p className="mt-2 mb-1.5 text-xs text-gray-500">
                    {g.creativo_id ? "Puedes cambiar el momento cuando quieras." : "Elige el momento que mejor se ve:"}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {g.cuadros.map((c) => {
                      const activo = !!g.creativo_id && g.cuadro === c.n;
                      return (
                        <button
                          key={c.n}
                          type="button"
                          aria-pressed={activo}
                          aria-label={`Usar la foto del segundo ${c.segundo}`}
                          disabled={c.vacio}
                          onClick={() => elegir(g, c.n)}
                          className={`rounded border p-1 text-center disabled:opacity-40 ${
                            activo ? "border-brand-magenta bg-brand-magenta/10" : "border-line hover:border-brand-magenta"
                          }`}
                        >
                          <span className="flex h-14 items-center justify-center overflow-hidden rounded bg-ink-deep">
                            <img
                              src={`${base}/${g.id}/cuadros/${c.n}?v=${encodeURIComponent(g.v || "")}`}
                              alt=""
                              className="max-h-full max-w-full object-contain"
                            />
                          </span>
                          <span className={`text-[11.5px] ${activo ? "text-brand-magenta" : "text-gray-500"}`}>{c.vacio ? "vacío" : `${c.segundo} s`}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {g.estado !== "cargando" && (
                <div className="mt-2 flex gap-3 text-[12px]">
                  <button
                    type="button"
                    className="text-gray-500 hover:text-brand-magenta"
                    title="Vuelve a abrir el tag. Puede contar otra impresión."
                    onClick={() => pedir(`/${g.id}/recargar`, { method: "POST" })}
                  >
                    Volver a cargar
                  </button>
                  {!soloLista && (
                    <button type="button" className="text-gray-500 hover:text-red-600" onClick={() => pedir(`/${g.id}`, { method: "DELETE" })}>
                      Quitar tag
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
