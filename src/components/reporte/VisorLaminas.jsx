import { useCallback, useEffect, useState } from "react";

// Visor a pantalla completa de las láminas de un reporte final (borrador en
// Admin > Reportes Finales, o el publicado en la campaña del cliente).
// `urlLamina(i)` devuelve la URL de la lámina i (1..total).
export default function VisorLaminas({ total, urlLamina, inicial = 1, titulo, onCerrar, acciones }) {
  const [i, setI] = useState(inicial);
  const ir = useCallback((d) => setI((x) => Math.min(total, Math.max(1, x + d))), [total]);

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === "Escape") onCerrar();
      else if (e.key === "ArrowRight" || e.key === " ") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", tecla);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.body.style.overflow = overflow;
    };
  }, [ir, onCerrar]);

  // Precarga la siguiente para que pasar de lámina no parpadee.
  useEffect(() => {
    if (i < total) new Image().src = urlLamina(i + 1);
  }, [i, total, urlLamina]);

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="flex items-center gap-3 px-4 py-3 text-white">
        <p className="text-sm font-medium truncate flex-1">{titulo}</p>
        <span className="font-mono text-xs text-white/60 tabular-nums">
          {i} / {total}
        </span>
        {acciones}
        <button type="button" onClick={onCerrar} className="rounded-md px-3 py-1.5 text-sm bg-white/10 hover:bg-white/20">
          Cerrar ✕
        </button>
      </div>
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-14 pb-6">
        <img src={urlLamina(i)} alt={`Lámina ${i}`} className="max-h-full max-w-full object-contain rounded shadow-2xl" />
        <button
          type="button"
          onClick={() => ir(-1)}
          disabled={i === 1}
          aria-label="Lámina anterior"
          className="absolute left-3 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/10 text-white text-xl hover:bg-white/20 disabled:opacity-20"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => ir(1)}
          disabled={i === total}
          aria-label="Lámina siguiente"
          className="absolute right-3 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/10 text-white text-xl hover:bg-white/20 disabled:opacity-20"
        >
          ›
        </button>
      </div>
    </div>
  );
}

export const numLamina = (i) => `l-${String(i).padStart(2, "0")}.jpg`;
