// Status (#20): is FoodLoop working right now? Public; refreshes every 10 seconds.
import { CheckCircle2, XCircle } from 'lucide-react'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { formatDateTime } from '../lib/time.js'
import { PageHeader } from '../components/ui.jsx'
import { useLiveStatus } from '../lib/live.js'

const ago = (iso) => {
  if (!iso) return 'not yet'
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  return s < 90 ? `${s} seconds ago` : `${Math.round(s / 60)} minutes ago`
}

function Row({ ok, label, detail }) {
  const Icon = ok ? CheckCircle2 : XCircle
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon className={`mt-0.5 shrink-0 ${ok ? 'text-basil' : 'text-tomato'}`} size={20} aria-hidden="true" />
      <div>
        <p className="font-bold">{label} <span className="sr-only">{ok ? '(working)' : '(problem)'}</span></p>
        <p className="text-sm text-muted">{detail}</p>
      </div>
    </li>
  )
}

export default function Status() {
  const { data, error } = useApi(() => api.status(), [], { interval: 10000 })
  const live = useLiveStatus()
  const s = data
  const apiUp = Boolean(s) && !error
  const allOk = apiUp && s.ok && s.jobs.ok !== false && live === 'open'
  return (
    <div className="max-w-2xl">
      <PageHeader kicker="Status" title={allOk ? 'All systems working' : s || error ? 'Something needs attention' : 'Checking…'}
        subtitle="Checked every 10 seconds from this page." />
      <ul className="nb divide-y divide-line overflow-hidden rounded-xl bg-paper" aria-live="polite">
        <Row ok={apiUp} label="API" detail={apiUp ? `Up since ${formatDateTime(s.api.startedAt)}` : 'Not answering. FoodLoop may be restarting.'} />
        <Row ok={apiUp && s.database.ok} label="Database" detail={apiUp && s.database.ok ? `Answers in ${s.database.latencyMs} ms` : 'Not reachable right now.'} />
        <Row ok={live === 'open'} label="Live updates" detail={live === 'open' ? `Connected. ${s ? `${s.live.connections} screens watching.` : ''}` : 'Reconnecting…'} />
        <Row ok={apiUp && s.jobs.ok !== false} label="Scheduled jobs" detail={apiUp ? `Holds, queues and deadlines last checked ${ago(s.jobs.lastRunAt)}.` : 'Unknown.'} />
        <Row ok={apiUp && s.errors24h === 0} label="Errors in the last 24 hours" detail={apiUp ? (s.errors24h === 0 ? 'None.' : `${s.errors24h} server errors. Admins can see them under Errors.`) : 'Unknown.'} />
      </ul>
    </div>
  )
}
