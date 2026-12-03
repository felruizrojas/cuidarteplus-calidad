import { Link as RouterLink, Outlet } from "react-router-dom";
import { AppBar, Box, Button, Container, Toolbar } from "@mui/material";
import { useAuth } from "../hooks/useAuth";
import Layout from "./Layout";
import Logo from "../assets/logo.svg";

// Páginas informativas (política de privacidad, términos, ayuda, recuperación de contraseña).
// v2.0: son públicas (INC-35): un visitante debe poder leer la política ANTES de registrarse.
// Con sesión iniciada se muestran dentro del diseño normal de la aplicación.
export default function InfoLayout() {
  const { token } = useAuth();
  if (token) return <Layout />;
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "#f2f2f2" }}>
      <AppBar position="static" color="inherit" elevation={0}>
        <Toolbar sx={{ justifyContent: "space-between" }}>
          <Box component={RouterLink} to="/login" aria-label="Ir al inicio de sesión de Cuidarte+">
            <img src={Logo} alt="Cuidarte+" height={32} width={140} />
          </Box>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button component={RouterLink} to="/registro" variant="outlined">
              Crear cuenta
            </Button>
            <Button component={RouterLink} to="/login" variant="contained">
              Iniciar sesión
            </Button>
          </Box>
        </Toolbar>
      </AppBar>
      <Container component="main" maxWidth="lg" sx={{ py: 4, flex: 1 }}>
        <Outlet />
      </Container>
    </Box>
  );
}
