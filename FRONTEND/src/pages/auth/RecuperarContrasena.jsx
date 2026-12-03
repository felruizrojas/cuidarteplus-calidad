import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Card, CardContent, Stack, Typography } from "@mui/material";
import LockResetIcon from "@mui/icons-material/LockReset";

// v2.0 (INC-42, INC-47): opción "¿Olvidó su contraseña?" con un procedimiento claro para recuperar el
// acceso. La integración de correo electrónico (ERS 2.5) aún no está disponible, por lo que el
// restablecimiento lo realiza el administrador tras verificar la identidad del paciente; queda
// propuesto el restablecimiento automático por correo en el plan de mejora.
export default function RecuperarContrasena() {
  return (
    <Box sx={{ maxWidth: 720, mx: "auto" }}>
      <Card>
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Stack spacing={3}>
            <Stack direction="row" spacing={2} alignItems="center">
              <LockResetIcon color="primary" sx={{ fontSize: 44 }} aria-hidden="true" />
              <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
                ¿Olvidó su contraseña?
              </Typography>
            </Stack>
            <Typography sx={{ fontSize: "1.1rem" }}>Siga estos pasos para recuperar el acceso a su cuenta:</Typography>
            <Box component="ol" sx={{ pl: 3, "& li": { mb: 1.5, fontSize: "1.1rem" } }}>
              <li>
                Comuníquese con su centro de salud o con la mesa de ayuda de Cuidarte+ al <strong>+56 2 2345 6789</strong> (lunes a viernes,
                de 9:00 a 18:00) o escriba a <strong>soporte@cuidarteplus.cl</strong>.
              </li>
              <li>Indique su nombre de usuario o su RUT. Por su seguridad, le harán preguntas para verificar su identidad.</li>
              <li>El administrador le asignará una contraseña temporal y le pedirá cambiarla al ingresar.</li>
              <li>
                Cree una contraseña nueva de al menos 12 caracteres que incluya una mayúscula, una minúscula, un número y un símbolo.
              </li>
            </Box>
            <Alert severity="info" sx={{ fontSize: "1rem" }}>
              Si ingresó una contraseña incorrecta 5 veces seguidas, su cuenta se bloquea durante 15 minutos para protegerla. Pasado ese
              tiempo puede volver a intentarlo.
            </Alert>
            <Alert severity="warning" sx={{ fontSize: "1rem" }}>
              Nadie de Cuidarte+ le pedirá su contraseña por teléfono ni por correo.
            </Alert>
            <Button component={RouterLink} to="/login" variant="contained" size="large" sx={{ alignSelf: "flex-start" }}>
              Volver a iniciar sesión
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
