// "You've rescued N meals this month" (#11), for recipients, organizations, providers and volunteers.
import { useState } from 'react'
import { Download } from 'lucide-react'
import { api, USE_MOCK } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { drawImpactCard } from './ImpactCard.js'

const nf = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 })
const VERB = { PROVIDER: 'Your food fed', VOLUNTEER: "You've delivered", ORGANIZATION: "You've rescued", RECIPIENT: "You've rescued" }

export default function MyImpact({ className = '' }) {
  const { user } = useAuth()
  const { data } = useApi(() => (USE_MOCK ? Promise.resolve(null) : api.myImpact()), [], { liveTypes: ['impact.changed'] })
  const [busy, setBusy] = useState(false)
  if (!data || !user) return null
  const m = data.thisMonth.meals
  const isProvider = user.role === 'PROVIDER'

  const download = async () => {
    setBusy(true)
    try {
      await document.fonts?.ready
      const canvas = document.createElement('canvas')
      drawImpactCard(canvas, { name: user.displayName, impact: data.thisMonth, month: data.month })
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: 'foodloop-impact.png' })
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`nb flex flex-wrap items-center justify-between gap-4 rounded-xl bg-leaf px-5 py-4 ${className}`} aria-label="Your impact">
      <div>
        <p className="font-display text-xl font-extrabold text-basil">
          {VERB[user.role] ?? "You've rescued"}{' '}
          {/* A couple of croissants is under one meal: say the kilograms instead of "0 meals". */}
          {m === 0 && data.thisMonth.kg > 0
            ? <><span className="tabular">{nf.format(data.thisMonth.kg)}</span> kg of food this month</>
            : <><span className="tabular">{nf.format(m)}</span> {m === 1 ? 'meal' : 'meals'} this month</>}
        </p>
        <p className="text-sm text-muted">
          All time: <span className="tabular">{nf.format(data.allTime.meals)}</span> meals, {nf.format(data.allTime.kg)} kg of food, {nf.format(data.allTime.co2eKg)} kg CO₂e avoided.
        </p>
      </div>
      {isProvider && (
        <button onClick={download} disabled={busy} className="nb-press inline-flex items-center gap-2 rounded-md bg-paper px-3 py-2 text-sm font-bold text-ink hover:bg-sticker disabled:opacity-60">
          <Download size={16} aria-hidden="true" /> Download impact card
        </button>
      )}
    </section>
  )
}
