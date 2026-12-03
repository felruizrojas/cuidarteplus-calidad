import { Formik, Form, Field, ErrorMessage } from "formik";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import bgRegistro from "../../assets/bg-registro.jpg";
import { toast } from "sonner";
import { Alert } from "@mui/material";
import Logo from "../../assets/logo.svg";
import LogoDuoc from "../../assets/logo-duoc.svg";
import HelpIcon from "@mui/icons-material/Help";
import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Typography,
} from "@mui/material";
import { loginSchema } from "../../validations/auth";
import { useState } from "react";

export default function Login() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();
  const [openDialog, setOpenDialog] = useState(false);
  const [errorLogin, setErrorLogin] = useState(null);

  // v2.0 (INC-42, INC-46): el error se muestra junto al formulario, en texto legible, una sola vez
  // y con una indicación de cómo resolverlo (no como notificación flotante lejos del formulario).
  const onSubmit = async (values) => {
    setErrorLogin(null);
    try {
      await login(values);
      toast.success("Sesión iniciada");
      navigate("/home", { replace: true });
    } catch (err) {
      const data = err?.response?.data;
      if (err?.response) {
        setErrorLogin({ titulo: data?.error || "No fue posible iniciar sesión", detalle: data?.glosa || "Revise sus datos e inténtelo nuevamente." });
      } else {
        setErrorLogin({ titulo: "Sin conexión", detalle: "No hay conexión con el servidor. Revise su conexión a internet e inténtelo nuevamente." });
      }
    }
  };

  const handleOpenDialog = () => {
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
  };

  return (
    <div className="min-h-screen w-full flex flex-row items-center justify-cente relative overflow-hidden p-0">
      <div
        className="fixed inset-0 w-full h-full bg-cover bg-center bg-no-repeat -z-10"
        style={{ backgroundImage: `url(${bgRegistro})` }}
      ></div>

      <main className="w-full md:w-6/12 min-h-screen relative z-10 bg-white flex items-center justify-center shadow-lg">
        <div className="p-8 w-full max-w-md">
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              mb: 8,
            }}
          >
            <img src={Logo} alt="Logo" width={200} />
          </Box>
          <h1 className="font-bold text-4xl text-center mb-6 text-primary">
            Iniciar Sesión
          </h1>
          <Formik
            initialValues={{ nombre_usuario: "", password: "" }}
            validationSchema={loginSchema}
            onSubmit={onSubmit}
          >
            {({ isSubmitting }) => (
              <Form className="space-y-6">
                <div>
                  <label
                    htmlFor="nombre_usuario"
                    className="block text-base font-medium text-gray-800 mb-2"
                  >
                    Nombre de usuario
                  </label>
                  <Field
                    id="nombre_usuario"
                    name="nombre_usuario"
                    type="text"
                    data-testid="input-nombre-usuario"
                    className="w-full px-3 py-3 text-base border border-gray-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent hover:border-secondary transition-colors"
                  />
                  <ErrorMessage
                    name="nombre_usuario"
                    component="div"
                    className="text-red-700 text-base mt-1" role="alert"
                  />
                </div>
                <div>
                  <label
                    htmlFor="password"
                    className="block text-base font-medium text-gray-800 mb-2"
                  >
                    Contraseña
                  </label>
                  <Field
                    id="password"
                    name="password"
                    type="password"
                    data-testid="input-password"
                    className="w-full px-3 py-3 text-base border border-gray-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent hover:border-secondary transition-colors"
                  />
                  <ErrorMessage
                    name="password"
                    component="div"
                    className="text-red-700 text-base mt-1" role="alert"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || isSubmitting}
                  data-testid="button-login"
                  className="w-full text-white mt-4 py-3 text-lg font-semibold bg-secondary rounded-lg hover:bg-primary hover:shadow-lg hover:-translate-y-0.5 disabled:bg-gray-500 disabled:text-gray-400 disabled:cursor-not-allowed transition-all duration-300"
                >
                  {loading ? "Ingresando..." : "Entrar"}
                </button>
                {errorLogin && (
                  <Alert severity="error" role="alert" data-testid="alerta-login" sx={{ fontSize: "1rem", mt: "12px !important" }}>
                    <strong>{errorLogin.titulo}.</strong> {errorLogin.detalle}
                  </Alert>
                )}
                <p className="text-center mt-2 text-base">
                  <Link
                    to="/recuperar-contrasena"
                    data-testid="link-recuperar"
                    className="text-primary font-semibold underline hover:text-secondary"
                  >
                    ¿Olvidó su contraseña?
                  </Link>
                </p>
                <p className="text-center mt-4 text-gray-700 text-base">
                  ¿No tienes cuenta?{" "}
                  <Link
                    to="/registro"
                    data-testid="link-registro"
                    className="text-primary font-semibold no-underline hover:text-secondary hover:underline"
                  >
                    Regístrate
                  </Link>
                </p>
              </Form>
            )}
          </Formik>
        </div>
      </main>

      {/* Botón fijo en la parte inferior izquierda */}
      <button
        type="button"
        onClick={handleOpenDialog}
        className="fixed bottom-6 left-6 z-20 px-4 py-2 bg-primary text-white rounded-lg shadow-lg hover:bg-secondary hover:shadow-xl transition-all duration-300 font-medium"
      >
        <HelpIcon className="mr-2 text-white" /> Guía inicial
      </button>

      {/* Dialog con la información */}
      <Dialog
        open={openDialog}
        onClose={handleCloseDialog}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          <Typography
            className="text-primary"
            variant="h5"
            component="div"
            fontWeight="bold"
          >
            Guía Inicial
          </Typography>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mb: 3 }}>
            <Typography
              variant="h6"
              component="h3"
              gutterBottom
              fontWeight="bold"
            >
              Perfiles de usuario
            </Typography>
            {/* v2.0: las credenciales de demostración ya no se publican en la pantalla de inicio de sesión */}
            <TableContainer component={Paper} sx={{ mt: 2, mb: 3 }}>
              <Table>
                <TableHead>
                  <TableRow sx={{ backgroundColor: "#f5f5f5" }}>
                    <TableCell sx={{ fontWeight: "bold" }}>Perfil</TableCell>
                    <TableCell sx={{ fontWeight: "bold" }}>Qué puede hacer</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell>Paciente</TableCell>
                    <TableCell>Ver y descargar sus exámenes y documentos</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Médico</TableCell>
                    <TableCell>Buscar y registrar pacientes y sus exámenes</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Administrador</TableCell>
                    <TableCell>Gestionar usuarios y revisar la auditoría</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
            <Typography>Si no tiene cuenta, regístrese con su RUT. Las cuentas de médico y administrador las crea el administrador del sistema.</Typography>
          </Box>

          <div className="flex flex-row gap-4">
            <div className="w-1/6 items-center justify-center text-end">
              <img src={LogoDuoc} alt="Logo" width={200} className="mx-auto" />
            </div>
            <div className="w-5/6 pl-10">
              <Box sx={{ mb: 3 }}>
                <Typography
                  variant="h6"
                  component="h3"
                  gutterBottom
                  fontWeight="bold"
                >
                  Acerca de este proyecto
                </Typography>
                <p className="text-sm mb-4 text-justify ">
                  Esta aplicación fue desarrollada para DUOC UC en el año 2025,
                  en el marco de la asignatura{" "}
                  <strong className="text-primary">
                    ISY1102 – Calidad y Seguridad en el Desarrollo de Software
                  </strong>
                  . Su objetivo es presentar a los estudiantes un caso realista
                  de desarrollo de software, que incorpore las características
                  propias de un sistema en producción y permita evaluar el
                  cumplimiento de estándares de calidad y seguridad.
                </p>
                <p className="text-sm">
                  El software contiene errores introducidos de manera
                  intencional con fines académicos, por lo que{" "}
                  <strong className="text-primary">
                    no debe ser utilizado en entornos de producción
                  </strong>
                  .
                </p>
              </Box>
              <Box>
                <Typography
                  variant="h6"
                  component="h3"
                  gutterBottom
                  fontWeight="bold"
                >
                  Docentes:
                </Typography>
                <ul className="text-sm m-0 pl-5 list-disc">
                  <li>Codiseñador Claudio Gonzalez Pauzoca</li>
                  <li>Codiseñador Luis Ponce Sánchez</li>
                </ul>
              </Box>
            </div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={handleCloseDialog}
            variant="contained"
            color="primary"
          >
            Cerrar
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
