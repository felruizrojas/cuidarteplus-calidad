import { useEffect, useMemo, useState } from "react";
import { api, setAuthToken } from "../lib/api";
import { AuthContext } from "./authContextInstance";
import { jwtDecode } from "jwt-decode";

// El rol que muestra la interfaz se toma del token, pero la autorización real la decide SIEMPRE el
// backend en cada petición (los roles se leen de la base de datos). Cambiar el localStorage no da
// permisos adicionales: solo cambia qué botones se ven.
function datosDelToken(token, nombre_usuario) {
  try {
    return { nombre_usuario, ...jwtDecode(token) };
  } catch {
    return null;
  }
}

export default function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem("token") || null);
  const [user, setUser] = useState(() => {
    const u = localStorage.getItem("user");
    return u ? JSON.parse(u) : null;
  });
  const [loading, setLoading] = useState(false);

  const role = useMemo(() => {
    if (user?.rolNombre) return user.rolNombre.toLowerCase().trim();
    if (Array.isArray(user?.roles) && user.roles.length > 0) return user.roles[0].nombre?.toLowerCase().trim() || null;
    return null;
  }, [user]);

  useEffect(() => {
    setAuthToken(token);
  }, [token]);

  // Sincroniza el estado cuando el interceptor renueva o cierra la sesión
  useEffect(() => {
    const renovada = (e) => setToken(e.detail);
    const expirada = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener("sesion-renovada", renovada);
    window.addEventListener("sesion-expirada", expirada);
    return () => {
      window.removeEventListener("sesion-renovada", renovada);
      window.removeEventListener("sesion-expirada", expirada);
    };
  }, []);

  const login = async ({ nombre_usuario, password }) => {
    setLoading(true);
    try {
      // "silencioso": el formulario muestra el error junto a los campos, no como notificación flotante
      const { data } = await api.post("/autenticacion/login", { nombre_usuario, password }, { silencioso: true });
      localStorage.setItem("token", data.token);
      localStorage.setItem("refresh_token", data.refresh_token);
      setAuthToken(data.token);
      setToken(data.token);
      const userData = datosDelToken(data.token, nombre_usuario);
      setUser(userData);
      localStorage.setItem("user", JSON.stringify(userData));
    } finally {
      setLoading(false);
    }
  };

  // RF-1.2: el cierre de sesión revoca la sesión en el servidor (el token deja de servir)
  const logout = async () => {
    try {
      if (localStorage.getItem("token")) await api.post("/autenticacion/logout", null, { silencioso: true });
    } catch {
      // aunque el servidor no responda, la sesión local se cierra igual
    }
    setToken(null);
    setUser(null);
    localStorage.removeItem("token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user");
    setAuthToken(null);
  };

  const value = useMemo(() => ({ token, user, role, loading, login, logout }), [token, user, role, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
