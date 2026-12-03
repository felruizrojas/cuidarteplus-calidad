const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const swaggerUi = require("swagger-ui-express");

const config = require("./config");
const { pool } = require("./db");
const { noEncontrado, manejadorErrores } = require("./middleware/errores");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const pacientesRoutes = require("./routes/pacientes");
const examenesRoutes = require("./routes/examenes");
const documentosRoutes = require("./routes/documentos");
const tipoExamenRoutes = require("./routes/tipo-examen");
const auditRoutes = require("./routes/audit");
const rolesRoutes = require("./routes/roles");

const app = express();
app.set("trust proxy", config.confiarProxy);
app.disable("x-powered-by");

// Encabezados de seguridad (CSP, anti-clickjacking, nosniff, HSTS) y CORS restringido al frontend (INC-21)
app.use(helmet());
app.use(cors({ origin: config.urlFrontend }));
app.use(express.json({ limit: "100kb" }));
// El log HTTP no incluye cabeceras ni cuerpos (no se registran tokens ni contraseñas, NFR-SEG-6)
if (process.env.NODE_ENV !== "test") app.use(morgan(":remote-addr :method :url :status :response-time ms"));

// Limitación general de peticiones por IP (CWE-770). El límite se ajusta por entorno (RATE_LIMIT_MAX).
app.use(
  rateLimit({
    windowMs: config.limites.ventanaMs,
    limit: config.limites.maxPorVentana,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiadas solicitudes", glosa: "Se superó el número de solicitudes permitidas. Espere un momento e inténtelo nuevamente." },
  })
);

// Estado del servicio para el healthcheck de Docker (INC-41): verifica también la base de datos
app.get("/salud", async (req, res) => {
  try {
    await pool.query("SELECT 1 FROM schema_migraciones LIMIT 1");
    res.json({ estado: "ok" });
  } catch {
    res.status(503).json({ estado: "sin conexión a la base de datos" });
  }
});

app.get("/", (req, res) => {
  res.json({ name: "cuidarteplus", version: "2.0.0", status: "ok" });
});

app.use("/autenticacion", authRoutes);
app.use("/usuarios", userRoutes);
app.use("/pacientes", pacientesRoutes);
app.use("/examenes", examenesRoutes);
app.use("/documentos", documentosRoutes);
app.use("/tipo-examen", tipoExamenRoutes);
app.use("/auditoria", auditRoutes);
app.use("/roles", rolesRoutes);

const openapi = require("./openapi.json");
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));
app.get("/openapi.json", (req, res) => {
  res.json(openapi);
});

app.use(noEncontrado);
app.use(manejadorErrores);

// Solo encendemos el servidor si este archivo se ejecuta directamente (node src/app.js).
// Antes de atender peticiones se aplican las migraciones pendientes de la base de datos.
if (require.main === module) {
  const { migrar } = require("./migrar");
  migrar()
    .then(() => {
      app.listen(config.puerto, () => {
        console.log(`cuidarteplus API v2.0 escuchando en puerto ${config.puerto}`);
      });
    })
    .catch((err) => {
      console.error("No se pudo preparar la base de datos:", err.message);
      process.exit(1);
    });
}

module.exports = app;
