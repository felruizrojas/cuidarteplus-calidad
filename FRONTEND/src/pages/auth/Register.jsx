import { Formik, Form, Field, ErrorMessage } from "formik";
import { api } from "../../lib/api.jsx";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import bgRegistro from "../../assets/bg-registro.jpg";
import { formatRut, RutFormat } from "@fdograph/rut-utilities";
import { normalizeRut } from "../../lib/utils";
import { registroSchema } from "../../validations/auth";
import { REGLAS_CONTRASENA } from "../../validations/comunes";

// Registro de pacientes (RF-2.1).
// v2.0: política de contraseñas visible mientras se escribe (INC-02), validación del dígito verificador
// del RUT (INC-01) y consentimiento informado explícito con enlace a la Política de Privacidad, que es
// pública (Ley 19.628 y Ley 21.719, INC-35).
const campo =
  "w-full px-3 py-3 text-base border border-gray-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent hover:border-secondary transition-colors";
const etiqueta = "block text-base font-medium text-gray-800 mb-2";
const error = "text-red-700 text-base mt-1";

export default function Register() {
  const navigate = useNavigate();

  const onSubmit = async (values, { setSubmitting }) => {
    try {
      await api.post("/autenticacion/registro", {
        nombre_usuario: values.nombre_usuario.trim(),
        password: values.contrasena_hash,
        correo: values.correo.trim(),
        rut: values.rut ? normalizeRut(values.rut) : undefined,
        acepta_privacidad: values.acepta_privacidad,
      });
      toast.success("Cuenta creada correctamente. Ahora puede iniciar sesión.");
      navigate("/login");
    } catch {
      // El interceptor muestra el motivo (usuario o RUT ya registrado, contraseña débil, etc.)
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row relative overflow-hidden p-0">
      <div
        className="fixed inset-0 w-full h-full bg-cover bg-center bg-no-repeat -z-10"
        style={{ backgroundImage: `url(${bgRegistro})` }}
      ></div>

      <main className="w-full md:w-6/12 min-h-screen relative z-10 bg-white flex items-center justify-center shadow-lg overflow-y-auto">
        <div className="px-8 py-8 md:py-6 w-full max-w-2xl my-auto">
          <h1 className="font-bold text-4xl text-center mb-2 text-primary">Registro de Paciente</h1>
          <p className="text-center text-gray-700 text-base mb-8">Cree su cuenta para acceder a sus resultados médicos</p>

          <Formik
            initialValues={{ nombre_usuario: "", correo: "", rut: "", contrasena_hash: "", confirmar_contrasena: "", acepta_privacidad: false }}
            validationSchema={registroSchema}
            onSubmit={onSubmit}
          >
            {({ setFieldValue, values, isSubmitting }) => (
              <Form className="space-y-5" noValidate>
                <div>
                  <label htmlFor="nombre_usuario" className={etiqueta}>
                    Nombre de usuario
                  </label>
                  <Field id="nombre_usuario" name="nombre_usuario" type="text" autoComplete="username" data-testid="input-registro-nombre-usuario" className={campo} />
                  <ErrorMessage name="nombre_usuario" component="div" className={error} />
                </div>

                <div>
                  <label htmlFor="correo" className={etiqueta}>
                    Correo electrónico
                  </label>
                  <Field id="correo" name="correo" type="email" autoComplete="email" data-testid="input-registro-correo" className={campo} />
                  <ErrorMessage name="correo" component="div" className={error} />
                </div>

                <div>
                  <label htmlFor="rut" className={etiqueta}>
                    RUT (opcional, para vincular su ficha clínica)
                  </label>
                  <Field
                    id="rut"
                    name="rut"
                    type="text"
                    placeholder="Ej: 12.345.678-5"
                    data-testid="input-registro-rut"
                    className={campo}
                    onBlur={(e) => e.target.value && setFieldValue("rut", formatRut(e.target.value, RutFormat.DOTS_DASH))}
                  />
                  <ErrorMessage name="rut" component="div" className={error} />
                </div>

                <div>
                  <label htmlFor="contrasena_hash" className={etiqueta}>
                    Contraseña
                  </label>
                  <Field
                    id="contrasena_hash"
                    name="contrasena_hash"
                    type="password"
                    autoComplete="new-password"
                    aria-describedby="reglas-contrasena"
                    data-testid="input-registro-password"
                    className={campo}
                  />
                  <ul id="reglas-contrasena" className="mt-2 space-y-1 text-base" aria-label="Requisitos de la contraseña">
                    {REGLAS_CONTRASENA.map((r) => {
                      const ok = r.prueba(values.contrasena_hash || "");
                      return (
                        <li key={r.id} className={ok ? "text-green-800" : "text-gray-700"}>
                          <span aria-hidden="true">{ok ? "✓" : "○"}</span> {r.texto}
                          <span className="sr-only">{ok ? " (cumplido)" : " (pendiente)"}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <ErrorMessage name="contrasena_hash" component="div" className={error} />
                </div>

                <div>
                  <label htmlFor="confirmar_contrasena" className={etiqueta}>
                    Repita la contraseña
                  </label>
                  <Field
                    id="confirmar_contrasena"
                    name="confirmar_contrasena"
                    type="password"
                    autoComplete="new-password"
                    data-testid="input-registro-confirmar"
                    className={campo}
                  />
                  <ErrorMessage name="confirmar_contrasena" component="div" className={error} />
                </div>

                <div className="rounded-lg border border-gray-300 p-4 bg-gray-50">
                  <label htmlFor="acepta_privacidad" className="flex items-start gap-3 text-base text-gray-800 cursor-pointer">
                    <Field
                      id="acepta_privacidad"
                      name="acepta_privacidad"
                      type="checkbox"
                      data-testid="check-registro-privacidad"
                      className="mt-1 h-6 w-6 accent-primary flex-shrink-0"
                    />
                    <span>
                      He leído y acepto la{" "}
                      <Link to="/politica-privacidad" target="_blank" className="text-primary font-semibold underline">
                        Política de Privacidad
                      </Link>{" "}
                      y autorizo el tratamiento de mis datos personales y de salud para gestionar mis exámenes médicos,
                      conforme a la Ley 19.628 y la Ley 21.719 de protección de datos personales.
                    </span>
                  </label>
                  <p className="mt-2 text-base text-gray-700">
                    <strong>Finalidad del tratamiento:</strong> registrar y mostrarle sus exámenes médicos y permitir que el personal
                    de salud autorizado los revise. Sus datos no se usan con fines comerciales ni se ceden a terceros.
                  </p>
                  <ErrorMessage name="acepta_privacidad" component="div" className={error} />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="button-registro-crear-cuenta"
                  className="w-full text-white py-3 text-lg font-semibold bg-secondary rounded-lg hover:bg-primary hover:shadow-lg disabled:bg-gray-500 disabled:cursor-not-allowed transition-all duration-300"
                >
                  {isSubmitting ? "Creando cuenta..." : "Crear cuenta"}
                </button>
                <p className="text-center text-gray-700 text-base">
                  ¿Ya tiene cuenta?{" "}
                  <Link to="/login" data-testid="link-login" className="text-primary font-semibold underline hover:text-secondary">
                    Inicie sesión
                  </Link>
                </p>
              </Form>
            )}
          </Formik>
        </div>
      </main>
    </div>
  );
}
