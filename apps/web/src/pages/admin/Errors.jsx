// Server errors (#20): the latest 5xx responses, with method, route and message only.
import { Bug } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useApi } from '../../lib/hooks.js'
import { formatDateTime } from '../../lib/time.js'
import { EmptyState, ErrorNote, Loading, PageHeader } from '../../components/ui.jsx'

export default function Errors() {
  const { data, loading, error, reload } = useApi(() => api.adminErrors(), [], { interval: 15000 })
  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const items = data?.errors || []
  return (
    <div className="max-w-4xl">
      <PageHeader kicker="Admin · Errors" title="Server errors"
        subtitle="The latest 50 failures on our side. Request bodies are never recorded. See also the public status page." />
      {items.length === 0 ? (
        <EmptyState icon={Bug} title="No server errors">Nothing has failed on the server. Errors appear here if something does.</EmptyState>
      ) : (
        <ol className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
          {items.map((e) => (
            <li key={e.id} className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-3 text-sm">
              <p className="font-mono"><span className="font-bold">{e.status} {e.method}</span> {e.route}</p>
              <p className="tabular text-muted">{formatDateTime(e.at)}</p>
              <p className="col-span-2 break-words text-muted">{e.message}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
