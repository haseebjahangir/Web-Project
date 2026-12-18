// Leaderboard (#14): businesses and welfare organizations by meals, volunteers by
// deliveries. People collecting food for themselves are never ranked.
import { useState } from 'react'
import { Trophy } from 'lucide-react'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { ErrorNote, Loading, PageHeader, Select } from '../components/ui.jsx'
import { AREAS } from '@foodloop/shared'

const nf = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 })
const MEDAL = ['bg-sticker', 'bg-crate', 'bg-leaf']

function Board({ title, rows, value, unit, empty }) {
  return (
    <section className="nb rounded-xl bg-paper p-5">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {rows.length === 0 ? <p className="text-muted">{empty}</p> : (
        <ol className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.rank} className="flex items-center gap-3">
              <span className={`tabular grid size-8 shrink-0 place-items-center rounded-md border-2 border-ink font-bold text-black ${MEDAL[r.rank - 1] ?? 'bg-paper text-ink'}`}>{r.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-tight">{r.name}</span>
                {r.area && <span className="block text-xs text-muted">{r.area}</span>}
              </span>
              <span className="tabular whitespace-nowrap font-bold">{nf.format(r[value])} <span className="font-normal text-muted">{unit(r[value])}</span></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function NameChoice() {
  const { user, refresh } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (user?.role !== 'VOLUNTEER') return null
  const on = Boolean(user.profile?.showFirstName)
  const flip = async () => {
    setBusy(true)
    try {
      await api.setLeaderboardName(!on)
      await refresh?.()
      toast(on ? 'You show as a number on the leaderboard.' : 'Your first name now shows on the leaderboard.')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <label className="mb-5 flex items-center gap-2 text-sm">
      <input type="checkbox" checked={on} disabled={busy} onChange={flip} className="size-4 accent-basil" />
      Show my first name on the leaderboard (otherwise you appear as "Volunteer #number")
    </label>
  )
}

export default function Leaderboard() {
  const [period, setPeriod] = useState('month')
  const [area, setArea] = useState('')
  const { data, loading, error, reload } = useApi(() => api.leaderboard(period, area), [period, area], { liveTypes: ['impact.changed'] })
  const when = period === 'month' ? 'this month' : 'of all time'
  const top = data?.providers?.[0]
  return (
    <div>
      <PageHeader kicker="Leaderboard" title={<span className="inline-flex items-center gap-2"><Trophy aria-hidden="true" /> Who rescued the most</span>}
        subtitle="Food businesses and welfare organizations by meals, volunteers by deliveries. People collecting for their own families are never listed."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="lb-area" className="sr-only">Sector</label>
          <Select id="lb-area" value={area} onChange={(e) => setArea(e.target.value)} className="w-auto py-1.5 text-sm">
            <option value="">All of Islamabad</option>
            {AREAS.map((a) => <option key={a}>{a}</option>)}
          </Select>
          <div className="flex gap-2" role="group" aria-label="Period">
            {[['month', 'This month'], ['all', 'All time']].map(([v, label]) => (
              <button key={v} type="button" aria-pressed={period === v} onClick={() => setPeriod(v)}
                className={`nb-press rounded-md px-3 py-1.5 text-sm font-bold ${period === v ? 'bg-ink text-paper' : 'bg-paper'}`}>{label}</button>
            ))}
          </div>
          </div>
        }
      />
      <NameChoice />
      {area && top && (
        <p className="nb mb-5 inline-flex items-center gap-2 rounded-lg bg-sticker px-4 py-2 font-bold text-ink" aria-live="polite">
          <Trophy size={18} aria-hidden="true" /> Top rescuer in {area} {when}: {top.name}
        </p>
      )}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {loading && !data ? <Loading /> : data && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Board title="Food businesses" rows={data.providers} value="meals" unit={(n) => (n === 1 ? 'meal' : 'meals')} empty={`No food collected${area ? ` in ${area}` : ''} ${when}.`} />
          <Board title="Welfare organizations" rows={data.organizations} value="meals" unit={(n) => (n === 1 ? 'meal' : 'meals')} empty={`No organization${area ? ` in ${area}` : ''} has collected ${when}.`} />
          <Board title="Volunteers" rows={data.volunteers} value="deliveries" unit={(n) => (n === 1 ? 'delivery' : 'deliveries')} empty={`No deliveries${area ? ` in ${area}` : ''} ${when}.`} />
        </div>
      )}
    </div>
  )
}
