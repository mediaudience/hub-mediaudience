// Los grupos de navegación por canal (CTV-OTT, Programático, etc.) ya no
// viven acá -- se arman en Sidebar.jsx a partir de `useAuth().canales`
// (catálogo dinámico servido por /api/canal, ver server/dataRoutes.js), así
// un servicio nuevo creado por un Super Admin aparece sin tocar código.

// Solo visible para rol admin -- Sidebar lo agrega aparte de los canales.
// "Servicios" además requiere super_admin (ver superAdminOnly en Sidebar.jsx).
// Firmas y Material Comercial (`internoVisible`) también los ve
// usuario_interno: son para socios y equipo de cada país, no solo staff
// (ver useNavGroups.js).
export const ADMIN_NAV_GROUP = {
  id: "admin",
  label: "Administración",
  items: [
    { label: "Clientes", path: "/admin/clientes" },
    { label: "Usuarios", path: "/admin/usuarios" },
    { label: "Servicios", path: "/admin/servicios", superAdminOnly: true },
    { label: "Países", path: "/admin/paises", superAdminOnly: true },
    { label: "Etapas de Prospección", path: "/admin/etapas-prospeccion", superAdminOnly: true },
    { label: "Actividad", path: "/admin/actividad", superAdminOnly: true },
    { label: "Firmas", path: "/admin/firmas", internoVisible: true },
    { label: "Material Comercial", path: "/admin/material-comercial", internoVisible: true, seccionInterno: "materialComercial" },
  ],
};

// Trabajo diario de las campañas (pedido de Jose 2026-12-28: separarlo de
// Administración). Las rutas siguen bajo /admin para no romper enlaces ya
// guardados o enviados por correo, y los permisos son los mismos de antes.
export const OPERACIONES_NAV_GROUP = {
  id: "operaciones",
  label: "Operaciones",
  items: [
    { label: "Sheets de Gestión", path: "/admin/gestion-sheets" },
    { label: "Preview Testigos", path: "/admin/preview-testigos" },
    // Solo Super Admin y los Admin con el permiso (ver useNavGroups.js).
    { label: "Reportes de Campaña", path: "/admin/reportes-finales", reportesFinales: true, internoVisible: true },
  ],
};

// Visible para Admin/Super Admin (los 4 items) y además para usuario_interno,
// acotado por `seccionInterno` según su perfil (Manager/Ejecutivo Comercial/
// Administrativo -- ver shared/perfilesInterno.js y
// useNavGroups.js, que aplica el filtro). Metas Comerciales sigue sin
// desarrollar (usa src/pages/gestion/EnDesarrollo.jsx, solo reserva su lugar).
export const GESTION_NAV_GROUP = {
  id: "gestion",
  label: "Gestión",
  items: [
    { label: "Metas Comerciales", path: "/gestion/metas-comerciales", seccionInterno: "metasComerciales" },
    { label: "Prospección", path: "/gestion/prospeccion", seccionInterno: "prospeccion" },
    { label: "Campañas Servidas", path: "/gestion/campanas-servidas", seccionInterno: "campanasServidas" },
    { label: "Facturación", path: "/gestion/facturacion", seccionInterno: "facturacion" },
  ],
};
