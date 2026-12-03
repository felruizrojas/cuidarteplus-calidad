import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { Toaster } from "sonner";
import Layout from "./components/Layout";
import InfoLayout from "./components/InfoLayout";
const UsuariosList = lazy(() => import("./pages/usuarios/UsuariosList"));
const UsuarioForm = lazy(() => import("./pages/usuarios/UsuarioForm"));
import { RequireAuth, RequireAdmin, RequireMedico, RequireAdminOrOwnUser } from "./components/RoleGuard";
import { useAuth } from "./hooks/useAuth";
import Login from "./pages/auth/Login";
const Register = lazy(() => import("./pages/auth/Register"));
const RecuperarContrasena = lazy(() => import("./pages/auth/RecuperarContrasena"));
const PacientesList = lazy(() => import("./pages/pacientes/PacientesList"));
const PacienteForm = lazy(() => import("./pages/pacientes/PacienteForm"));
const PacienteFicha = lazy(() => import("./pages/pacientes/PacienteFicha"));
const ExamenDetalle = lazy(() => import("./pages/examenes/ExamenDetalle"));
import MisResultados from "./pages/examenes/MisResultados"; // página principal del paciente: en el paquete inicial (LCP)
const AuditoriaList = lazy(() => import("./pages/auditoria/AuditoriaList"));
import Home from "./pages/Home"; // página de llegada tras el login: se incluye en el paquete inicial (LCP)
const PoliticaPrivacidad = lazy(() => import("./pages/informacion/PoliticaPrivacidad"));
const TerminosUso = lazy(() => import("./pages/informacion/TerminosUso"));
const AcercaDe = lazy(() => import("./pages/informacion/AcercaDe"));
const Ayuda = lazy(() => import("./pages/informacion/Ayuda"));

// v2.0: los exámenes ya no tienen una sección global; se accede a ellos desde la ficha del paciente
function RedirigirExamenes() {
  const { role } = useAuth();
  return <Navigate to={role === "paciente" ? "/mis-resultados" : "/pacientes"} replace />;
}

export default function App() {
  return (
    <>
      <Toaster position="top-center" richColors closeButton toastOptions={{ style: { fontSize: "1rem" } }} />
      {/* Las páginas se cargan bajo demanda (code splitting): la pantalla de inicio de sesión descarga
          menos JavaScript y carga más rápido en móviles (NFR-PERF-2, INC-39) */}
      <Suspense
        fallback={
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }} role="status">
            <CircularProgress aria-label="Cargando" />
          </Box>
        }
      >
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/registro" element={<Register />} />

        {/* Páginas informativas públicas (también accesibles con sesión iniciada) */}
        <Route element={<InfoLayout />}>
          <Route path="/politica-privacidad" element={<PoliticaPrivacidad />} />
          <Route path="/terminos-uso" element={<TerminosUso />} />
          <Route path="/ayuda" element={<Ayuda />} />
          <Route path="/acerca-de" element={<AcercaDe />} />
          <Route path="/recuperar-contrasena" element={<RecuperarContrasena />} />
        </Route>

        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<Home />} />
          <Route path="/home" element={<Home />} />
          {/* Pacientes y sus exámenes (médico y administrador) */}
          <Route path="/pacientes" element={<RequireMedico><PacientesList /></RequireMedico>} />
          <Route path="/pacientes/nuevo" element={<RequireMedico><PacienteForm /></RequireMedico>} />
          <Route path="/pacientes/:id" element={<RequireMedico><PacienteFicha /></RequireMedico>} />
          <Route path="/pacientes/:id/editar" element={<RequireMedico><PacienteForm /></RequireMedico>} />
          <Route path="/pacientes/:pacienteId/examenes/:id" element={<ExamenDetalle />} />
          <Route path="/examenes" element={<RedirigirExamenes />} />
          <Route path="/examenes/:id" element={<ExamenDetalle />} />
          <Route path="/mis-resultados" element={<MisResultados />} />
          <Route path="/auditoria" element={<RequireAdmin><AuditoriaList /></RequireAdmin>} />
          <Route path="/usuarios" element={<RequireAdmin><UsuariosList /></RequireAdmin>} />
          <Route
            path="/usuarios/:id/editar"
            element={
              <RequireAdminOrOwnUser>
                <UsuarioForm />
              </RequireAdminOrOwnUser>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </>
  );
}
