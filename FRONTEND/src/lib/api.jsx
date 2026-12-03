import axios from "axios";
import { toast } from "sonner";

// v2.0: la API se consume por el mismo origen HTTPS (Nginx publica el backend en /api)
const API_URL = import.meta.env.VITE_API_URL || "/api";

export const api = axios.create({
  baseURL: API_URL,
});

// Cliente sin interceptores para renovar la sesión (evita ciclos de reintento)
const apiSesion = axios.create({ baseURL: API_URL });

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

// Rutas públicas que nunca llevan token
const esPublica = (url = "") => /\/autenticacion\/(login|registro|refresh)$/.test(url);

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token && !esPublica(config.url)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Renovación del token de acceso (15 min) con el refresh token (RF-1.2).
// Si varias peticiones fallan a la vez con 401, se renueva una sola vez y todas se reintentan.
let renovacionEnCurso = null;

async function renovarSesion() {
  const refresh = localStorage.getItem("refresh_token");
  if (!refresh) throw new Error("sin refresh token");
  const { data } = await apiSesion.post("/autenticacion/refresh", { refresh_token: refresh });
  localStorage.setItem("token", data.token);
  localStorage.setItem("refresh_token", data.refresh_token);
  setAuthToken(data.token);
  window.dispatchEvent(new CustomEvent("sesion-renovada", { detail: data.token }));
  return data.token;
}

function cerrarSesionLocal(mensaje) {
  localStorage.removeItem("token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("user");
  setAuthToken(null);
  window.dispatchEvent(new Event("sesion-expirada"));
  if (mensaje) toast.info(mensaje, { id: "sesion-expirada" });
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const status = error.response?.status;

    if (status === 401 && !original._reintento && !esPublica(original.url) && localStorage.getItem("refresh_token")) {
      original._reintento = true;
      try {
        renovacionEnCurso = renovacionEnCurso || renovarSesion();
        const token = await renovacionEnCurso;
        original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
        return api(original);
      } catch {
        cerrarSesionLocal("Su sesión expiró. Por seguridad, inicie sesión nuevamente.");
        return Promise.reject(error);
      } finally {
        renovacionEnCurso = null;
      }
    }

    // Errores que la pantalla de inicio de sesión muestra junto al formulario (no como notificación)
    if (original.silencioso) return Promise.reject(error);

    if (error.response) {
      const { data } = error.response;
      if (data && data.error && data.glosa) {
        toast.error(data.error, { description: data.glosa, duration: 6000 });
      } else if (data && data.error) {
        toast.error(data.error);
      } else {
        toast.error(`No fue posible completar la acción (código ${status}). Inténtelo nuevamente.`);
      }
    } else if (error.request) {
      toast.error("No hay conexión con el servidor. Revise su conexión a internet e inténtelo nuevamente.");
    } else {
      toast.error("Ocurrió un error inesperado. Inténtelo nuevamente.");
    }
    return Promise.reject(error);
  }
);
