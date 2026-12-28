import { useState } from "react";
import { cabeEn, dispositivoPara, lugaresPara } from "../../../../shared/previewTestigos";
import { API, btnClass, btnPrimario } from "./comunes";
import CreativosTag from "./CreativosTag";
import PiezaCampos, { PIEZA_VACIA, piezaLista, tamanoDePieza } from "./Pieza";

const NOMBRE_DEV = { desktop: "Computadora", mobile: "Celular" };
const medida = (w, h) => `${w}×${h}`;

export function SelectorDispositivo({ valor, onChange, ancho = 0, disabled = false }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden" role="radiogroup" aria-label="Dispositivo">
      {["desktop", "mobile"].map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={valor === d}
          disabled={disabled || !cabeEn(d, ancho)}
          title={cabeEn(d, ancho) ? undefined : "Ese tamaño no entra en la pantalla del celular"}
          onClick={() => onChange(d)}
          className={`px-3 py-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed ${
            valor === d ? "bg-gray-100 text-gray-900 shadow-[inset_0_-2px_0_var(--color-brand-magenta)]" : "text-gray-500 hover:text-gray-900"
          }`}
        >
          {NOMBRE_DEV[d]}
        </button>
      ))}
    </div>
  );
}

// Otra pieza en el mismo sitio, con la captura que ya está hecha.
export function OtraPieza({ t, enviando, onCrear, onCerrar }) {
  const [pieza, setPieza] = useState(PIEZA_VACIA);
  const [elegido, setElegido] = useState("");
  const tamano = tamanoDePieza(pieza);
  const [w, h] = tamano ? tamano.split("x").map(Number) : [0, 0];
  // Se propone el dispositivo donde el sitio sí tiene ese tamaño.
  const conLugar = tamano ? ["desktop", "mobile"].filter((d) => cabeEn(d, w) && lugaresPara(t[d], w, h).length) : [];
  const natural = tamano ? dispositivoPara(w, h) : t.opciones.dispositivo;
  const sugerido = conLugar.length && !conLugar.includes(natural) ? conLugar[0] : natural;
  const dev = elegido && cabeEn(elegido, w) ? elegido : sugerido;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onCrear(pieza, dev);
      }}
    >
      <p className="text-xs text-gray-500">Se crea un testigo aparte, en la misma campaña y con esta misma captura. No hay que esperar otra vez.</p>
      <PiezaCampos idBase="pt-otra-pieza" valor={pieza} onChange={setPieza} />
      <SelectorDispositivo valor={dev} onChange={setElegido} ancho={w} />
      {tamano && !conLugar.includes(dev) && (
        <p className="text-xs text-semaphore-orange">
          Este sitio no tiene un espacio de {medida(w, h)} en {NOMBRE_DEV[dev].toLowerCase()}. Puedes crearlo igual y ubicar el banner a mano.
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btnPrimario} disabled={enviando || !piezaLista(pieza)}>
          {enviando ? "Creando…" : "Crear testigo"}
        </button>
        <button type="button" className={btnClass} onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

// Panel izquierdo del editor cuando el testigo lleva un solo banner.
export default function PanelUnico({ t, dev, enviando, antes, onPieza, onTestigo, onError, onLugar, onDispositivo, onAMano }) {
  const [cambiando, setCambiando] = useState(false);
  const [nueva, setNueva] = useState(PIEZA_VACIA);
  const c = t.creativos.at(-1);
  const meta = t[dev];
  const lugares = c ? lugaresPara(meta, c.ancho, c.alto) : [];
  const puesto = meta?.espacios.find((e) => c && t.asignaciones[e.id] === c.id);
  const actual = lugares.findIndex((e) => e.id === puesto?.id);
  const otroDev = dev === "desktop" ? "mobile" : "desktop";
  const enOtro = c && cabeEn(otroDev, c.ancho) ? lugaresPara(t[otroDev], c.ancho, c.alto).length : 0;
  const listo = t.estado === "listo";
  const verForm = cambiando || (!c && t.tags.length === 0);

  return (
    <>
      <section className="p-4">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="font-display text-sm font-semibold text-gray-900">Pieza</h2>
          {c && <span className="font-mono text-xs text-gray-500">{medida(c.ancho, c.alto)}</span>}
        </div>
        {c && (
          <div className="rounded-lg border border-line bg-gray-50 p-2">
            <div className="flex h-24 items-center justify-center overflow-hidden rounded bg-ink-deep">
              <img src={`${API}/${t.id}/creativos/${c.id}`} alt="" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="mt-1.5 truncate text-xs text-gray-900" title={c.nombre}>
              {c.nombre}
            </div>
          </div>
        )}
        <CreativosTag
          soloLista
          testigo={t}
          antes={antes}
          onCambio={(nuevo) => onTestigo(nuevo)}
          onTags={(_, completo) => onTestigo(completo)}
          onError={onError}
        />
        {verForm ? (
          <form
            className="mt-3 grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await onPieza(nueva)) {
                setNueva(PIEZA_VACIA);
                setCambiando(false);
              }
            }}
          >
            <PiezaCampos idBase="pt-pieza" valor={nueva} onChange={setNueva} />
            <div className="flex gap-2">
              <button type="submit" className={btnPrimario} disabled={enviando || !piezaLista(nueva)}>
                {enviando ? "Subiendo…" : "Usar esta pieza"}
              </button>
              {cambiando && (
                <button type="button" className={btnClass} onClick={() => setCambiando(false)}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
        ) : (
          <button type="button" className={`${btnClass} mt-2 w-full`} onClick={() => setCambiando(true)}>
            Cambiar la pieza
          </button>
        )}
      </section>

      <section className="p-4">
        <h2 className="font-display text-sm font-semibold text-gray-900 mb-3">Lugar en el sitio</h2>
        <SelectorDispositivo valor={dev} onChange={onDispositivo} ancho={c?.ancho} disabled={!listo} />
        <div className="mt-3 grid gap-2" aria-live="polite">
          {!listo && <p className="text-xs text-gray-500">Aparece cuando termina la captura.</p>}
          {listo && !c && <p className="text-xs text-gray-500">Falta la pieza para buscarle un lugar.</p>}
          {listo && c && lugares.length > 0 && (
            <>
              <p className="text-xs text-gray-600">
                {actual >= 0 ? `Lugar ${actual + 1} de ${lugares.length}` : "Ubicado a mano"}
                {actual >= 0 && puesto && lugares[actual].nivel === 2 && (
                  <span className="text-semaphore-orange"> · hay otro anuncio muy cerca</span>
                )}
              </p>
              <button
                type="button"
                className={`${btnClass} w-full`}
                disabled={lugares.length === 1 && actual === 0}
                onClick={() => onLugar(lugares[(actual + 1) % lugares.length])}
              >
                {actual >= 0 ? "Probar otro lugar" : "Volver a un espacio del sitio"}
              </button>
            </>
          )}
          {listo && c && lugares.length === 0 && (
            <p className="text-xs text-semaphore-orange">
              Este sitio no tiene un espacio de {medida(c.ancho, c.alto)} en {NOMBRE_DEV[dev].toLowerCase()}.
              {enOtro > 0 ? ` En ${NOMBRE_DEV[otroDev].toLowerCase()} sí tiene.` : " Prueba con otra nota u otro sitio."}
            </p>
          )}
          {listo && c && lugares.length === 0 && (
            <button type="button" className={`${btnClass} w-full`} disabled={!!puesto} onClick={onAMano}>
              {puesto ? "Ubicado a mano" : "Ubicarlo a mano"}
            </button>
          )}
          {listo && puesto && <p className="text-xs text-gray-500">También puedes arrastrar el banner en la vista previa.</p>}
        </div>
      </section>
    </>
  );
}
