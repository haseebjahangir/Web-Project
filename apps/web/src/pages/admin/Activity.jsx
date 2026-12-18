// Audit log viewer (NFR6): every reservation, status change and handover is recorded.

import { History } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useApi } from '../../lib/hooks.js'
import { formatDateTime } from '../../lib/time.js'
import { EmptyState, Loading, PageHeader } from '../../components/ui.jsx'

const describe = (a) => a.action.toLowerCase().replaceAll('_', ' ')

export default function Activity() {
  const { data, loading } = useApi(() => api.auditLog(), [], { interval: 15000 })
  if (loading && !data) return <Loading />
  const items = data?.items || []
  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Admin · Audit log" title="Activity" subtitle="A record of every important action, including those taken automatically by scheduled jobs." />
      {items.length === 0 ? (
        <EmptyState icon={History} title="No activity recorded yet">Actions appear here as people use FoodLoop.</EmptyState>
      ) : (
        <ol className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
          {items.map((a) => (
            <li key={a.id} className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-3 text-sm">
              <p><span className="font-bold">{a.actor}</span> · {describe(a)} <span className="text-muted">({a.entity} {a.entityId})</span></p>
              <p className="tabular text-muted">{formatDateTime(a.at)}</p>
              {Object.keys(a.detail || {}).length > 0 && (
                <p className="col-span-2 text-muted">{Object.entries(a.detail).map(([k, v]) => `${k}: ${v}`).join(', ')}</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
