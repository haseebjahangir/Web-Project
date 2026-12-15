// Tonight's rescued food, counting up live (#2). Numbers come from GET /impact.
import { Link } from 'react-router-dom'
import { api, USE_MOCK } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { useCountUp } from '../lib/useCountUp.js'

const nf = new Intl.NumberFormat('en-PK')
const nf1 = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 })

function Figure({ value, label, decimals = false, prefix = '' }) {
  const v = useCountUp(value)
  return (
    <div>
      <p className="tabular whitespace-nowrap font-display text-2xl font-extrabold leading-none text-basil sm:text-3xl">{prefix}{decimals ? nf1.format(v) : nf.format(Math.round(v))}</p>
      <p className="mt-1 text-xs leading-tight text-muted">{label}</p>
    </div>
  )
}

export default function ImpactCounter({ className = '' }) {
  const { data } = useApi(() => (USE_MOCK ? Promise.resolve(null) : api.platformImpact()), [], { liveTypes: ['impact.changed', 'livenight.step'] })
  if (!data) return null
  const t = data.tonight
  const all = data.allTime
  return (
    <section className={`rounded-2xl bg-white/95 p-4 shadow-lg ring-1 ring-line backdrop-blur ${className}`} aria-label="Food rescued tonight">
      <p className="text-xs font-bold uppercase tracking-wide text-tomato-dark">Tonight in Islamabad</p>
      <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Figure value={t.meals} label="meals saved" />
        <Figure value={t.kg} decimals label="kg kept out of the bin" />
        <Figure value={t.co2eKg} decimals label="kg CO₂e avoided" />
        <Figure value={t.rupeesSaved} prefix="Rs " label="saved by families" />
      </div>
      <p className="mt-3 text-xs text-muted">
        All time: {nf.format(all.meals)} meals, {nf1.format(all.kg)} kg of food. <Link to="/impact/how" className="font-semibold text-basil underline">How we count</Link>
      </p>
    </section>
  )
}
