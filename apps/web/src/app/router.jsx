import { createBrowserRouter } from 'react-router-dom'
import Layout from '../components/Layout.jsx'
import RoleGuard from '../components/RoleGuard.jsx'
import Landing from '../pages/Landing.jsx'

// Every page but the home page loads when first visited, so the first load stays small.
const page = (load) => ({ lazy: async () => ({ Component: (await load()).default }) })

export const router = createBrowserRouter([
  // Presenter mode fills the screen: no header or footer.
  { path: '/present', ...page(() => import('../pages/Presenter.jsx')) },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/browse', ...page(() => import('../pages/Browse.jsx')) },
      { path: '/map', ...page(() => import('../pages/MapPage.jsx')) },
      { path: '/impact/how', ...page(() => import('../pages/HowWeCount.jsx')) },
      { path: '/leaderboard', ...page(() => import('../pages/Leaderboard.jsx')) },
      { path: '/story/:id', ...page(() => import('../pages/Story.jsx')) },
      { path: '/status', ...page(() => import('../pages/Status.jsx')) },
      { path: '/listings/:id', ...page(() => import('../pages/ListingDetail.jsx')) },
      { path: '/login', ...page(() => import('../pages/Login.jsx')) },
      { path: '/register', ...page(() => import('../pages/Register.jsx')) },
      {
        element: <RoleGuard roles={['PROVIDER', 'ORGANIZATION']} />,
        children: [
          { path: '/pending', ...page(() => import('../pages/Pending.jsx')) },
          { path: '/report', ...page(() => import('../pages/ImpactReport.jsx')) },
        ],
      },
      {
        element: <RoleGuard roles={['RECIPIENT', 'ORGANIZATION']} />,
        children: [{ path: '/me/reservations', ...page(() => import('../pages/recipient/MyReservations.jsx')) }],
      },
      {
        element: <RoleGuard roles={['PROVIDER']} requireVerified />,
        children: [
          { path: '/provider', ...page(() => import('../pages/provider/ProviderDashboard.jsx')) },
          { path: '/provider/new', ...page(() => import('../pages/provider/ListingForm.jsx')) },
          { path: '/provider/bulk', ...page(() => import('../pages/provider/BulkPost.jsx')) },
          { path: '/provider/listings/:id', ...page(() => import('../pages/provider/ManageListing.jsx')) },
          { path: '/provider/listings/:id/edit', ...page(() => import('../pages/provider/ListingForm.jsx')) },
          { path: '/provider/schedules', ...page(() => import('../pages/provider/Schedules.jsx')) },
        ],
      },
      {
        element: <RoleGuard roles={['VOLUNTEER']} />,
        children: [{ path: '/volunteer', ...page(() => import('../pages/volunteer/VolunteerTasks.jsx')) }],
      },
      {
        element: <RoleGuard roles={['ADMIN']} />,
        children: [
          { path: '/admin', ...page(() => import('../pages/admin/AdminOverview.jsx')) },
          { path: '/admin/verifications', ...page(() => import('../pages/admin/Verifications.jsx')) },
          { path: '/admin/reports', ...page(() => import('../pages/admin/Reports.jsx')) },
          { path: '/admin/users', ...page(() => import('../pages/admin/Users.jsx')) },
          { path: '/admin/activity', ...page(() => import('../pages/admin/Activity.jsx')) },
          { path: '/admin/errors', ...page(() => import('../pages/admin/Errors.jsx')) },
        ],
      },
      { path: '*', ...page(() => import('../pages/NotFound.jsx')) },
    ],
  },
])
