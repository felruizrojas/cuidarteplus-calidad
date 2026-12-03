import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import {
  Card,
  Box,
  Typography,
  Stack,
  CircularProgress,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Button,
  Chip,
  Divider,
} from "@mui/material";
import AssignmentIcon from "@mui/icons-material/Assignment";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import DownloadIcon from "@mui/icons-material/Download";
import { useAuth } from "../../hooks/useAuth";
import { descargarDocumento } from "../../lib/documentos";
import { toast } from "sonner";

export default function MisResultados() {
  const [examenes, setExamenes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [documentos, setDocumentos] = useState({});
  const { user } = useAuth();

  useEffect(() => {
    loadExamenes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadExamenes = async () => {
    try {
      setLoading(true);
      if (user?.pacienteId) {
        const { data } = await api.get(`/pacientes/${user.pacienteId}/examenes`);
        setExamenes(data || []);
        // v2.0 (NFR-PERF-2, INC-39): la lista se muestra apenas llegan los exámenes; los documentos se
        // completan después, pidiéndolos todos en paralelo (antes se pedían uno tras otro y la página
        // esperaba a tenerlos todos)
        setLoading(false);
        const listas = await Promise.all(
          (data || []).map((examen) =>
            api
              .get(`/documentos/examen/${examen.id}`)
              .then((r) => [examen.id, r.data || []])
              .catch(() => [examen.id, []])
          )
        );
        setDocumentos(Object.fromEntries(listas));
      }
    } catch (error) {
      console.error("Error al cargar exámenes:", error);
      toast.error("Error al cargar tus resultados");
    } finally {
      setLoading(false);
    }
  };

  // v2.0 (INC-43): el archivo se guarda con el mismo nombre que se muestra y se confirma la descarga
  const handleDownloadDocument = async (documento) => {
    try {
      await descargarDocumento(documento);
      toast.success("Descarga completada", { description: `Se guardó «${documento.nombre_archivo}» en la carpeta de descargas.` });
    } catch {
      // El interceptor muestra el motivo
    }
  };

  // El título se muestra de inmediato; solo la lista espera a la API (LCP en móviles, INC-39)
  if (loading) {
    return (
      <Stack spacing={3}>
        <Typography variant="h5" component="h1" color="primary">
          Mis Resultados Médicos
        </Typography>
        <Stack direction="row" spacing={2} alignItems="center" role="status">
          <CircularProgress size={28} aria-label="Cargando" />
          <Typography color="text.secondary">Cargando sus resultados...</Typography>
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <div className="flex flex-row gap-4">
        <AssignmentIcon className="text-primary" sx={{ fontSize: 40 }} />
        <div className="flex flex-col pt-1">
          <Typography variant="h5" color="primary">
            Mis Resultados Médicos
          </Typography>
          <Typography variant="body" className="!pt-1 !mt-0 text-gray-800">
            Aquí puedes ver todos tus exámenes médicos y descargar los documentos asociados.
          </Typography>
        </div>
      </div>

      {examenes.length === 0 ? (
        <Card sx={{ p: 4, textAlign: "center" }}>
          <Typography variant="h6" color="text.secondary">
            No tienes exámenes médicos registrados
          </Typography>
        </Card>
      ) : (
        <Stack spacing={2}>
          {examenes.map((examen) => (
            <Card key={examen.id} sx={{ boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
              <Accordion>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                  <Stack direction="row" spacing={2} alignItems="center" sx={{ width: "100%" }}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="h6" sx={{ fontWeight: 600 }}>
                        {examen.tipo_examen_nombre}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Fecha: {new Date(examen.created_at).toLocaleDateString("es-CL")}
                      </Typography>
                    </Box>
                    <Chip
                      label={documentos[examen.id] ? `${documentos[examen.id].length} documento(s)` : "Cargando documentos…"}
                      variant="outlined"
                      size="small"
                      sx={{ display: { xs: "none", sm: "inline-flex" } }}
                    />
                    <Chip label="Completado" color="success" size="small" />
                  </Stack>
                </AccordionSummary>
                <AccordionDetails>
                  <Stack spacing={2}>
                    {examen.diagnosis && (
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                          Diagnóstico:
                        </Typography>
                        <Typography variant="body2">{examen.diagnosis}</Typography>
                      </Box>
                    )}
                    {examen.tratamiento && (
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                          Tratamiento:
                        </Typography>
                        <Typography variant="body2">{examen.tratamiento}</Typography>
                      </Box>
                    )}
                    {examen.observaciones && (
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                          Observaciones:
                        </Typography>
                        <Typography variant="body2">{examen.observaciones}</Typography>
                      </Box>
                    )}
                    {examen.notas && (
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                          Notas:
                        </Typography>
                        <Typography variant="body2">{examen.notas}</Typography>
                      </Box>
                    )}
                    
                    {documentos[examen.id] && documentos[examen.id].length > 0 && (
                      <>
                        <Divider />
                        <Box>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                            Documentos:
                          </Typography>
                          <Stack spacing={1}>
                            {documentos[examen.id].map((doc) => (
                              <Button
                                key={doc.id}
                                variant="outlined"
                                startIcon={<DownloadIcon />}
                                onClick={() => handleDownloadDocument(doc)}
                                aria-label={`Descargar ${doc.nombre_archivo}`}
                                sx={{ justifyContent: "flex-start" }}
                              >
                                {doc.nombre_archivo}
                              </Button>
                            ))}
                          </Stack>
                        </Box>
                      </>
                    )}
                  </Stack>
                </AccordionDetails>
              </Accordion>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

