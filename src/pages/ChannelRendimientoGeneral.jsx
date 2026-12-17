import { useEffect, useMemo, useState } from "react";
import GradientHeader from "../components/common/GradientHeader";
import Tabs from "../components/common/Tabs";
import DownloadButton from "../components/common/DownloadButton";
import KPICard from "../components/common/KPICard";
import MetricsTable from "../components/common/MetricsTable";
import TestigoTable from "../components/common/TestigoTable";
import GeoMap from "../components/common/GeoMap";
import GeoResumen from "../components/common/GeoResumen";
import EvolucionDiariaChart from "../components/common/EvolucionDiariaChart";
import PerformanceResumen from "../components/performance/PerformanceResumen";
import { formatNumber, formatCurrency, formatUSD } from "../utils/format";
import { downloadCSV } from "../utils/csv";
import { useClienteActivo } from "../context/ClienteActivoContext";
import { useParams } from "react-router-dom";
import ResumenCampana from "../components/reporte/ResumenCampana";
import ListaCampanas, { resumirCampanas } from "../components/reporte/ListaCampanas";
import CabeceraCampana from "../components/reporte/CabeceraCampana";
import TablaDiaria from "../components/reporte/TablaDiaria";
import EmbudoVistas from "../components/reporte/EmbudoVistas";
import MapaProvincias, { usePaisDeProvincias } from "../components/reporte/MapaProvincias";
import { metricasDisponibles, estadoFinLocal } from "../components/reporte/util";
import ReporteFinalCampana from "../components/reporte/ReporteFinalCampana";
import MotivosCampana from "../components/reporte/MotivosCampana";
import { useAuth } from "../context/AuthContext";

const NOMBRE_SERVICIO = {
  programatico: "Programático",
  youtube: "YouTube",
  "push-notification": "Push Notification",
  "ctv-ott": "CTV-OTT",
  tiktok: "TikTok",
  performance: "Performance",
};

const SIN_FILAS = [];

// `fecha` ya viene normalizada a "YYYY-MM-DD" desde el sync (parseFechaEs en
// scripts/syncSheets.js), así que la comparación de string alcanza.
function diaISO(day) {
  if (!day) return null;
  return `${day.year}-${String(day.month + 1).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
}

function dentroDelPeriodo(fecha, periodo) {
  if (!periodo || !fecha) return true;
  if (periodo.inicio && fecha < periodo.inicio) return false;
  if (periodo.fin && fecha > periodo.fin) return false;
  return true;
}

const KPI_FORMATTERS = {
  numero: formatNumber,
  moneda: formatCurrency,
  usd: formatUSD,
  porcentaje: (v) => `${(v ?? 0).toFixed(2)}%`,
};

function calcularKpi(kpi, rows) {
  if (kpi.formula === "suma") {
    const total = rows.reduce((s, r) => s + (r[kpi.key] ?? 0), 0);
    return KPI_FORMATTERS[kpi.type] ? KPI_FORMATTERS[kpi.type](total) : total;
  }
  if (kpi.formula === "cociente") {
    const numerador = rows.reduce((s, r) => s + (r[kpi.numeradorKey] ?? 0), 0);
    const denominador = rows.reduce((s, r) => s + (r[kpi.denominadorKey] ?? 0), 0);
    if (denominador <= 0) return "—";
    const v = numerador / denominador;
    return KPI_FORMATTERS[kpi.type] ? KPI_FORMATTERS[kpi.type](v) : v.toFixed(2);
  }
  if (kpi.formula === "ratio") {
    const numerador = rows.reduce((s, r) => s + (r[kpi.numeradorKey] ?? 0), 0);
    const denominador = rows.reduce((s, r) => s + (r[kpi.denominadorKey] ?? 0), 0);
    return `${denominador > 0 ? ((numerador / denominador) * 100).toFixed(2) : "0.00"}%`;
  }
  // "promedio": fallback para cuando el dataset no trae el numerador/denominador
  // crudo para calcular el ratio real (ver canalMetricas.js).
  const promedio = rows.length > 0 ? (rows.reduce((s, r) => s + (r[kpi.key] ?? 0), 0) / rows.length).toFixed(2) : "0.00";
  return `${promedio}%`;
}

// Presentacional y genérico: quién define qué pestañas hay, qué columnas trae
// cada una y qué KPIs mostrar es src/config/canalMetricas.js, no este
// componente -- así los 5 servicios comparten un solo componente aunque sus
// datos sean bien distintos entre sí.
export default function ChannelRendimientoGeneral({ data, uiTabs }) {
  const { clientes, clienteActivo, setClienteActivo } = useClienteActivo();
  const { canal } = useParams();
  const { user } = useAuth();
  const esStaff = user?.rol === "super_admin" || user?.rol === "admin";
  // Fechas de fin editadas en esta visita (campaña → fecha o null), para no
  // recargar todos los datos del servicio al guardar una.
  const [fechasEditadas, setFechasEditadas] = useState({});
  const servicio = NOMBRE_SERVICIO[canal] ?? canal;
  // Rediseño 2026-12-14: pestaña "Resumen" como pantalla principal de cada
  // servicio (lista de campañas en tarjetas o el resumen de la campaña
  // elegida). Performance ya tiene su propio resumen con metas: ahí no se
  // agrega otro.
  const tieneResumenPropio = uiTabs.some((t) => t.vista === "performance-resumen");
  const tabsVista = useMemo(
    () =>
      tieneResumenPropio
        ? uiTabs
        : [{ key: "resumen", label: "Resumen", source: uiTabs[0].source, columns: uiTabs[0].columns, kpis: [], vista: "resumen-auto" }, ...uiTabs],
    [uiTabs, tieneResumenPropio]
  );
  const [tabKey, setTabKey] = useState(tabsVista[0].key);
  const [campana, setCampana] = useState(null);
  const [anunciante, setAnunciante] = useState(null);
  const [motivo, setMotivo] = useState(null);
  const [periodo, setPeriodo] = useState(null);

  const tab = tabsVista.find((t) => t.key === tabKey) ?? tabsVista[0];
  const datasetCrudo = data[tab.source] ?? SIN_FILAS;
  const tieneCampanaAnunciante = datasetCrudo.length === 0 || "campana" in datasetCrudo[0];

  // Un anunciante/campaña/motivo elegido puede dejar de existir para el
  // cliente activo si se cambia de cliente arriba -- se limpia para no dejar
  // un filtro "fantasma" que deja la tabla en 0 filas sin ninguna pista de por
  // qué (ver más abajo, mismo problema que motivó este fix).
  useEffect(() => {
    setAnunciante(null);
    setCampana(null);
    setMotivo(null);
  }, [clienteActivo]);

  // Solo el cliente activo, SIN los demás filtros -- son las opciones que
  // debe ofrecer el desplegable de Anunciante/Campaña. Antes esos
  // desplegables se armaban con `data.anunciantes`/`data.campanas` (el
  // agregado completo del canal, de TODOS los clientes) sin importar cuál
  // cliente estaba elegido arriba -- afectaba a Admin/Super Admin y a
  // usuario_interno con más de un cliente visible.
  const filasDelClienteActivo = useMemo(
    () => datasetCrudo.filter((r) => !clienteActivo || r.cliente === clienteActivo),
    [datasetCrudo, clienteActivo]
  );
  const anunciantesDisponibles = useMemo(
    () => [...new Set(filasDelClienteActivo.map((r) => r.anunciante).filter(Boolean))].sort(),
    [filasDelClienteActivo]
  );
  // Filtros en cascada (2026-12-17): Campaña se acota al anunciante elegido
  // y Motivo a la campaña/anunciante elegidos. Motivo junta las pestañas del
  // Sheet (Diario + la abierta) y va del más reciente al más antiguo, así los
  // del mes en curso salen primero.
  const campanasDisponibles = useMemo(
    () => [...new Set(filasDelClienteActivo.filter((r) => !anunciante || r.anunciante === anunciante).map((r) => r.campana).filter(Boolean))].sort(),
    [filasDelClienteActivo, anunciante]
  );
  const motivosDisponibles = useMemo(() => {
    const fuentes = tab.source === uiTabs[0].source ? [datasetCrudo] : [data[uiTabs[0].source] ?? SIN_FILAS, datasetCrudo];
    const ult = new Map();
    for (const rows of fuentes)
      for (const r of rows) {
        if (!r.motivo || (clienteActivo && r.cliente !== clienteActivo)) continue;
        if ((anunciante && r.anunciante !== anunciante) || (campana && r.campana !== campana)) continue;
        const f = String(r.fecha ?? "");
        if (!ult.has(r.motivo) || f > ult.get(r.motivo)) ult.set(r.motivo, f);
      }
    return [...ult.entries()].sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0])).map(([m]) => m);
  }, [tab.source, uiTabs, datasetCrudo, data, clienteActivo, anunciante, campana]);
  // Un motivo/campaña elegido que ya no está en las opciones (porque se
  // cambió el anunciante o la campaña) se limpia solo.
  useEffect(() => {
    if (motivo && !motivosDisponibles.includes(motivo)) setMotivo(null);
  }, [motivo, motivosDisponibles]);
  useEffect(() => {
    if (campana && !campanasDisponibles.includes(campana)) setCampana(null);
  }, [campana, campanasDisponibles]);

  const filas = useMemo(
    () =>
      filasDelClienteActivo.filter(
        (r) =>
          (!campana || r.campana === campana) &&
          (!anunciante || r.anunciante === anunciante) &&
          (!motivo || r.motivo === motivo) &&
          dentroDelPeriodo(r.fecha, periodo)
      ),
    [filasDelClienteActivo, campana, anunciante, motivo, periodo]
  );

  // Metas por campaña (solo Performance, pestaña "Campañas" del Sheet) con
  // los mismos filtros de cliente/anunciante/campaña que la tabla.
  const metas = useMemo(
    () =>
      (data.metas ?? SIN_FILAS).filter(
        (m) =>
          (!clienteActivo || m.cliente === clienteActivo) &&
          (!campana || m.campana === campana) &&
          (!anunciante || m.anunciante === anunciante)
      ),
    [data.metas, clienteActivo, campana, anunciante]
  );

  const handleDownload = () => downloadCSV(tab.key === "resumen" ? uiTabs[0].key : tab.key, filas, tab.columns);

  // Contexto de campaña para el rediseño: filas diarias con los mismos
  // filtros (sin depender de la pestaña abierta), campañas presentes y, si
  // queda una sola, su cabecera y su Resumen.
  const diarioSrc = uiTabs[0].source;
  const filasDiario = useMemo(
    () =>
      (data[diarioSrc] ?? SIN_FILAS).filter(
        (r) =>
          (!clienteActivo || r.cliente === clienteActivo) &&
          (!campana || r.campana === campana) &&
          (!anunciante || r.anunciante === anunciante) &&
          (!motivo || r.motivo === motivo) &&
          dentroDelPeriodo(r.fecha, periodo)
      ),
    [data, diarioSrc, clienteActivo, campana, anunciante, motivo, periodo]
  );
  const infoCampanas = useMemo(() => resumirCampanas(filasDiario), [filasDiario]);
  const unaCampana = infoCampanas.length === 1 ? infoCampanas[0] : null;
  // Portada del servicio = lista de tarjetas (varias campañas, ninguna
  // elegida). Ahí no se muestran pestañas ni Descargar: aparecen al entrar a
  // una campaña (2026-12-17, pedido de Jose), así nunca se mezclan campañas.
  const esPortada = !unaCampana && infoCampanas.length > 1;
  useEffect(() => {
    if (esPortada && tabKey !== tabsVista[0].key) setTabKey(tabsVista[0].key);
  }, [esPortada, tabKey, tabsVista]);
  const metricasServicio = useMemo(() => metricasDisponibles(uiTabs, diarioSrc, filasDiario), [uiTabs, diarioSrc, filasDiario]);
  const testigosCampana = useMemo(
    () =>
      unaCampana
        ? (data.testigo ?? SIN_FILAS).filter((r) => r.campana === unaCampana.campana && (!clienteActivo || r.cliente === clienteActivo))
        : SIN_FILAS,
    [data.testigo, unaCampana, clienteActivo]
  );
  // Reportes publicados (parciales y final) del cliente activo.
  const reportesFinales = useMemo(
    () => (data.reportesFinales ?? SIN_FILAS).filter((r) => !clienteActivo || r.cliente === clienteActivo),
    [data.reportesFinales, clienteActivo]
  );
  const reportesPorCampana = useMemo(() => {
    const m = new Map();
    for (const r of reportesFinales) if (m.get(r.campana) !== "final") m.set(r.campana, r.tipo);
    return m;
  }, [reportesFinales]);
  const reportesCampana = unaCampana ? reportesFinales.filter((r) => r.campana === unaCampana.campana) : SIN_FILAS;

  // Estado de cada campaña según su fecha de fin (servidor + ediciones locales).
  const estados = useMemo(() => {
    const m = new Map();
    for (const e of data.estadosCampanas ?? SIN_FILAS) {
      if (clienteActivo && e.cliente !== clienteActivo) continue;
      const editada = Object.prototype.hasOwnProperty.call(fechasEditadas, `${e.cliente}\u0000${e.campana}`);
      m.set(
        e.campana,
        editada ? { ...e, ...estadoFinLocal(e.ultimoDato, fechasEditadas[`${e.cliente}\u0000${e.campana}`]) } : e
      );
    }
    return m;
  }, [data.estadosCampanas, clienteActivo, fechasEditadas]);
  const estadoUnaCampana = unaCampana ? estados.get(unaCampana.campana) : null;
  const guardarFechaFin = async (fechaFin) => {
    const e = estadoUnaCampana;
    if (!e?.clienteId) throw new Error("No se encontró el cliente de esta campaña");
    const res = await fetch(`/api/canal/${canal}/fecha-fin`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clienteId: e.clienteId, campana: e.campana, fechaFin }),
    });
    const d = await res.json().catch(() => null);
    if (!res.ok) throw new Error(d?.error || "No se pudo guardar la fecha");
    setFechasEditadas((x) => ({ ...x, [`${e.cliente}\u0000${e.campana}`]: fechaFin }));
  };
  const mediosConTestigo = testigosCampana.reduce((s, t) => s + (t.hub?.length ?? 0), 0);
  const filasGeo = tab.key === "geo" ? filas : SIN_FILAS;
  const mapa = usePaisDeProvincias(filasGeo);
  const irA = (destino) => setTabKey(destino === "testigo" ? "testigo" : uiTabs[0].key);
  const agruparPorDia = !!unaCampana && tab.source === diarioSrc && tab.columns.some((c) => c.key === "fecha") && tab.vista !== "performance-resumen";

  // "Cliente" acá pega directo sobre el mismo estado global de "Cliente
  // activo" (Navbar) -- no es un filtro local aparte -- para que elegirlo
  // desde la barra de filtros o desde el menú de la cuenta sea intercambiable
  // y nunca queden desincronizados. Se oculta si el usuario solo tiene un
  // cliente visible, igual que en el Navbar (ver [[project_mediaudience_cliente_activo]]).
  const filters = [
    ...(clientes.length > 1
      ? [{ label: "Cliente", options: clientes.map((c) => c.nombre), value: clienteActivo, onChange: setClienteActivo }]
      : []),
    ...(tieneCampanaAnunciante
      ? [
          { label: "Anunciante", options: anunciantesDisponibles, value: anunciante, onChange: setAnunciante },
          { label: "Campaña", options: campanasDisponibles, value: campana, onChange: setCampana },
          { label: "Motivo", options: motivosDisponibles, value: motivo, onChange: setMotivo },
        ]
      : []),
  ];

  return (
    <div>
      <GradientHeader
        title="Rendimiento General"
        filters={filters}
        onApplyPeriod={({ startDay, endDay }) =>
          setPeriodo(startDay && endDay ? { inicio: diaISO(startDay), fin: diaISO(endDay) } : null)
        }
        onClearFilters={() => {
          setCampana(null);
          setAnunciante(null);
          setMotivo(null);
          setPeriodo(null);
        }}
        showDownload={false}
      />

      {unaCampana && (
        <CabeceraCampana
          info={unaCampana}
          servicio={servicio}
          testigosMedios={mediosConTestigo}
          estadoFin={estadoUnaCampana}
          esStaff={esStaff}
          onGuardarFechaFin={estadoUnaCampana?.clienteId ? guardarFechaFin : undefined}
          onVolver={
            campana
              ? () => {
                  setCampana(null);
                  setTabKey(tabsVista[0].key);
                }
              : undefined
          }
        />
      )}

      {reportesCampana.length > 0 && <ReporteFinalCampana reportes={reportesCampana} nombre={unaCampana.nombre} />}

      {!esPortada && (
        <Tabs
          tabs={tabsVista.map((t) => ({ key: t.key, label: t.label }))}
          active={tabKey}
          onChange={setTabKey}
          actions={<DownloadButton variant="solid" onDownload={filas.length > 0 ? handleDownload : undefined} />}
        />
      )}

      <div className="pt-4">
        {tab.kpis.length > 0 && !esPortada && (
          <div className="flex flex-wrap gap-4 mb-6">
            {tab.kpis.map((kpi) => (
              <KPICard key={kpi.label} label={kpi.label} value={calcularKpi(kpi, filas)} />
            ))}
          </div>
        )}

        {tab.key === "detalle-diario" && <EvolucionDiariaChart rows={filas} columns={tab.columns} />}

        {tab.key === "detalle-vistas" && <EmbudoVistas filas={filas} />}

        {tab.key === "geo" && mapa.pais && (
          <div className="mb-6 flex flex-col gap-4">
            <MapaProvincias rows={filas} columns={tab.columns} pais={mapa.pais} indice={mapa.indice} />
            <GeoResumen rows={filas} columns={tab.columns} />
          </div>
        )}

        {tab.vista === "resumen-auto" ? (
          unaCampana ? (
            <>
              <ResumenCampana filas={filasDiario} testigos={testigosCampana} metricas={metricasServicio} onIrA={irA} prefiereVistas={canal === "youtube" || canal === "ctv-ott"} />
              <MotivosCampana filas={filasDiario} metricas={metricasServicio} prefiereVistas={canal === "youtube" || canal === "ctv-ott"} />
            </>
          ) : infoCampanas.length > 1 ? (
            <ListaCampanas
              filas={filasDiario}
              metricas={metricasServicio}
              servicio={servicio}
              prefiereVistas={canal === "youtube" || canal === "ctv-ott"}
              reportesPorCampana={reportesPorCampana}
              estados={estados}
              esStaff={esStaff}
              onElegir={(c) => {
                setCampana(c);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ) : (
            <p className="py-16 text-center text-gray-500">No hay datos para los filtros elegidos.</p>
          )
        ) : tab.vista === "performance-resumen" ? (
          // Performance (2026-12-17): sin campaña elegida, las mismas tarjetas
          // que los demás servicios; al elegir una, su resumen con metas.
          !unaCampana && infoCampanas.length > 1 ? (
            <ListaCampanas
              filas={filasDiario}
              metricas={metricasServicio}
              servicio={servicio}
              reportesPorCampana={reportesPorCampana}
              estados={estados}
              esStaff={esStaff}
              onElegir={(c) => {
                setCampana(c);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ) : (
            <PerformanceResumen filas={filas} metas={metas} />
          )
        ) : agruparPorDia ? (
          <TablaDiaria filas={filas} columns={tab.columns} />
        ) : tab.key === "testigo" ? (
          <TestigoTable rows={filas} columns={tab.columns.filter((c) => c.key !== "link")} />
        ) : (
          <MetricsTable rows={filas} columns={tab.columns} showTotals={!!tab.totales} />
        )}

        {tab.key === "geo" && mapa.listo && !mapa.pais && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start mt-6">
            <GeoResumen rows={filas} columns={tab.columns} />
            <GeoMap rows={filas} columns={tab.columns} />
          </div>
        )}
      </div>
    </div>
  );
}
