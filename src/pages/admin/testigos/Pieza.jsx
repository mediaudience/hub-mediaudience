import { useState } from "react";
import { FORMATOS_TESTIGO, TAG_MAX_CARACTERES, TESTIGO_MAX_MB, formatoDeCreatividad, tamanoDeTag } from "../../../../shared/previewTestigos";
import { API, apiFetch, cargarImagen, inputClass } from "./comunes";

// La pieza de un testigo de un solo banner: una imagen o un tag, con su
// tamaño. La usan el formulario de testigo nuevo y el editor.

export const PIEZA_VACIA = { modo: "imagen", file: null, src: "", tag: "", tamano: "", error: "" };

const clave = (f) => `${f.ancho}x${f.alto}`;
const texto = (tamano) => tamano.replace("x", "×");

// "300x250" elegido o detectado; "" si todavía falta.
export function tamanoDePieza(p) {
  if (p.modo === "imagen") return p.file ? p.tamano : "";
  const d = tamanoDeTag(p.tag);
  return p.tamano || (d ? clave(d) : "");
}

export const piezaLista = (p) => (p.modo === "imagen" ? !!p.file : !!p.tag.trim()) && !!tamanoDePieza(p);

// Sube la pieza a un testigo ya creado.
export async function subirPieza(id, p) {
  if (p.modo === "tag") {
    const [ancho, alto] = tamanoDePieza(p).split("x").map(Number);
    return apiFetch(`${API}/${id}/tags`, { method: "POST", body: JSON.stringify({ tag: p.tag, ancho, alto }) });
  }
  return apiFetch(`${API}/${id}/creativos`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-Nombre-Archivo": encodeURIComponent(p.file.name) },
    body: p.file,
  });
}

async function leerImagen(file) {
  if (file.size > TESTIGO_MAX_MB * 1024 * 1024) return { error: `${file.name} supera ${TESTIGO_MAX_MB} MB.` };
  const src = URL.createObjectURL(file);
  const img = await cargarImagen(src).catch(() => null);
  const f = img && formatoDeCreatividad(img.naturalWidth, img.naturalHeight);
  if (f) return { file, src, tamano: clave(f) };
  URL.revokeObjectURL(src);
  if (!img) return { error: `${file.name} no es una imagen JPG, PNG, GIF o WebP.` };
  return {
    error: `${file.name} mide ${img.naturalWidth}×${img.naturalHeight} y no calza con ningún tamaño sin deformarse. Se aceptan ${FORMATOS_TESTIGO.map((x) => texto(clave(x))).join(", ")}.`,
  };
}

export default function PiezaCampos({ idBase, valor, onChange }) {
  const [sobre, setSobre] = useState(false);
  const tamano = tamanoDePieza(valor);
  const esImagen = valor.modo === "imagen";

  async function elegir(files) {
    const file = files[0];
    if (!file) return;
    const r = await leerImagen(file);
    if (valor.src) URL.revokeObjectURL(valor.src);
    onChange({ ...PIEZA_VACIA, tag: valor.tag, ...r, error: r.error || (files.length > 1 ? "Va una sola pieza por testigo: se tomó la primera." : "") });
  }

  return (
    <div className="grid gap-3">
      <div className="inline-flex justify-self-start rounded-lg border border-slate-200 overflow-hidden" role="radiogroup" aria-label="Tipo de pieza">
        {[
          ["imagen", "Subir imagen"],
          ["tag", "Pegar un tag"],
        ].map(([m, l]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={valor.modo === m}
            onClick={() => valor.modo !== m && onChange({ ...valor, modo: m, tamano: "", file: null, src: "", error: "" })}
            className={`px-3 py-1.5 text-sm ${valor.modo === m ? "bg-gray-100 text-gray-900 shadow-[inset_0_-2px_0_var(--color-brand-magenta)]" : "text-gray-500 hover:text-gray-900"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {esImagen ? (
        <label
          htmlFor={`${idBase}-file`}
          onDragOver={(e) => {
            e.preventDefault();
            setSobre(true);
          }}
          onDragLeave={() => setSobre(false)}
          onDrop={(e) => {
            e.preventDefault();
            setSobre(false);
            elegir(e.dataTransfer.files);
          }}
          className={`flex min-h-[88px] cursor-pointer items-center justify-center gap-4 rounded-lg border border-dashed px-3 py-3 text-center text-xs focus-within:ring-2 focus-within:ring-brand-magenta ${
            sobre ? "border-brand-magenta bg-brand-magenta/10" : "border-slate-300 hover:border-brand-magenta"
          }`}
        >
          {valor.file ? (
            <>
              <img src={valor.src} alt="" className="max-h-16 max-w-[160px] object-contain" />
              <span className="min-w-0 text-left">
                <span className="block truncate text-gray-900">{valor.file.name}</span>
                <span className="text-gray-500">Haz clic para cambiarla</span>
              </span>
            </>
          ) : (
            <span>
              <span className="text-gray-900 font-medium">Arrastra el banner aquí</span>
              <span className="text-gray-500"> o haz clic para elegirlo.</span>
              <br />
              <span className="text-gray-500">JPG, PNG, GIF o WebP · hasta {TESTIGO_MAX_MB} MB</span>
            </span>
          )}
          <input
            id={`${idBase}-file`}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="sr-only"
            onChange={(e) => {
              elegir([...e.target.files]);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <div>
          <label htmlFor={`${idBase}-tag`} className="block text-xs text-gray-500 mb-1">
            Código del tag
          </label>
          <textarea
            id={`${idBase}-tag`}
            className={`${inputClass} font-mono !text-xs`}
            rows={5}
            spellCheck={false}
            maxLength={TAG_MAX_CARACTERES}
            placeholder={'<script src="https://…"></script>'}
            value={valor.tag}
            onChange={(e) => onChange({ ...valor, tag: e.target.value })}
          />
          <p className="mt-1 text-xs text-gray-500">El tag se abre una sola vez y sin hacer clic. Esa carga puede contar como una impresión en la plataforma.</p>
        </div>
      )}

      {valor.error && (
        <p role="alert" className="text-xs text-semaphore-orange">
          {valor.error}
        </p>
      )}

      <div className="max-w-[260px]">
        <label htmlFor={`${idBase}-tamano`} className="block text-xs text-gray-500 mb-1">
          Tamaño
        </label>
        <select
          id={`${idBase}-tamano`}
          className={inputClass}
          disabled={esImagen && !valor.file}
          value={tamano}
          onChange={(e) => onChange({ ...valor, tamano: e.target.value })}
        >
          <option value="">{esImagen ? "Se detecta con la imagen" : "Elige el tamaño"}</option>
          {FORMATOS_TESTIGO.map((f) => (
            // Una imagen no se estira: solo queda habilitado el tamaño que calza.
            <option key={clave(f)} value={clave(f)} disabled={esImagen && clave(f) !== tamano}>
              {texto(clave(f))}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
