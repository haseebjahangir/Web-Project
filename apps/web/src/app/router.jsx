import HowWeCount from '../pages/HowWeCount.jsx'
import MapPage from '../pages/MapPage.jsx'
import { createBrowserRouter } from 'react-router-dom'
import Layout from '../components/Layout.jsx'
import RoleGuard from '../components/RoleGuard.jsx'

import Landing from '../pages/Landing.jsx'
import Browse from '../pages/Browse.jsx'
import ListingDetail from '../pages/ListingDetail.jsx'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import Pending from '../pages/Pending.jsx'
import NotFound from '../pages/NotFound.jsx'

import MyReservations from '../pages/recipient/MyReservations.jsx'

import ProviderDashboard from '../pages/provider/ProviderDashboard.jsx'
import ListingForm from '../pages/provider/ListingForm.jsx'
import ManageListing from '../pages/provider/ManageListing.jsx'
import Schedules from '../pages/provider/Schedules.jsx'

import VolunteerTasks from '../pages/volunteer/VolunteerTasks.jsx'

import AdminOverview from '../pages/admin/AdminOverview.jsx'
import Verifications from '../pages/admin/Verifications.jsx'
import Reports from '../pages/admin/Reports.jsx'
import Users from '../pages/admin/Users.jsx'
import Activity from '../pages/admin/Activity.jsx'

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/browse', element: <Browse /> },
      { path: '/map', element: <MapPage /> },
      { path: '/impact/how', element: <HowWeCount /> },
      { path: '/listings/:id', element: <ListingDetail /> },
      { path: '/login', element: <Login /> },
      { path: '/register', element: <Register /> },
      {
        element: <RoleGuard roles={['PROVIDER', 'ORGANIZATION']} />,
        children: [{ path: '/pending', element: <Pending /> }],
      },
      {
        element: <RoleGuard roles={['RECIPIENT', 'ORGANIZATION']} />,
        children: [{ path: '/me/reservations', element: <MyReservations /> }],
      },
      {
        element: <RoleGuard roles={['PROVIDER']} requireVerified />,
        children: [
          { path: '/provider', element: <ProviderDashboard /> },
          { path: '/provider/new', element: <ListingForm /> },
          { path: '/provider/listings/:id', element: <ManageListing /> },
          { path: '/provider/listings/:id/edit', element: <ListingForm /> },
          { path: '/provider/schedules', element: <Schedules /> },
        ],
      },
      {
        element: <RoleGuard roles={['VOLUNTEER']} />,
        children: [{ path: '/volunteer', element: <VolunteerTasks /> }],
      },
      {
        element: <RoleGuard roles={['ADMIN']} />,
        children: [
          { path: '/admin', element: <AdminOverview /> },
          { path: '/admin/verifications', element: <Verifications /> },
          { path: '/admin/reports', element: <Reports /> },
          { path: '/admin/users', element: <Users /> },
          { path: '/admin/activity', element: <Activity /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])
