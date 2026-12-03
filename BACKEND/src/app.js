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
// Log HTTP (NFR-SEG-6): no incluye cabeceras ni cuerpos (no se registran tokens ni contraseñas).
// Por defecto registra solo respuestas de error (≥ 400) y peticiones lentas (> 1 s); las acciones
// críticas y las alertas de seguridad quedan además en la tabla de auditoría. LOG_ACCESOS=todos
// registra todas las peticiones (útil para depurar; a alto volumen consume CPU del contenedor).
if (process.env.NODE_ENV !== "test") {
  const todos = process.env.LOG_ACCESOS === "todos";
  app.use((req, res, next) => {
    req.inicioMs = Date.now();
    next();
  });
  app.use(
    morgan(":remote-addr :method :url :status :response-time ms", {
      skip: (req, res) => !todos && res.statusCode < 400 && Date.now() - req.inicioMs < 1000,
    })
  );
}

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
// - El proceso principal aplica las migraciones pendientes UNA vez y luego levanta WEB_CONCURRENCY
//   procesos de trabajo que comparten el puerto (módulo cluster de Node): la API aprovecha varios
//   núcleos y, si un proceso cae, se reemplaza automáticamente (NFR-PERF-3, NFR-DIS-1).
// - Con WEB_CONCURRENCY=1 (por defecto fuera de Docker) funciona como un solo proceso.
if (require.main === module) {
  const cluster = require("cluster");
  const procesos = Math.max(1, Number.parseInt(process.env.WEB_CONCURRENCY || "1", 10) || 1);
  const escuchar = () => {
    const servidor = app.listen(config.puerto, () => {
      console.log(`cuidarteplus API v2.0 escuchando en puerto ${config.puerto} (pid ${process.pid})`);
    });
    // Las conexiones persistentes con Nginx (keepalive 60 s) deben durar más en Node que en Nginx;
    // si Node las cerrara antes, Nginx podría usar una conexión ya cerrada y responder 502
    servidor.keepAliveTimeout = 65000;
    servidor.headersTimeout = 66000;
    return servidor;
  };

  if (cluster.isPrimary) {
    const { migrar } = require("./migrar");
    migrar()
      .then(() => {
        if (procesos === 1) return escuchar();
        for (let i = 0; i < procesos; i++) cluster.fork();
        cluster.on("exit", (trabajador, codigo) => {
          console.error(`[cluster] el proceso ${trabajador.process.pid} terminó (código ${codigo}); se reemplaza`);
          cluster.fork();
        });
      })
      .catch((err) => {
        console.error("No se pudo preparar la base de datos:", err.message);
        process.exit(1);
      });
  } else {
    escuchar();
  }
}

module.exports = app;
