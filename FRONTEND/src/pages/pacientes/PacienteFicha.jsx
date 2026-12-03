import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams, Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Card,
  CircularProgress,
  Grid,
  Link,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import AddIcon from "@mui/icons-material/Add";
import ListIcon from "@mui/icons-material/List";
import PersonIcon from "@mui/icons-material/Person";
import { api } from "../../lib/api";
import { useAuth } from "../../hooks/useAuth";
import ExamenesTabList from "../examenes/ExamenesTabList";
import ExamenForm from "../examenes/ExamenForm";
import { rutValido } from "../../validations/comunes";

// Ficha del paciente (ERS v2.0: "se debe navegar mediante el registro de un paciente para acceder o
// registrar nuevos exámenes médicos"). Muestra los datos del paciente y, debajo, sus exámenes.
const Dato = ({ etiqueta, valor }) => (
  <Grid size={{ xs: 12, sm: 6, md: 4 }}>
    <Typography variant="body2" color="text.secondary">
      {etiqueta}
    </Typography>
    <Typography sx={{ fontWeight: 500 }}>{valor || "—"}</Typography>
  </Grid>
);

export default function PacienteFicha() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { role } = useAuth();
  const puedeGestionar = role === "medico" || role === "admin";
  const [paciente, setPaciente] = useState(null);
  const [examenes, setExamenes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const editarExamen = searchParams.get("editarExamen");
  const [tab, setTab] = useState(editarExamen ? 1 : 0);
  const [examenEditando, setExamenEditando] = useState(editarExamen ? Number(editarExamen) : null);

  const cargarExamenes = useCallback(async () => {
    const { data } = await api.get(`/pacientes/${id}/examenes`);
    setExamenes(data || []);
  }, [id]);

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        setCargando(true);
        const [p] = await Promise.all([api.get(`/pacientes/${id}`), cargarExamenes()]);
        if (activo) setPaciente(p.data);
      } catch {
        if (activo) navigate("/pacientes");
      } finally {
        if (activo) setCargando(false);
      }
    })().catch(() => {});
    // (los errores ya se manejan dentro de la función; el .catch evita una promesa sin manejar)
    return () => {
      activo = false;
    };
  }, [id, cargarExamenes, navigate]);

  if (cargando) {
    return (
      <Stack alignItems="center" sx={{ py: 8 }} role="status">
        <CircularProgress aria-label="Cargando ficha del paciente" />
        <Typography sx={{ mt: 2 }}>Cargando ficha del paciente...</Typography>
      </Stack>
    );
  }
  if (!paciente) return null;

  const nombre = `${paciente.primer_nombre || ""} ${paciente.apellido_paterno || ""} ${paciente.apellido_materno || ""}`.replace(/\s+/g, " ").trim();
  const fecha = (f) => (f ? new Date(f).toLocaleDateString("es-CL", { timeZone: "UTC" }) : "");

  return (
    <Stack spacing={3}>
      <Breadcrumbs aria-label="Ruta de navegación">
        <Link component={RouterLink} to="/pacientes" underline="hover">
          Pacientes
        </Link>
        <Typography color="text.primary">{nombre}</Typography>
      </Breadcrumbs>

      <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
        <Box sx={{ p: 3 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" alignItems={{ sm: "flex-start" }}>
            <Stack direction="row" spacing={2} alignItems="center">
              <PersonIcon color="primary" sx={{ fontSize: 40 }} aria-hidden="true" />
              <Box>
                <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
                  {nombre}
                </Typography>
                <Typography color="text.secondary">RUT {paciente.rut}</Typography>
              </Box>
            </Stack>
            {puedeGestionar && (
              <Button variant="outlined" startIcon={<EditIcon />} onClick={() => navigate(`/pacientes/${id}/editar`)}>
                Editar Paciente
              </Button>
            )}
          </Stack>
          {!rutValido(paciente.rut) && (
            <Alert severity="info" sx={{ mt: 2 }}>
              El RUT registrado no tiene un dígito verificador válido. Verifíquelo con el paciente y corríjalo con «Editar Paciente».
            </Alert>
          )}
          <Grid container spacing={2} sx={{ mt: 2 }}>
            <Dato etiqueta="Fecha de nacimiento" valor={fecha(paciente.fecha_nacimiento)} />
            <Dato etiqueta="Correo" valor={paciente.email} />
            <Dato etiqueta="Teléfono" valor={paciente.telefono} />
            <Dato etiqueta="Previsión" valor={paciente.tipo_prevision} />
            <Dato etiqueta="Grupo sanguíneo" valor={paciente.grupo_sanguineo} />
            <Dato etiqueta="Alergias" valor={paciente.alergias} />
            <Dato etiqueta="Enfermedades crónicas" valor={paciente.enfermedades_cronicas} />
            <Dato etiqueta="Contacto de emergencia" valor={paciente.contacto_emergencia_nombre && `${paciente.contacto_emergencia_nombre} (${paciente.contacto_emergencia_telefono || "sin teléfono"})`} />
          </Grid>
        </Box>
      </Card>

      <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
        <Box sx={{ px: 3, pt: 2 }}>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
            Exámenes médicos ({examenes.length})
          </Typography>
        </Box>
        <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
          <Tabs
            value={tab}
            onChange={(_e, v) => {
              setTab(v);
              if (v === 0) {
                setExamenEditando(null);
                setSearchParams({});
              }
            }}
            aria-label="Exámenes del paciente"
          >
            <Tab label="Listar Exámenes" icon={<ListIcon />} iconPosition="start" sx={{ minHeight: 48 }} />
            {puedeGestionar && <Tab label={examenEditando ? "Editar Examen" : "Nuevo Examen"} icon={<AddIcon />} iconPosition="start" sx={{ minHeight: 48 }} />}
          </Tabs>
        </Box>
        {tab === 0 && (
          <Box sx={{ p: 3 }}>
            <ExamenesTabList
              items={examenes}
              pacienteId={Number(id)}
              onLoad={cargarExamenes}
              onEdit={(examenId) => {
                setExamenEditando(examenId);
                setTab(1);
              }}
            />
          </Box>
        )}
        {tab === 1 && puedeGestionar && (
          <Box sx={{ p: 3 }}>
            <ExamenForm
              key={examenEditando || "nuevo"}
              pacienteId={Number(id)}
              examenId={examenEditando}
              onSuccess={async () => {
                setExamenEditando(null);
                setSearchParams({});
                setTab(0);
                await cargarExamenes();
              }}
            />
          </Box>
        )}
      </Card>
    </Stack>
  );
}
