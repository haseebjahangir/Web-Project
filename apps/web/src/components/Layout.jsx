import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, X, Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/theme.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { api, SHOW_DEMO } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { timeAgo } from '../lib/time.js'
import DemoPanel from './DemoPanel.jsx'
import LiveToasts from './LiveToasts.jsx'
import Ticker from './Ticker.jsx'

const navByRole = {
  RECIPIENT: [['/browse', 'Find food'], ['/me/reservations', 'My reservations']],
  ORGANIZATION: [['/browse', 'Find food'], ['/me/reservations', 'My reservations'], ['/report', 'Report']],
  PROVIDER: [['/provider', 'My listings'], ['/provider/new', 'Post food'], ['/provider/schedules', 'Schedules'], ['/report', 'Report']],
  VOLUNTEER: [['/volunteer', 'Pickups'], ['/browse', 'Listings']],
  ADMIN: [['/admin', 'Overview'], ['/admin/verifications', 'Verifications'], ['/admin/reports', 'Reports'], ['/admin/users', 'Users'], ['/admin/activity', 'Activity'], ['/admin/errors', 'Errors']],
}

export const THEME_ICON = { light: Sun, dark: Moon, system: Monitor }
const THEME_LABEL = { light: 'Light theme', dark: 'Dark theme', system: 'Theme follows your device' }

/** Cycles light → dark → system. The label says what is on now and what a click does. */
function ThemeToggle() {
  const [preference, cycle] = useTheme()
  const Icon = THEME_ICON[preference]
  return (
    <button onClick={cycle} className="flex h-10 w-10 items-center justify-center rounded-md hover:bg-leaf"
      aria-label={`${THEME_LABEL[preference]}. Change theme`} title={THEME_LABEL[preference]}>
      <Icon size={19} aria-hidden="true" />
    </button>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-display text-xl font-extrabold text-basil">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M6 4h14l8 8v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#FFCE3A" />
        <circle cx="20" cy="10" r="2.5" fill="#1E4D3B" />
        <path d="M10 17a6 6 0 1 0 6-6" stroke="#1E4D3B" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
      FoodLoop
    </Link>
  )
}

function Notifications() {
  const [open, setOpen] = useState(false)
  const { data } = useApi(() => api.notifications(), [], { interval: 20000 })
  const navigate = useNavigate()
  const unread = data?.unread || 0

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && unread) api.readNotifications().catch(() => {})
  }

  return (
    <div className="relative">
      <button
        onClick={toggle}
        className="relative flex h-10 w-10 items-center justify-center rounded-md hover:bg-leaf"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
      >
        <Bell size={20} />
        {unread > 0 && (
          <span className="tabular absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-tomato px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] nb nb-lg rounded-lg bg-paper">
          <p className="border-b border-line px-4 py-3 font-bold">Notifications</p>
          <ul className="max-h-96 overflow-y-auto">
            {(data?.items || []).length === 0 && <li className="px-4 py-6 text-muted">Nothing new.</li>}
            {(data?.items || []).map((n) => (
              <li key={n.id}>
                <button
                  className="w-full border-b border-line/60 px-4 py-3 text-left hover:bg-crate"
                  onClick={() => {
                    setOpen(false)
                    if (n.link) navigate(n.link)
                  }}
                >
                  <p className={`text-sm ${n.read ? 'text-muted' : 'font-bold text-ink'}`}>{n.message}</p>
                  <p className="mt-1 text-xs text-muted">{timeAgo(n.createdAt)}</p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const location = useLocation()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const links = [...(user ? navByRole[user.role] || [] : [['/browse', 'Find food']]), ['/map', 'Live map']]

  const linkClass = ({ isActive }) =>
    `whitespace-nowrap rounded-md border-2 px-3 py-1.5 font-bold ${isActive ? 'border-ink bg-sticker text-ink shadow-nb-sm' : 'border-transparent text-ink hover:text-basil'}`

  const doLogout = async () => {
    await logout()
    navigate('/')
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-paper focus:p-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 print:hidden border-b-2 border-ink bg-crate/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Logo />
          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/provider' || to === '/admin'} className={linkClass}>{label}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <>
                <Notifications />
                <span className="hidden whitespace-nowrap text-sm text-muted lg:inline">{user.displayName}</span>
                <button onClick={doLogout} className="hidden h-10 items-center gap-1 whitespace-nowrap rounded-md px-3 font-bold hover:bg-leaf md:flex">
                  <LogOut size={18} /> Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="hidden rounded-md px-3 py-2 font-bold hover:text-basil sm:block">Log in</Link>
                <Link to="/register" className="rounded-md bg-basil px-4 py-2 font-bold text-white hover:bg-basil-dark">Sign up</Link>
              </>
            )}
            <button className="flex h-10 w-10 items-center justify-center rounded-md hover:bg-leaf md:hidden" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" aria-expanded={menuOpen}>
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="border-t border-line bg-paper px-4 py-3 md:hidden" aria-label="Mobile">
            <div className="flex flex-col gap-1">
              {links.map(([to, label]) => (
                <NavLink key={to} to={to} end className={linkClass} onClick={() => setMenuOpen(false)}>{label}</NavLink>
              ))}
              {user ? (
                <button onClick={doLogout} className="rounded-md px-3 py-2 text-left font-bold">Log out ({user.displayName})</button>
              ) : (
                <NavLink to="/login" className={linkClass} onClick={() => setMenuOpen(false)}>Log in</NavLink>
              )}
            </div>
          </nav>
        )}
      </header>
      <div className="print:hidden"><Ticker /></div>

      <main id="main" className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10 ${SHOW_DEMO ? 'pb-20 sm:pb-20' : ''}`}>
        {/* Keyed by path: each page fades and rises in (index.css .fl-page). */}
        <div key={location.pathname} className="fl-page"><Outlet /></div>
      </main>

      <footer className="border-t border-line print:hidden">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted sm:flex-row sm:justify-between">
          <p>FoodLoop, an Islamabad pilot for CSC336 Web Technologies at COMSATS</p>
          <p className="flex flex-wrap gap-x-4">
            <Link to="/leaderboard" className="font-bold text-basil underline-offset-2 hover:underline">Leaderboard</Link>
            <Link to="/impact/how" className="font-bold text-basil underline-offset-2 hover:underline">How we count</Link>
            <Link to="/status" className="font-bold text-basil underline-offset-2 hover:underline">Status</Link>
          </p>
          <p>Providers are responsible for food suitability. Report anything that looks wrong.</p>
        </div>
      </footer>
      <div className="print:hidden">
        <DemoPanel />
        <LiveToasts />
      </div>
    </div>
  )
}
