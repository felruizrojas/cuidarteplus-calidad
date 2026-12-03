import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Card,
  Box,
  Typography,
  Stack,
  CircularProgress,
  TextField,
  Button,
  Divider,
  Alert,
  List,
  ListItemButton,
  ListItemText,
  Chip,
} from "@mui/material";
import PeopleIcon from "@mui/icons-material/People";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { api } from "../../lib/api";
import PacientesTabCreate from "./PacientesTabCreate";
import { rutValido } from "../../validations/comunes";

// RF-2.2 (ERS v2.0): el médico o el administrador busca a un paciente por RUT o por nombre para
// saber si está registrado. Desde el resultado se entra a la ficha del paciente, y desde la ficha
// a sus exámenes (NFR-USAB-4: primero el paciente, luego sus exámenes).
const VALORES_VACIOS = {
  rut: "", primer_nombre: "", apellido_paterno: "", apellido_materno: "", fecha_nacimiento: "", sexo: "",
  nacionalidad: "", estado_civil: "", email: "", telefono: "", direccion: "", contacto_emergencia_nombre: "",
  contacto_emergencia_telefono: "", contacto_emergencia_relacion: "", tipo_prevision: "", tiene_convenio: false,
  grupo_sanguineo: "", alergias: "", enfermedades_cronicas: "", discapacidades: "", observaciones_medicas_generales: "",
};

const nombreCompleto = (p) => `${p.primer_nombre || ""} ${p.apellido_paterno || ""} ${p.apellido_materno || ""}`.replace(/\s+/g, " ").trim();
const pareceRut = (texto) => /^[\d.]+-?[\dkK]?$/.test(texto.replace(/\s/g, "")) && /\d{4,}/.test(texto.replace(/\./g, ""));

export default function PacientesList() {
  const navigate = useNavigate();
  const [busqueda, setBusqueda] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState(null); // { total, registrado, resultados }
  const [error, setError] = useState("");
  const [mostrarFormulario, setMostrarFormulario] = useState(false);

  const buscar = async (e) => {
    e?.preventDefault();
    const q = busqueda.trim();
    if (q.length < 2) {
      setError("Ingrese al menos 2 caracteres: un RUT (ej: 12.345.678-5) o un nombre.");
      return;
    }
    setError("");
    setBuscando(true);
    setMostrarFormulario(false);
    try {
      const { data } = await api.get("/pacientes/buscar", { params: { q } });
      setResultado(data);
      // Si el RUT coincide con un único paciente, se abre directamente su ficha
      if (data.total === 1 && pareceRut(q)) navigate(`/pacientes/${data.resultados[0].id}`);
    } catch {
      setResultado(null);
    } finally {
      setBuscando(false);
    }
  };

  const rutParaRegistrar = pareceRut(busqueda) && rutValido(busqueda.trim()) ? busqueda.trim() : "";

  return (
    <Stack spacing={3}>
      <div className="flex flex-row gap-4">
        <PeopleIcon className="text-primary" sx={{ fontSize: 40 }} aria-hidden="true" />
        <div className="flex flex-col pt-1">
          <Typography variant="h5" component="h1" color="primary">
            Gestión de Pacientes
          </Typography>
          <Typography className="!pt-1 !mt-0 text-gray-800">
            Busque al paciente por RUT o por nombre para ver su ficha y sus exámenes médicos.
          </Typography>
        </div>
      </div>

      <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
        <Box component="form" onSubmit={buscar} sx={{ p: 3 }} role="search" aria-label="Buscar paciente">
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "flex-start" }}>
            <TextField
              label="Buscar paciente (RUT o nombre)"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setError("");
              }}
              placeholder="Ej: 12.345.678-5 o María González"
              sx={{ flex: 1, maxWidth: 520 }}
              inputProps={{ "data-testid": "input-buscar-paciente", maxLength: 100 }}
              error={Boolean(error)}
              helperText={error || "Puede escribir el RUT con o sin puntos, o parte del nombre y apellido."}
              disabled={buscando}
            />
            <Button type="submit" variant="contained" size="large" startIcon={<SearchIcon />} disabled={buscando} data-testid="button-buscar-paciente">
              {buscando ? "Buscando..." : "Buscar"}
            </Button>
            <Button
              variant="outlined"
              size="large"
              startIcon={<AddIcon />}
              onClick={() => {
                setMostrarFormulario(true);
                setResultado(null);
              }}
              disabled={buscando}
            >
              Registrar Paciente
            </Button>
          </Stack>
        </Box>
      </Card>

      {buscando && (
        <Stack spacing={2} alignItems="center" sx={{ py: 4 }} role="status">
          <CircularProgress aria-label="Buscando" />
          <Typography>Buscando paciente...</Typography>
        </Stack>
      )}

      {!buscando && resultado && resultado.total > 0 && (
        <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
          <Box sx={{ p: 3 }}>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
              {resultado.total === 1 ? "1 paciente encontrado" : `${resultado.total} pacientes encontrados`}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 1 }}>
              Seleccione un paciente para abrir su ficha y sus exámenes.
            </Typography>
            <List aria-label="Resultados de la búsqueda" data-testid="resultados-busqueda">
              {resultado.resultados.map((p) => (
                <ListItemButton key={p.id} onClick={() => navigate(`/pacientes/${p.id}`)} sx={{ borderRadius: 1, minHeight: 56 }} divider>
                  <ListItemText
                    primary={nombreCompleto(p)}
                    secondary={`RUT ${p.rut} · ${p.examenes_count ?? 0} examen(es)`}
                    primaryTypographyProps={{ fontWeight: 600 }}
                  />
                  {p.usuario_id && <Chip label="Con cuenta" size="small" sx={{ mr: 1 }} />}
                  <ChevronRightIcon aria-hidden="true" />
                </ListItemButton>
              ))}
            </List>
          </Box>
        </Card>
      )}

      {!buscando && resultado && resultado.total === 0 && (
        <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
          <Box sx={{ p: 3 }}>
            <Alert severity="warning" sx={{ mb: 2 }}>
              No hay pacientes registrados que coincidan con «{busqueda.trim()}».
            </Alert>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setMostrarFormulario(true)}>
              Registrar Nuevo Paciente
            </Button>
          </Box>
        </Card>
      )}

      {mostrarFormulario && (
        <Card sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
          <Box sx={{ p: 3 }}>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 600, mb: 2 }}>
              Registrar Nuevo Paciente
            </Typography>
            <Divider sx={{ mb: 3 }} />
            <PacientesTabCreate
              initialValues={{ ...VALORES_VACIOS, rut: rutParaRegistrar }}
              onCancel={() => setMostrarFormulario(false)}
              onSuccess={(paciente) => {
                setMostrarFormulario(false);
                if (paciente?.id) navigate(`/pacientes/${paciente.id}`);
              }}
            />
          </Box>
        </Card>
      )}
    </Stack>
  );
}
