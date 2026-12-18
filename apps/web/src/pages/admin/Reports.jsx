import { Link } from 'react-router-dom'
import { Flag } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useApi } from '../../lib/hooks.js'
import { REPORT_TYPES } from '../../lib/constants.js'
import { timeAgo } from '../../lib/time.js'
import { useToast } from '../../components/Toast.jsx'
import { Button, EmptyState, Loading, PageHeader, Panel, StatusPill } from '../../components/ui.jsx'

const RESOLUTION_LABELS = { DISMISSED: 'Dismissed', LISTING_REMOVED: 'Listing removed', PROVIDER_WARNED: 'Provider warned' }

export default function Reports() {
  const toast = useToast()
  const { data, loading } = useApi(() => api.reports(), [])
  const resolve = async (id, action) => {
    if (action === 'LISTING_REMOVED' && !window.confirm('Remove this listing? Active reservations will be cancelled and people notified.')) return
    try {
      await api.resolveReport(id, action)
      toast(`Report resolved: ${RESOLUTION_LABELS[action].toLowerCase()}`)
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  if (loading && !data) return <Loading />
  const items = data?.items || []
  const open = items.filter((r) => r.status === 'OPEN')
  const done = items.filter((r) => r.status !== 'OPEN')

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Admin · Safety" title="Reports" subtitle="Listings people flagged as unsafe, misdescribed or missing." />
      {open.length === 0 ? (
        <EmptyState icon={Flag} title="No open reports">Reports from recipients and volunteers appear here.</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {open.map((r) => (
            <Panel key={r.id} className="p-5">
              <p className="text-sm font-bold text-tomato-dark">{REPORT_TYPES[r.type]}</p>
              <p className="mt-1 text-lg font-bold">
                {r.listing ? <Link to={`/listings/${r.listing.id}`} className="hover:text-basil">{r.listing.title}</Link> : 'Deleted listing'}
                {r.listing && <span className="font-normal text-muted"> · {r.listing.provider.name}</span>}
              </p>
              <blockquote className="mt-2 border-l-4 border-line pl-3">{r.description}</blockquote>
              <p className="mt-2 text-sm text-muted">From {r.reporter?.displayName} · {timeAgo(r.createdAt)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="danger" size="sm" onClick={() => resolve(r.id, 'LISTING_REMOVED')}>Remove listing</Button>
                <Button variant="secondary" size="sm" onClick={() => resolve(r.id, 'PROVIDER_WARNED')}>Warn provider</Button>
                <Button variant="ghost" size="sm" onClick={() => resolve(r.id, 'DISMISSED')}>Dismiss</Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
      {done.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-xl font-bold">Resolved</h2>
          <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
            {done.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-bold">{r.listing?.title} · {REPORT_TYPES[r.type]}</p>
                  <p className="text-sm text-muted">{RESOLUTION_LABELS[r.resolution]}</p>
                </div>
                <StatusPill status="RESOLVED" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
