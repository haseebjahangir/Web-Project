import { Link } from 'react-router-dom'
import { CalendarClock, CopyPlus, Plus, Utensils, Rows3 } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi } from '../../lib/hooks.js'
import { formatDateTime } from '../../lib/time.js'
import { useAuth } from '../../auth/AuthContext.jsx'
import { useToast } from '../../components/Toast.jsx'
import DeadlineTag from '../../components/DeadlineTag.jsx'
import { Button, EmptyState, ErrorNote, Loading, ModeBadge, PageHeader, Panel, StatusPill } from '../../components/ui.jsx'
import { units } from '../../lib/constants.js'
import MyImpact from '../../components/MyImpact.jsx'
import { ProviderRating } from '../../components/Rating.jsx'

function DraftCard({ l }) {
  const toast = useToast()
  const [publish, busy] = useAction(async () => {
    try {
      await api.publishListing(l.id)
      toast(`"${l.title}" is live`)
    } catch (e) {
      toast(e.message, 'error')
    }
  })
  return (
    <Panel className="flex flex-col gap-3 border-2 border-sticker p-4 sm:flex-row sm:items-center">
      <div className="flex-1">
        <p className="text-sm font-bold text-muted">{l.templateId ? 'Drafted by your schedule' : 'Draft'}</p>
        <p className="text-lg font-bold">{l.title}, {units(l.quantityTotal, l.unit)}</p>
        <p className="text-sm text-muted">Collect before {formatDateTime(l.deadline, l.timezone)}. Nobody sees it until you publish.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" to={`/provider/listings/${l.id}/edit`}>Adjust</Button>
        <Button busy={busy} onClick={publish}>Publish</Button>
      </div>
    </Panel>
  )
}

export default function ProviderDashboard() {
  const { user } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useApi(() => api.myListings(), [], { interval: 15000 })
  const { data: impact } = useApi(() => api.impact(), [])

  const repost = async (id) => {
    try {
      const { listing } = await api.repostListing(id)
      toast('Copied as a draft. Check the details and publish.')
      return listing
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  if (loading && !data) return <Loading />
  const items = data?.items || []
  const drafts = items.filter((l) => l.status === 'DRAFT')
  const live = items.filter((l) => l.status === 'ACTIVE')
  const closed = items.filter((l) => !['DRAFT', 'ACTIVE'].includes(l.status))

  return (
    <div>
      <PageHeader kicker="Provider · Tonight"
        title={user.displayName}
        subtitle={<>Post what's left. Reservations, holds and expiry update the quantities for you.
          {user.profile?.rating && <span className="mt-1 flex flex-wrap items-center gap-2"><ProviderRating rating={user.profile.rating} /> <span className="text-sm">{user.profile.rating.asDescribedPct}% said the food was as described{user.profile.rating.onTimePct != null && `, ${user.profile.rating.onTimePct}% that the pickup was on time`}</span></span>}</>}
        actions={
          <>
            <Button variant="secondary" to="/provider/schedules"><CalendarClock size={18} /> Schedules</Button>
            <Button variant="secondary" to="/provider/bulk"><Rows3 size={18} /> Post several</Button>
            <Button to="/provider/new"><Plus size={18} /> Post food</Button>
          </>
        }
      />
      <ErrorNote error={error} onRetry={reload} />
      <MyImpact className="mb-6" />

      {impact && (
        <dl className="mb-10 grid grid-cols-2 gap-px overflow-hidden nb rounded-xl bg-line sm:grid-cols-4">
          {[
            ['Rescued', impact.collected, 'portions reached people'],
            ['Listed', impact.listed, 'portions posted'],
            ['Expired', impact.expired, 'not collected in time'],
            ['People and groups', impact.recipients, 'received your food'],
          ].map(([label, value, note], i) => (
            <div key={label} className={i === 0 ? 'bg-basil p-4 text-white' : 'bg-paper p-4'}>
              <dt className={`text-sm ${i === 0 ? 'text-white/80' : 'text-muted'}`}>{label}</dt>
              <dd className={`tabular font-display text-3xl font-extrabold ${i === 0 ? 'text-sticker' : ''}`}>{value}</dd>
              <dd className={`text-xs ${i === 0 ? 'text-white/80' : 'text-muted'}`}>{note}</dd>
            </div>
          ))}
        </dl>
      )}

      {drafts.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-xl font-bold">Waiting for you to publish</h2>
          <div className="flex flex-col gap-3">{drafts.map((l) => <DraftCard key={l.id} l={l} />)}</div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl font-bold">Live now</h2>
        {live.length === 0 ? (
          <EmptyState icon={Utensils} title="Nothing live right now" action={<Button to="/provider/new">Post food</Button>}>
            Have food left at the end of service? Posting takes about 20 seconds.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
            {live.map((l) => (
              <li key={l.id}>
                <Link to={`/provider/listings/${l.id}`} className="group flex gap-4 px-3 py-4 transition-colors hover:bg-leaf/40 sm:px-4">
                  <DeadlineTag deadline={l.deadline} left={l.quantityAvailable} unit={l.unit} className="w-32 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-lg font-bold decoration-2 underline-offset-4 group-hover:text-basil group-hover:underline">{l.title}</p>
                      <ModeBadge listing={l} />
                    </div>
                    <p className="tabular text-sm text-muted">
                      {l.quantityReserved} reserved, {l.quantityCollected} collected, {l.activeReservations} active reservation{l.activeReservations === 1 ? '' : 's'}
                    </p>
                    {l.queuedCount > 0 && <p className="text-sm font-bold text-basil">{l.queuedCount} organizations queued in the priority window</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {closed.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 text-xl font-bold">Recent</h2>
          <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
            {closed.slice(0, 12).map((l) => (
              <li key={l.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div>
                  <p className="font-bold">{l.title}</p>
                  <p className="tabular text-sm text-muted">
                    {formatDateTime(l.listedAt, l.timezone)}, {l.quantityCollected} of {units(l.quantityTotal, l.unit)} rescued
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={l.status} label={l.status === 'EXPIRED' ? 'Closed' : undefined} />
                  <Button size="sm" variant="secondary" onClick={() => repost(l.id)}><CopyPlus size={16} /> Post again</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
