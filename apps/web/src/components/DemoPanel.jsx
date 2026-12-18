// Floating demo controls for the viva: switch accounts in one click, skip time to show
// expiry and no-shows, and reset the data. Shown in development and mock mode only.

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FlaskConical, Play, Square, X } from 'lucide-react'
import { USE_MOCK, SHOW_DEMO, api } from '../lib/api.js'
import { homeFor, useAuth } from '../auth/AuthContext.jsx'
import { useToast } from './Toast.jsx'
import { onReconnect, useLive } from '../lib/live.js'

// Accounts created by apps/api/prisma/seed.js (real API) or mocks/seed.js (mock mode).
export const DEMO_PASSWORD = USE_MOCK ? 'demo1234' : 'foodloop123'
export const DEMO_ACCOUNTS = USE_MOCK
  ? [
      ['admin@foodloop.pk', 'Admin'],
      ['grill@demo.pk', 'Karachi Grill House (provider)'],
      ['bakery@demo.pk', 'Daily Bread Bakery (provider)'],
      ['hotel@demo.pk', 'Margalla View (provider, pending)'],
      ['hope@demo.pk', 'Hope Food Bank (organization)'],
      ['rizq@demo.pk', 'Rizq Kitchen (organization)'],
      ['ayesha@demo.pk', 'Ayesha (individual)'],
      ['bilal@demo.pk', 'Bilal (individual)'],
      ['usman@demo.pk', 'Usman (volunteer)'],
      ['sana@demo.pk', 'Sana (volunteer)'],
    ]
  : [
      ['admin@foodloop.test', 'Admin'],
      ['karachigrill@foodloop.test', 'Karachi Grill (provider)'],
      ['crust@foodloop.test', 'Crust & Crumb Bakery (provider)'],
      ['freshmart@foodloop.test', 'FreshMart (provider)'],
      ['pending.hotel@foodloop.test', 'Capital Grand Hotel (provider, pending)'],
      ['hope@foodloop.test', 'Hope Food Bank (organization)'],
      ['rizq@foodloop.test', 'Rizq Kitchen (organization)'],
      ['pending.ngo@foodloop.test', 'Roshan Raah (organization, pending)'],
      ['ayesha@foodloop.test', 'Ayesha (individual)'],
      ['hamza@foodloop.test', 'Hamza (individual)'],
      ['omar@foodloop.test', 'Omar (individual, 2 strikes)'],
      ['zainab@foodloop.test', 'Zainab (individual, blocked)'],
      ['volunteer@foodloop.test', 'Ahmad (volunteer)'],
      ['maryam@foodloop.test', 'Maryam (volunteer)'],
    ]

export default function DemoPanel() {
  const [open, setOpen] = useState(false)
  const { login, logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [night, setNight] = useState(null)
  useEffect(() => {
    if (!SHOW_DEMO || USE_MOCK) return
    const fetchNight = () => api.liveNight().then(setNight).catch(() => {})
    fetchNight()
    return onReconnect(fetchNight) // steps missed while offline: ask where the run is now
  }, [])
  useLive((e) => setNight({ running: e.data.index < e.data.total && !e.data.error, index: e.data.index, total: e.data.total, label: e.data.label }), ['livenight.step'])
  if (!SHOW_DEMO) return null

  const playNight = async () => {
    try {
      await logout()
      setNight(await api.startLiveNight())
      navigate('/')
      setOpen(false)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  const stopNight = async () => setNight(await api.stopLiveNight())

  const switchTo = async (email) => {
    await logout()
    const u = await login(email, DEMO_PASSWORD)
    toast(`Now signed in as ${u.displayName}`)
    navigate(homeFor(u))
  }

  const skip = async (minutes) => {
    await api.skipTime(minutes)
    toast(`Skipped ahead ${minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`}. Scheduled jobs ran.`)
  }

  const reset = async () => {
    await api.resetDemo()
    await logout()
    toast('Demo data reset')
    navigate('/')
  }

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {open ? (
        <div className="w-72 nb nb-lg rounded-lg bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-display font-bold">Demo controls</p>
            <button onClick={() => setOpen(false)} aria-label="Close demo controls"><X size={18} /></button>
          </div>
          {!USE_MOCK && (
            <div className="mb-4 rounded-md bg-leaf/60 p-3">
              <p className="text-sm font-bold">Live Night</p>
              <p className="mb-2 text-xs text-muted">Plays a 90-second evening on the map: food posted, queues, a decision, a volunteer run, handovers. Resets the demo data first.</p>
              {night?.running ? (
                <>
                  <div className="mb-2 h-1.5 overflow-hidden rounded bg-paper" aria-hidden="true"><div className="h-full bg-basil transition-all" style={{ width: `${(night.index / night.total) * 100}%` }} /></div>
                  <p className="mb-2 text-xs" aria-live="polite">{night.index} of {night.total}: {night.label ?? 'Starting…'}</p>
                  <button onClick={stopNight} className="nb-press flex w-full items-center justify-center gap-1.5 rounded-md bg-paper py-1.5 text-sm font-bold hover:border-tomato"><Square size={14} /> Stop</button>
                </>
              ) : (
                <button onClick={playNight} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-basil py-1.5 text-sm font-bold text-white hover:bg-basil/90"><Play size={14} /> Play Live Night</button>
              )}
              <Link to="/present" onClick={() => setOpen(false)} className="mt-2 block text-center text-xs font-bold text-basil underline underline-offset-2">Presenter mode (for the projector)</Link>
            </div>
          )}
          <label className="mb-1 block text-sm font-bold" htmlFor="demo-account">Sign in as</label>
          <select
            id="demo-account"
            className="mb-4 w-full rounded-md border-2 border-ink px-2 py-2 text-sm"
            defaultValue=""
            onChange={(e) => e.target.value && switchTo(e.target.value)}
          >
            <option value="">Choose an account…</option>
            {DEMO_ACCOUNTS.map(([email, label]) => <option key={email} value={email}>{label}</option>)}
          </select>
          <p className="mb-1 text-sm font-bold">Move the clock forward</p>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {[15, 60, 240].map((m) => (
              <button key={m} onClick={() => skip(m)} className="nb-press rounded-md bg-paper py-1.5 text-sm font-bold hover:bg-leaf">
                +{m >= 60 ? `${m / 60}h` : `${m}m`}
              </button>
            ))}
          </div>
          <button onClick={reset} className="nb-press w-full rounded-md bg-paper py-1.5 text-sm font-bold text-tomato hover:bg-tomato hover:text-white">
            Reset demo data
          </button>
          <p className="mt-3 text-xs text-muted">
            {USE_MOCK ? 'Mock mode: data lives in this browser.' : 'Moves the server clock and runs the scheduled jobs.'} All demo passwords are {DEMO_PASSWORD}.
          </p>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-paper shadow-lg" aria-label="Open demo controls">
          <FlaskConical size={14} aria-hidden="true" /> Demo
        </button>
      )}
    </div>
  )
}
