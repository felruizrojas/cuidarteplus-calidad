import { Navigate, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function RequireAuth({ children }) {
  const { token } = useAuth()
  const location = useLocation()
  if (!token) return <Navigate to="/login" state={{ from: location }} replace />
  return children
}

// Estos guardias solo ocultan pantallas: la autorización real la aplica el backend en cada petición.
function NoAutorizado({ mensaje }) {
  return (
    <div role="alert" style={{ padding: 24, fontSize: '1.1rem' }}>
      <strong>No tiene acceso a esta sección.</strong> {mensaje}
    </div>
  )
}

export function RequireAdmin({ children }) {
  const { role } = useAuth()
  if (role !== 'admin') return <NoAutorizado mensaje="Solo el administrador puede verla." />
  return children
}

export function RequireMedico({ children }) {
  const { role } = useAuth()
  if (role !== 'medico' && role !== 'admin') {
    return <NoAutorizado mensaje="Solo el personal médico y el administrador pueden verla." />
  }
  return children
}

export function RequireAdminOrOwnUser({ children }) {
  const { role, user } = useAuth()
  const { id } = useParams()
  
  // Si es administrador, permitir acceso
  if (role === 'admin') return children
  
  // Si es otro rol, solo permitir si está editando su propio usuario
  if (user?.usuarioId && id && Number(user.usuarioId) === Number(id)) {
    return children
  }
  
  // No autorizado
  return <NoAutorizado mensaje="Solo puede editar su propia cuenta." />
}
