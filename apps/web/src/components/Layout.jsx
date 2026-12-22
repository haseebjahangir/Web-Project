import { LanguageSwitch, useLanguage } from '../lib/i18n.jsx'
import { pageLanguage } from '../lib/i18n.js'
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
  RECIPIENT: [['/browse', 'nav.findFood'], ['/me/reservations', 'nav.myReservations']],
  ORGANIZATION: [['/browse', 'nav.findFood'], ['/me/reservations', 'nav.myReservations'], ['/report', 'nav.report']],
  PROVIDER: [['/provider', 'nav.myListings'], ['/provider/new', 'nav.postFood'], ['/provider/schedules', 'nav.schedules'], ['/report', 'nav.report']],
  VOLUNTEER: [['/volunteer', 'nav.pickups'], ['/browse', 'nav.listings']],
  ADMIN: [['/admin', 'nav.overview'], ['/admin/verifications', 'nav.verifications'], ['/admin/reports', 'nav.reports'], ['/admin/users', 'nav.users'], ['/admin/activity', 'nav.activity'], ['/admin/errors', 'nav.errors']],
}

export const THEME_ICON = { light: Sun, dark: Moon, system: Monitor }
const THEME_LABEL = { light: 'Light theme', dark: 'Dark theme', system: 'Theme follows your device' }

/** Cycles light → dark → system. The label says what is on now and what a click does. */
function ThemeToggle() {
  const [preference, cycle] = useTheme()
  const Icon = THEME_ICON[preference]
  return (
    <button onClick={cycle} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-leaf"
      aria-label={`${THEME_LABEL[preference]}. Change theme`} title={THEME_LABEL[preference]}>
      <Icon size={19} aria-hidden="true" />
    </button>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex h-10 min-w-10 shrink-0 items-center gap-2 font-display text-xl font-extrabold text-basil">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M6 4h14l8 8v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#FFCE3A" />
        <circle cx="20" cy="10" r="2.5" fill="#1E4D3B" />
        <path d="M10 17a6 6 0 1 0 6-6" stroke="#1E4D3B" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
      {/* The narrowest phones (under 360px) show the mark alone; the name stays for screen readers. */}
      <span className="max-[359px]:sr-only">FoodLoop</span>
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
    <div className="shrink-0 sm:relative">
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
        <div className="absolute inset-x-4 top-full z-40 mt-2 nb sm:left-auto sm:right-0 sm:w-88 nb-lg rounded-lg bg-paper">
          <p className="border-b border-line px-4 py-3 font-bold">Notifications</p>
          <ul className="max-h-96 overflow-y-auto">
            {(data?.items || []).length === 0 && <li className="px-4 py-6 text-muted">Nothing new.</li>}
            {(data?.items || []).map((n) => (
              <li key={n.id}>
                <button
                  className="w-full border-b border-line/60 px-4 py-3 text-start hover:bg-crate"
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
  const { t, lang } = useLanguage()
  // The full menu needs room (Urdu labels are wider still); below that, the menu button.
  const bp = lang === 'ur' ? { show: 'xl:flex', hide: 'xl:hidden' } : { show: 'lg:flex', hide: 'lg:hidden' }
  const links = [...(user ? navByRole[user.role] || [] : [['/browse', 'nav.findFood']]), ['/map', 'nav.liveMap']].map(([to, key]) => [to, t(key)])

  const linkClass = ({ isActive }) =>
    `whitespace-nowrap rounded-md border-2 px-3 py-1.5 font-bold ${isActive ? 'border-ink bg-sticker text-ink shadow-nb-sm' : 'border-transparent text-ink hover:text-basil'}`

  const doLogout = async () => {
    await logout()
    navigate('/')
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-paper focus:p-2">
        {t('skip')}
      </a>
      <header className="sticky top-0 z-30 print:hidden border-b-2 border-ink bg-crate/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4">
          <Logo />
          <nav className={`ms-4 hidden items-center gap-1 ${bp.show}`} aria-label="Main">
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/provider' || to === '/admin'} className={linkClass}>{label}</NavLink>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-0.5 sm:gap-2">
            <LanguageSwitch />
            <ThemeToggle />
            {user ? (
              <>
                <Notifications />
                <span className="hidden whitespace-nowrap text-sm text-muted xl:inline">{user.displayName}</span>
                <button onClick={doLogout} className={`hidden h-10 items-center gap-1 whitespace-nowrap rounded-md px-3 font-bold hover:bg-leaf ${bp.show}`}>
                  <LogOut size={18} /> {t('auth.logOut')}
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="hidden whitespace-nowrap rounded-md px-3 py-2 font-bold hover:text-basil sm:block">{t('auth.logIn')}</Link>
                <Link to="/register" className="hidden whitespace-nowrap rounded-md bg-basil px-4 py-2 font-bold text-white hover:bg-basil-dark sm:block">{t('auth.signUp')}</Link>
              </>
            )}
            <button className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-leaf ${bp.hide}`} onClick={() => setMenuOpen((o) => !o)} aria-label={t('menu')} aria-expanded={menuOpen}>
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className={`border-t border-line bg-paper px-4 py-3 ${bp.hide}`} aria-label="Mobile">
            <div className="flex flex-col gap-1">
              {links.map(([to, label]) => (
                <NavLink key={to} to={to} end className={linkClass} onClick={() => setMenuOpen(false)}>{label}</NavLink>
              ))}
              {user ? (
                <button onClick={doLogout} className="rounded-md px-3 py-2 text-start font-bold">{t('auth.logOut')} ({user.displayName})</button>
              ) : (
                <>
                  <NavLink to="/login" className={linkClass} onClick={() => setMenuOpen(false)}>{t('auth.logIn')}</NavLink>
                  <Link to="/register" onClick={() => setMenuOpen(false)} className="mt-1 rounded-md bg-basil px-4 py-2.5 text-center font-bold text-white hover:bg-basil-dark sm:hidden">{t('auth.signUp')}</Link>
                </>
              )}
            </div>
          </nav>
        )}
      </header>
      {/* The ticker is live English data scrolling one way: keep it left to right in Urdu too. */}
      <div className="print:hidden" dir="ltr"><Ticker /></div>

      <main id="main" {...pageLanguage(lang, location.pathname)} className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10 ${SHOW_DEMO ? 'pb-20 sm:pb-20' : ''}`}>
        {/* Keyed by path: each page fades and rises in (index.css .fl-page). */}
        <div key={location.pathname} className="fl-page"><Outlet /></div>
      </main>

      <footer className="border-t border-line print:hidden">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted sm:flex-row sm:justify-between">
          <p>{t('footer.tagline')}</p>
          <p className="flex flex-wrap gap-x-4">
            <Link to="/leaderboard" className="font-bold text-basil underline-offset-2 hover:underline">{t('footer.leaderboard')}</Link>
            <Link to="/impact/how" className="font-bold text-basil underline-offset-2 hover:underline">{t('footer.howWeCount')}</Link>
            <Link to="/status" className="font-bold text-basil underline-offset-2 hover:underline">{t('footer.status')}</Link>
          </p>
          <p>{t('footer.safety')}</p>
        </div>
      </footer>
      <div className="print:hidden">
        <DemoPanel />
        <LiveToasts />
      </div>
    </div>
  )
}
