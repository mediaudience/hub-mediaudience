import { useMemo } from "react";
import { formatNumber, formatCurrency } from "../../utils/format";
import KpiTarjeta from "./KpiTarjeta";
import BarrasDiarias from "./BarrasDiarias";
import { COLORES_PIEZA, analizar, cascada, diaSemana, fechaCorta, fmtPct, nombreMotivo, pct } from "./util";

const urlHub = (h, vista) => `/api/canal/testigos-hub/${h.id}/${vista}?v=${encodeURIComponent(h.v || "")}`;

function Bloque({ titulo, sub, children, className = "", i = 0, accion }) {
  return (
    <section className={`rep-entra bg-surface border border-line rounded-md p-5 ${className}`} style={cascada(i, 0.25)}>
      {(titulo || accion) && (
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            {titulo && <h3 className="font-display text-[18px] font-medium text-gray-900">{titulo}</h3>}
            {sub && <p className="text-[13.5px] text-gray-500 mt-0.5">{sub}</p>}
          </div>
          {accion}
        </div>
      )}
      {children}
    </section>
  );
}

// Pestaña Resumen de UNA campaña (o del conjunto filtrado): KPIs que cuentan,
// lectura rápida armada con los datos, barras por día por pieza, rendimiento
// por pieza, testigos publicados y tabla resumen. Se adapta a lo que trae el
// servicio: con clics usa CTR, sin clics pero con vistas usa VTR, y si no,
// solo impresiones.
export default function ResumenCampana({ filas, testigos, metricas, onIrA, prefiereVistas = false }) {
  const a = useMemo(() => analizar(filas), [filas]);
  const { total, dias, formatos } = a;
  // En servicios de video (YouTube, CTV-OTT) manda Vistas/VTR aunque haya
  // clics; los clics pasan a la 4ª tarjeta.
  const conClics = metricas.clics && !(prefiereVistas && metricas.vistas);
  const conVistas = !conClics && metricas.vistas;
  const clicsAparte = !conClics && metricas.clics;
  const k = conClics ? "cli" : conVistas ? "vis" : "imp";
  const nombreK = conClics ? "Clics" : conVistas ? "Vistas" : "Impresiones";
  const nombreTasa = conClics ? "CTR" : "VTR";
  const tasa = (x) => pct(x[k], x.imp);
  const tasaTotal = tasa(total);
  const nd = dias.length || 1;

  const picoDia = dias.reduce((m, d) => (d[k] > (m?.[k] ?? -1) ? d : m), null);
  const tasasDia = dias.filter((d) => d.imp > 0).map(tasa);
  const formatosConDatos = formatos.filter((f) => f.imp > 0);
  const mejor = formatosConDatos.length > 1 && k !== "imp" ? [...formatosConDatos].sort((x, y) => tasa(y) - tasa(x))[0] : null;
  const principal = formatosConDatos[0];
  const resto = mejor ? formatosConDatos.filter((f) => f !== mejor) : [];
  const tasaResto = resto.length ? pct(resto.reduce((s, f) => s + f[k], 0), resto.reduce((s, f) => s + f.imp, 0)) : 0;

  // ---------- Lectura rápida (máx. 3 frases, solo las que aplican)
  const lectura = [];
  if (dias.length >= 3) {
    const imps = dias.map((d) => d.imp);
    const mn = Math.min(...imps);
    const mx = Math.max(...imps);
    lectura.push({
      t: mx <= mn * 1.6 ? "Entrega pareja." : "Entrega con picos.",
      c: `Entre ${formatNumber(mn)} y ${formatNumber(mx)} impresiones por día en los ${dias.length} días.`,
    });
  }
  if (mejor && principal && mejor !== principal) {
    lectura.push({
      t: `${mejor.nombre} rinde más.`,
      c: `Con el ${Math.round(pct(mejor.imp, total.imp))}% de las impresiones trajo el ${Math.round(pct(mejor[k], total[k]))}% de los ${nombreK.toLowerCase()}.`,
    });
  }
  if (principal && formatosConDatos.length > 1) {
    lectura.push({
      t: `${principal.nombre} da el alcance.`,
      c: `Aportó el ${Math.round(pct(principal.imp, total.imp))}% de las impresiones (${formatNumber(principal.imp)})${k !== "imp" ? ` con ${nombreTasa} de ${fmtPct(tasa(principal))}` : ""}.`,
    });
  }
  if (picoDia && k !== "imp" && lectura.length < 3) {
    lectura.push({
      t: "Mejor día.",
      c: `El ${diaSemana(picoDia.fecha)} ${fechaCorta(picoDia.fecha)} con ${formatNumber(picoDia[k])} ${nombreK.toLowerCase()} (${nombreTasa} ${fmtPct(tasa(picoDia))}).`,
    });
  }
  if (conVistas && total.q100 > 0 && lectura.length < 3) {
    lectura.push({ t: "Video completo.", c: `${formatNumber(total.q100)} personas vieron el anuncio hasta el final.` });
  }

  // ---------- Testigos publicados por Raiza (Preview Testigos) o link a Drive
  const hub = testigos.flatMap((t) => t.hub ?? []);
  // Los dos orígenes conviven (2026-12-17, pedido de Raiza/Jose): capturas
  // del hub Y todos los links del Sheet (uno por motivo/formato), sin que
  // uno oculte al otro.
  const linksDrive = [];
  for (const t of testigos) {
    const link = String(t.link ?? "").trim();
    if (!/^https?:\/\//i.test(link) || linksDrive.some((l) => l.link === link)) continue;
    linksDrive.push({ link, nombre: t.motivo ? nombreMotivo(t.motivo) : t.formato || "Testigos" });
  }

  // ---------- 4ª tarjeta
  let cuarta = null;
  if (clicsAparte) {
    cuarta = <KpiTarjeta i={3} etiqueta="Clics" valor={total.cli} formato={formatNumber} nota={`CTR de ${fmtPct(pct(total.cli, total.imp))}`} serie={dias.map((d) => d.cli)} color="#68D7A1" />;
  } else if (mejor) {
    const maxT = Math.max(...formatosConDatos.map(tasa));
    cuarta = (
      <KpiTarjeta
        i={3}
        acento
        etiqueta="Mejor pieza"
        valor={mejor.nombre}
        nota={`${nombreTasa} ${fmtPct(tasa(mejor))}${tasaResto > 0 ? `: ${(tasa(mejor) / tasaResto).toFixed(1)} veces el resto` : ""}`}
      >
        <div className="mt-auto flex items-end gap-1.5 h-9">
          {formatosConDatos.slice(0, 5).map((f) => (
            <span
              key={f.nombre}
              title={`${f.nombre}: ${fmtPct(tasa(f))}`}
              className="rep-crece flex-1 rounded-sm"
              style={{ height: `${Math.max(12, (tasa(f) / maxT) * 100)}%`, background: COLORES_PIEZA[formatos.indexOf(f) % COLORES_PIEZA.length] }}
            />
          ))}
        </div>
      </KpiTarjeta>
    );
  } else if (metricas.inversion) {
    cuarta = <KpiTarjeta i={3} etiqueta="Inversión" valor={total.inv} formato={formatCurrency} nota={`${formatCurrency(total.inv / nd)} por día en promedio`} />;
  } else if (metricas.alcance) {
    cuarta = <KpiTarjeta i={3} etiqueta="Alcance" valor={total.alc} formato={formatNumber} nota={total.alc > 0 ? `frecuencia de ${(total.imp / total.alc).toFixed(2)}` : null} />;
  } else {
    cuarta = <KpiTarjeta i={3} etiqueta="Días al aire" valor={dias.length} formato={(v) => formatNumber(v)} nota={dias.length ? `del ${fechaCorta(dias[0].fecha)} al ${fechaCorta(dias[dias.length - 1].fecha)}` : null} />;
  }

  const maxTasaPieza = Math.max(...formatosConDatos.map(tasa), 0.0001);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiTarjeta
          i={0}
          etiqueta="Impresiones"
          valor={total.imp}
          formato={formatNumber}
          nota={`${formatNumber(total.imp / nd)} por día en promedio`}
          serie={dias.map((d) => d.imp)}
        />
        {k !== "imp" ? (
          <KpiTarjeta
            i={1}
            etiqueta={nombreK}
            valor={total[k]}
            formato={formatNumber}
            nota={`${formatNumber(total[k] / nd)} por día${picoDia ? ` · pico de ${formatNumber(picoDia[k])} el ${diaSemana(picoDia.fecha)} ${fechaCorta(picoDia.fecha)}` : ""}`}
            serie={dias.map((d) => d[k])}
            color="#68D7A1"
          />
        ) : metricas.inversion ? (
          <KpiTarjeta i={1} etiqueta="Inversión" valor={total.inv} formato={formatCurrency} nota={`${formatCurrency(total.inv / nd)} por día`} serie={dias.map((d) => d.inv)} />
        ) : (
          <KpiTarjeta i={1} etiqueta="Días al aire" valor={dias.length} formato={(v) => formatNumber(v)} />
        )}
        {k !== "imp" ? (
          <KpiTarjeta
            i={2}
            etiqueta={nombreTasa}
            valor={tasaTotal}
            formato={(v) => fmtPct(v)}
            nota={tasasDia.length > 1 ? `entre ${fmtPct(Math.min(...tasasDia))} y ${fmtPct(Math.max(...tasasDia))} según el día` : null}
            serie={dias.filter((d) => d.imp > 0).map(tasa)}
          />
        ) : metricas.alcance ? (
          <KpiTarjeta i={2} etiqueta="Alcance" valor={total.alc} formato={formatNumber} />
        ) : (
          <KpiTarjeta i={2} etiqueta="Piezas" valor={formatosConDatos.length} formato={(v) => formatNumber(v)} nota={formatosConDatos.map((f) => f.nombre).join(" · ")} />
        )}
        {cuarta}
      </div>

      {lectura.length > 0 && (
        <section className="rep-entra bg-surface border border-brand-purple/30 rounded-md p-5 grid grid-cols-1 lg:grid-cols-[180px_repeat(3,minmax(0,1fr))] gap-5" style={cascada(0, 0.3)}>
          <div>
            <p className="label-mono text-[11.5px] text-brand-purple">Lectura rápida</p>
            <p className="text-[12.5px] text-gray-500 mt-1">Se arma sola con los datos de la campaña</p>
          </div>
          {lectura.slice(0, 3).map((l) => (
            <p key={l.t} className="text-[15px] leading-relaxed text-gray-700">
              <strong className="text-gray-900 font-semibold">{l.t}</strong> {l.c}
            </p>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
        <Bloque
          i={1}
          titulo={`${nombreK} por día`}
          sub={formatos.length > 1 ? "Cuánto aporta cada pieza, día a día" : null}
          accion={
            formatos.length > 1 && (
              <div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-[12.5px] text-gray-500">
                {formatos.map((f, i) => (
                  <span key={f.nombre} className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORES_PIEZA[i % COLORES_PIEZA.length] }} />
                    {f.nombre}
                  </span>
                ))}
              </div>
            )
          }
        >
          <BarrasDiarias dias={dias} formatos={formatos} metrica={k} etiquetaMetrica={nombreK} />
          {onIrA && (
            <button type="button" onClick={() => onIrA("detalle")} className="mt-2 text-[14px] text-brand-purple hover:underline">
              Ver detalle diario ›
            </button>
          )}
        </Bloque>

        <div className="flex flex-col gap-4">
          {k !== "imp" && formatosConDatos.length > 1 && (
            <Bloque i={2} titulo={`${nombreTasa} por pieza`} sub={`La raya blanca es el promedio de la campaña (${fmtPct(tasaTotal)})`}>
              <div className="flex flex-col gap-4">
                {formatosConDatos.map((f) => {
                  const col = COLORES_PIEZA[formatos.indexOf(f) % COLORES_PIEZA.length];
                  return (
                    <div key={f.nombre}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex items-center gap-2 text-[14.5px] text-gray-900 font-medium">
                          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: col }} />
                          {f.nombre}
                        </span>
                        <span className="font-display text-[20px] font-medium text-gray-900 tabular-nums">{fmtPct(tasa(f))}</span>
                      </div>
                      <div className="relative mt-2 h-2 rounded bg-surface-2">
                        <div className="rep-crece-x absolute inset-y-0 left-0 rounded" style={{ width: `${(tasa(f) / maxTasaPieza) * 100}%`, background: col }} />
                        <div className="absolute -top-1 -bottom-1 w-[2px] bg-gray-900" style={{ left: `${(tasaTotal / maxTasaPieza) * 100}%` }} />
                      </div>
                      <p className="mt-1.5 font-mono text-[12px] text-gray-400">
                        {formatNumber(f.imp)} imp · {formatNumber(f[k])} {nombreK.toLowerCase()} · {Math.round(pct(f.imp, total.imp))}% del alcance
                      </p>
                    </div>
                  );
                })}
              </div>
            </Bloque>
          )}

          {(hub.length > 0 || linksDrive.length > 0) && (
            <Bloque
              i={3}
              titulo="Testigos"
              sub={
                [
                  hub.length ? `${hub.length} ${hub.length === 1 ? "medio" : "medios"} con captura en el hub` : null,
                  linksDrive.length ? `${linksDrive.length} ${linksDrive.length === 1 ? "carpeta" : "carpetas"} en Drive` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              }
              accion={
                onIrA && (
                  <button type="button" onClick={() => onIrA("testigo")} className="text-[14px] text-brand-purple hover:underline whitespace-nowrap">
                    Ver todos ›
                  </button>
                )
              }
            >
              {hub.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {hub.slice(0, 4).map((h) => {
                    const vista = h.vistas.includes("lamina") ? "lamina" : h.vistas.includes("miniatura") ? "miniatura" : h.vistas[0];
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => onIrA?.("testigo")}
                        className="group text-left rounded-md border border-line overflow-hidden bg-ink-deep transition-transform hover:-translate-y-1 hover:border-brand-purple/60"
                      >
                        <img src={urlHub(h, vista)} alt={`Testigo en ${h.medio}`} loading="lazy" className="block aspect-video w-full object-cover" />
                        <span className="block px-2.5 py-1.5 text-[13px] text-gray-700 truncate">{h.medio}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {linksDrive.length > 0 && (
                <div className={`flex flex-col gap-2 ${hub.length ? "mt-4 pt-4 border-t border-line" : ""}`}>
                  {linksDrive.map((l) => (
                    <a
                      key={l.link}
                      href={l.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 h-10 rounded-md border border-line px-4 text-[14px] text-gray-900 hover:border-brand-purple"
                    >
                      <span className="truncate">{linksDrive.length > 1 ? l.nombre : "Ver testigos en Drive"}</span>
                      <span className="shrink-0 text-brand-purple">Drive ↗</span>
                    </a>
                  ))}
                </div>
              )}
            </Bloque>
          )}
        </div>
      </div>

      {formatosConDatos.length > 0 && (
        <Bloque i={4} titulo="Resumen por pieza" className="overflow-hidden">
          <div className="overflow-x-auto -mx-5 -mb-5">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="bg-surface-2 text-gray-500 text-left label-mono">
                  <th className="px-5 py-3 font-semibold">Pieza</th>
                  <th className="px-5 py-3 font-semibold text-right">Impresiones</th>
                  <th className="px-5 py-3 font-semibold text-right">% del total</th>
                  {k !== "imp" && <th className="px-5 py-3 font-semibold text-right">{nombreK}</th>}
                  {k !== "imp" && <th className="px-5 py-3 font-semibold text-right">{nombreTasa}</th>}
                  {metricas.inversion && <th className="px-5 py-3 font-semibold text-right">Inversión</th>}
                </tr>
              </thead>
              <tbody>
                {formatosConDatos.map((f) => (
                  <tr key={f.nombre} className="border-t border-line hover:bg-brand-purple/5">
                    <td className="px-5 py-3 text-gray-900">
                      <span className="inline-flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORES_PIEZA[formatos.indexOf(f) % COLORES_PIEZA.length] }} />
                        {f.nombre}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-gray-800">{formatNumber(f.imp)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-gray-500">{fmtPct(pct(f.imp, total.imp), 1)}</td>
                    {k !== "imp" && <td className="px-5 py-3 text-right tabular-nums text-gray-800">{formatNumber(f[k])}</td>}
                    {k !== "imp" && <td className="px-5 py-3 text-right tabular-nums text-gray-800">{fmtPct(tasa(f))}</td>}
                    {metricas.inversion && <td className="px-5 py-3 text-right tabular-nums text-gray-800">{formatCurrency(f.inv)}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface-2 font-semibold text-gray-900">
                  <td className="px-5 py-3">Total</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatNumber(total.imp)}</td>
                  <td className="px-5 py-3 text-right tabular-nums">100%</td>
                  {k !== "imp" && <td className="px-5 py-3 text-right tabular-nums">{formatNumber(total[k])}</td>}
                  {k !== "imp" && <td className="px-5 py-3 text-right tabular-nums">{fmtPct(tasaTotal)}</td>}
                  {metricas.inversion && <td className="px-5 py-3 text-right tabular-nums">{formatCurrency(total.inv)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </Bloque>
      )}
    </div>
  );
}
