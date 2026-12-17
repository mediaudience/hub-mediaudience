import { useCountUp, cascada } from "./util";

function Sparkline({ valores, color = "#58B0FF" }) {
  if (!valores || valores.length < 2) return null;
  const max = Math.max(...valores);
  const min = Math.min(...valores);
  const rango = max - min || 1;
  const pts = valores
    .map((v, i) => `${((i / (valores.length - 1)) * 100).toFixed(2)},${(26 - ((v - min) / rango) * 22).toFixed(2)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="rep-revela w-full h-7 mt-auto" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// Tarjeta KPI del reporte: número grande que cuenta, nota de contexto y
// sparkline opcional. `formato` recibe el número animado y devuelve el texto.
export default function KpiTarjeta({ etiqueta, valor, formato, nota, serie, color, acento = false, i = 0, children }) {
  const animado = useCountUp(valor);
  return (
    <div
      className={`rep-entra bg-surface border rounded-md px-5 py-5 flex flex-col gap-2 min-h-[150px] transition-colors hover:border-brand-purple/40 ${
        acento ? "border-semaphore-green/40" : "border-line"
      }`}
      style={cascada(i, 0.05)}
    >
      <p className={`label-mono text-[11.5px] ${acento ? "text-semaphore-green" : "text-gray-500"}`}>{etiqueta}</p>
      <p className="font-display font-medium text-[34px] leading-none tracking-tight text-gray-900 tabular-nums">
        {Number.isFinite(valor) ? formato(animado) : valor}
      </p>
      {nota && <p className="text-[14px] text-gray-500 leading-snug">{nota}</p>}
      {children}
      {serie && <Sparkline valores={serie} color={color} />}
    </div>
  );
}
