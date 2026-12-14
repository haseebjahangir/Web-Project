// Hides pages from the wrong roles. This is for convenience only:
// the API enforces every permission on the server (NFR3).

import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { Loading } from './ui.jsx'

export default function RoleGuard({ roles, requireVerified = false }) {
  const { user, ready } = useAuth()
  const location = useLocation()
  if (!ready) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  if (requireVerified && !user.isVerified) return <Navigate to="/pending" replace />
  return <Outlet />
}
