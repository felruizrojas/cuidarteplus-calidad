import { Box, Button, Card, CardContent, Divider, Stack, Typography } from "@mui/material";
import PrivacyIcon from "@mui/icons-material/Policy";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useNavigate } from "react-router-dom";

// Política de Privacidad de Cuidarte+ v2.0.
// Pública (se puede leer antes de registrarse) y con la información que exigen la Ley 19.628 sobre
// protección de la vida privada, la Ley 21.719 que la moderniza y la Ley 20.584 de derechos y deberes
// de los pacientes (corrige INC-35 e INC-36).
const ACTUALIZACION = "3 de diciembre de 2026";

const SECCIONES = [
  {
    titulo: "1. Responsable del tratamiento",
    parrafos: [
      "El responsable del tratamiento de sus datos es CreaLab SpA, desarrollador y operador de la plataforma Cuidarte+, en representación de los centros de salud que la utilizan.",
      "Delegado de protección de datos: privacidad@cuidarteplus.cl · Teléfono +56 2 2345 6789 · Av. Providencia 1234, Santiago, Chile.",
    ],
  },
  {
    titulo: "2. Marco legal aplicable",
    lista: [
      "Ley N° 19.628 sobre protección de la vida privada y su modernización mediante la Ley N° 21.719 (protección de datos personales y Agencia de Protección de Datos Personales).",
      "Ley N° 20.584, que regula los derechos y deberes de las personas en su atención de salud, incluida la reserva de la ficha clínica.",
      "Ley N° 21.663, marco de ciberseguridad, en lo relativo a la gestión y notificación de incidentes.",
    ],
  },
  {
    titulo: "3. Datos que tratamos y finalidad",
    parrafos: ["Tratamos únicamente los datos necesarios para gestionar su atención y sus exámenes médicos (principio de minimización):"],
    lista: [
      "Datos de identificación y contacto: nombre, RUT, fecha de nacimiento, correo, teléfono y dirección.",
      "Datos sensibles de salud: exámenes, diagnósticos, tratamientos, alergias, enfermedades crónicas y documentos clínicos.",
      "Datos de la cuenta y de seguridad: nombre de usuario, contraseña (guardada solo como hash bcrypt) y registros de acceso.",
    ],
    cierre:
      "Finalidad: registrar y consultar sus exámenes, permitir que el personal médico autorizado los revise y cumplir las obligaciones legales de registro. No usamos sus datos con fines comerciales ni los cedemos a terceros, salvo obligación legal.",
  },
  {
    titulo: "4. Base de licitud y consentimiento",
    parrafos: [
      "Los datos de salud se tratan con su consentimiento expreso, que usted otorga al crear su cuenta marcando la casilla de aceptación, y para la prestación de la atención de salud según la Ley 20.584. Puede retirar su consentimiento en cualquier momento, sin efecto retroactivo, escribiendo al delegado de protección de datos.",
    ],
  },
  {
    titulo: "5. Sus derechos",
    parrafos: ["Usted puede ejercer en cualquier momento, de forma gratuita, los siguientes derechos:"],
    lista: [
      "Acceso: saber qué datos suyos tratamos.",
      "Rectificación: corregir datos inexactos o incompletos.",
      "Supresión: solicitar la eliminación de sus datos cuando ya no sean necesarios (la ficha clínica se conserva el plazo legal).",
      "Oposición: oponerse a un tratamiento determinado.",
      "Portabilidad: recibir sus datos y documentos en un formato estructurado y de uso común.",
      "Bloqueo: solicitar la suspensión temporal del tratamiento.",
    ],
    cierre:
      "Para ejercerlos escriba a privacidad@cuidarteplus.cl indicando su RUT. Responderemos dentro de 30 días corridos. Si no queda conforme, puede reclamar ante la Agencia de Protección de Datos Personales.",
  },
  {
    titulo: "6. Medidas de seguridad",
    lista: [
      "Comunicaciones cifradas con TLS (HTTPS) y conexión cifrada con la base de datos.",
      "Documentos clínicos cifrados en reposo (AES-256) y contraseñas protegidas con hash bcrypt.",
      "Control de acceso por rol: cada paciente ve solo su información; el personal médico accede solo a lo necesario para la atención.",
      "Sesiones de corta duración, bloqueo ante intentos repetidos de acceso y registro de auditoría inalterable de las acciones críticas.",
      "Respaldos diarios verificados y procedimientos de recuperación ante desastres.",
    ],
  },
  {
    titulo: "7. Conservación de los datos",
    parrafos: [
      "La ficha clínica y sus documentos se conservan por el plazo mínimo que exige la normativa de salud (al menos 15 años). Al eliminar un registro, este se marca como dado de baja y deja de mostrarse, pero se conserva para fines legales y de auditoría. Los registros de auditoría se conservan por al menos 5 años.",
    ],
  },
  {
    titulo: "8. Procedimiento ante brechas de seguridad",
    parrafos: [
      "Si ocurre un incidente que comprometa sus datos, CreaLab SpA lo contendrá de inmediato, lo notificará a la Agencia de Protección de Datos Personales y a las autoridades que correspondan sin dilación indebida (dentro de 72 horas desde que se tome conocimiento) y le informará a usted, por correo o en la plataforma, qué datos se vieron afectados y qué medidas debe tomar.",
    ],
  },
  {
    titulo: "9. Cambios a esta política",
    parrafos: ["Le avisaremos en la plataforma cualquier cambio relevante de esta política antes de que entre en vigencia."],
  },
];

export default function PoliticaPrivacidad() {
  const navigate = useNavigate();
  return (
    <Stack spacing={3}>
      <Box>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ mb: 2 }}>
          Volver
        </Button>
        <Stack direction="row" spacing={2} alignItems="center">
          <PrivacyIcon sx={{ fontSize: 40, color: "primary.main" }} aria-hidden="true" />
          <Box>
            <Typography variant="h4" component="h1" color="primary">
              Política de Privacidad
            </Typography>
            <Typography color="text.secondary">Última actualización: {ACTUALIZACION}</Typography>
          </Box>
        </Stack>
      </Box>
      <Card>
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Stack spacing={3} divider={<Divider />}>
            {SECCIONES.map((s) => (
              <Box key={s.titulo} component="section" aria-labelledby={s.titulo}>
                <Typography id={s.titulo} variant="h6" component="h2" sx={{ fontWeight: 600, mb: 1.5 }}>
                  {s.titulo}
                </Typography>
                {s.parrafos?.map((p) => (
                  <Typography key={p} paragraph>
                    {p}
                  </Typography>
                ))}
                {s.lista && (
                  <Box component="ul" sx={{ pl: 3, mt: 0 }}>
                    {s.lista.map((l) => (
                      <Typography key={l} component="li" sx={{ mb: 0.75 }}>
                        {l}
                      </Typography>
                    ))}
                  </Box>
                )}
                {s.cierre && <Typography sx={{ mt: 1 }}>{s.cierre}</Typography>}
              </Box>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
