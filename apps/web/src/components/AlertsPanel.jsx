// Your alerts: food posted near you, what you follow, and phone notifications.
import { useState } from 'react'
import { BellRing, MapPin, Smartphone, X } from 'lucide-react'
import { api, USE_MOCK } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { enablePush, pushPermission } from '../lib/push.js'
import { useToast } from './Toast.jsx'

const PUSH_RESULT = {
  granted: "Phone notifications are on for this browser.",
  denied: 'Notifications are blocked for FoodLoop. Allow them in your browser settings, then try again.',
  default: 'No problem. You can turn them on any time.',
  unsupported: "This browser can't show notifications. On iPhone, add FoodLoop to your Home Screen first.",
  off: 'Phone notifications are not set up on this server yet.',
}

export default function AlertsPanel({ className = '' }) {
  const { user, refresh } = useAuth()
  const toast = useToast()
  const { data: follows, reload } = useApi(() => (USE_MOCK ? Promise.resolve({ providers: [], categories: [] }) : api.follows()), [])
  const [nearby, setNearby] = useState(Boolean(user?.alertsNearby))
  const [permission, setPermission] = useState(pushPermission())
  if (!user || !['RECIPIENT', 'ORGANIZATION'].includes(user.role)) return null

  const toggleNearby = async () => {
    try {
      const res = await api.setNearbyAlerts(!nearby)
      setNearby(res.nearby)
      refresh?.()
    } catch (e) { toast(e.message, 'error') }
  }
  const turnOnPush = async () => {
    try {
      const result = await enablePush()
      setPermission(pushPermission())
      toast(PUSH_RESULT[result] ?? PUSH_RESULT.default, result === 'granted' ? 'success' : 'error')
    } catch (e) { toast(e.message, 'error') }
  }
  const unfollow = async (what) => {
    try { await api.unfollow(what); reload() } catch (e) { toast(e.message, 'error') }
  }

  const items = [
    ...(follows?.providers ?? []).map((p) => ({ key: `p${p.id}`, label: p.name, what: { providerId: p.id } })),
    ...(follows?.categories ?? []).map((c) => ({ key: `c${c}`, label: c, what: { category: c } })),
  ]
  return (
    <section className={`nb rounded-xl bg-paper p-5 ${className}`} aria-labelledby="alerts-title">
      <h2 id="alerts-title" className="flex items-center gap-2 text-lg font-bold"><BellRing size={20} aria-hidden="true" /> Alerts</h2>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={nearby} onChange={toggleNearby} className="mt-1 h-5 w-5 accent-basil" />
          <span><span className="flex items-center gap-1 font-bold"><MapPin size={15} aria-hidden="true" /> Food posted near me</span>
            <span className="block text-sm text-muted">Anything within 3 km of {user.area || 'your sector'}.</span></span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {permission === 'granted'
            ? <p className="flex items-center gap-1.5 text-sm font-bold text-basil"><Smartphone size={16} aria-hidden="true" /> Phone notifications are on</p>
            : <button onClick={turnOnPush} className="nb-press inline-flex items-center gap-1.5 rounded-md bg-sticker px-3 py-1.5 text-sm font-bold text-ink">
                <Smartphone size={16} aria-hidden="true" /> Turn on phone notifications
              </button>}
        </div>
        <div>
          <p className="text-sm font-bold">Following</p>
          {items.length === 0
            ? <p className="text-sm text-muted">Nobody yet. Tap <strong>Follow</strong> on a listing to hear when that place posts food.</p>
            : <ul className="mt-1 flex flex-wrap gap-2">{items.map((i) => (
                <li key={i.key} className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-leaf py-0.5 pl-3 pr-1 text-sm font-bold">
                  {i.label}
                  <button onClick={() => unfollow(i.what)} className="rounded-full p-0.5 hover:bg-paper" aria-label={`Stop following ${i.label}`}><X size={14} /></button>
                </li>))}</ul>}
        </div>
      </div>
    </section>
  )
}
