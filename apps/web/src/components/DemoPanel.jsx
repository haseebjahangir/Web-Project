// Floating demo controls for the viva: switch accounts in one click, skip time to show
// expiry and no-shows, and reset the data. Shown in development and mock mode only.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FlaskConical, X } from 'lucide-react'
import { USE_MOCK, SHOW_DEMO, api } from '../lib/api.js'
import { homeFor, useAuth } from '../auth/AuthContext.jsx'
import { useToast } from './Toast.jsx'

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
  if (!SHOW_DEMO) return null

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
        <div className="w-72 rounded-lg border border-line bg-white p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-display font-bold">Demo controls</p>
            <button onClick={() => setOpen(false)} aria-label="Close demo controls"><X size={18} /></button>
          </div>
          <label className="mb-1 block text-sm font-bold" htmlFor="demo-account">Sign in as</label>
          <select
            id="demo-account"
            className="mb-4 w-full rounded-md border border-line px-2 py-2 text-sm"
            defaultValue=""
            onChange={(e) => e.target.value && switchTo(e.target.value)}
          >
            <option value="">Choose an account…</option>
            {DEMO_ACCOUNTS.map(([email, label]) => <option key={email} value={email}>{label}</option>)}
          </select>
          <p className="mb-1 text-sm font-bold">Move the clock forward</p>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {[15, 60, 240].map((m) => (
              <button key={m} onClick={() => skip(m)} className="rounded-md border border-line py-1.5 text-sm font-bold hover:border-basil">
                +{m >= 60 ? `${m / 60}h` : `${m}m`}
              </button>
            ))}
          </div>
          <button onClick={reset} className="w-full rounded-md border border-tomato/40 py-1.5 text-sm font-bold text-tomato hover:bg-tomato hover:text-white">
            Reset demo data
          </button>
          <p className="mt-3 text-xs text-muted">
            {USE_MOCK ? 'Mock mode: data lives in this browser.' : 'Moves the server clock and runs the scheduled jobs.'} All demo passwords are {DEMO_PASSWORD}.
          </p>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white shadow-lg">
          <FlaskConical size={16} /> Demo
        </button>
      )}
    </div>
  )
}
