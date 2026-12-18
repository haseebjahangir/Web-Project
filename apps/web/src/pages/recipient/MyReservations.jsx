import { useState } from 'react'
import DirectionsLink from '../../components/DirectionsLink.jsx'
import { Link } from 'react-router-dom'
import { AlarmClock, MapPin, PackageCheck, ShoppingBasket } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi, useNow } from '../../lib/hooks.js'
import { RULES, units } from '../../lib/constants.js'
import { formatDateTime, formatDuration, formatTime } from '../../lib/time.js'
import { useAuth } from '../../auth/AuthContext.jsx'
import { celebrate } from '../../lib/celebrate.js'
import { useToast } from '../../components/Toast.jsx'
import DeadlineTag from '../../components/DeadlineTag.jsx'
import { Button, EmptyState, ErrorNote, Loading, PageHeader, Panel, StatusPill } from '../../components/ui.jsx'
import WhyPanel from '../../components/WhyPanel.jsx'
import QrCode from '../../components/QrCode.jsx'
import MyImpact from '../../components/MyImpact.jsx'
import AlertsPanel from '../../components/AlertsPanel.jsx'
import Chat from '../../components/Chat.jsx'
import { serverNow } from '../../lib/time.js'
import { RatePickup, StarsShown } from '../../components/Rating.jsx'

function HoldTimer({ expiresAt }) {
  const now = useNow(1000)
  const left = new Date(expiresAt).getTime() - now
  return (
    <p className={`tabular flex items-center gap-1.5 font-bold ${left < 5 * 60000 ? 'text-tomato' : 'text-ink'}`}>
      <AlarmClock size={16} /> Hold ends in {formatDuration(left)}
    </p>
  )
}

function ActiveReservation({ r }) {
  const { user } = useAuth()
  const toast = useToast()
  const l = r.listing
  const [needsVolunteer, setNeedsVolunteer] = useState(false)
  const run = (fn, msg) => async () => {
    try {
      await fn()
      toast(msg)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  const [confirm, confirming] = useAction(run(() => api.confirmReservation(r.id, needsVolunteer), 'Pickup confirmed. Show your code at the counter.'))
  const [cancel, cancelling] = useAction(run(() => api.cancelReservation(r.id), 'Reservation cancelled. The food went back to the pool.'))
  const [received, receiving] = useAction(run(async () => { await api.markReceived(r.id); celebrate() }, 'Marked as received. Enjoy, and thank you for rescuing food.'))

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-col gap-4 p-5 sm:flex-row">
        <DeadlineTag deadline={l.deadline} className="self-start" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={r.status} />
            {l.mode === 'RESCUE_DEAL' && <span className="tabular text-sm font-bold">Pay Rs {r.quantity * l.price} at pickup</span>}
          </div>
          <h2 className="mt-2 text-xl font-bold">
            <Link to={`/listings/${l.id}`} className="hover:text-basil">{units(r.quantity, l.unit)} · {l.title}</Link>
          </h2>
          <p className="mt-1 flex items-center gap-1 text-muted"><MapPin size={14} aria-hidden="true" /> {l.provider.name}, {l.address}, {l.area}</p>
          <DirectionsLink provider={l.provider} address={l.address} area={l.area} className="mt-2" />
          <p className="mt-1 text-sm text-muted">Collect before {formatDateTime(l.deadline, l.timezone)}</p>
          <WhyPanel reasons={r.reasons} className="mt-2" />
        </div>
      </div>

      {r.status === 'QUEUED' && (
        <div className="border-t border-line bg-crate px-5 py-4">
          <p>Waiting for the priority window to close at <strong>{formatTime(l.priorityEndsAt, l.timezone)}</strong>. Requests are then ranked and you'll be notified.</p>
          <Button className="mt-3" variant="ghost" size="sm" busy={cancelling} onClick={cancel}>Withdraw request</Button>
        </div>
      )}

      {r.status === 'HELD' && (
        <div className="border-t border-line bg-sticker/25 px-5 py-4">
          <HoldTimer expiresAt={r.expiresAt} />
          <p className="mt-1 text-sm">Confirm that you'll collect it. If you don't, it goes back to the pool for someone else.</p>
          {user.role === 'ORGANIZATION' && (
            <label className="mt-3 flex items-center gap-2">
              <input type="checkbox" checked={needsVolunteer} onChange={(e) => setNeedsVolunteer(e.target.checked)} className="h-5 w-5 accent-basil" />
              We need a volunteer to collect this for us
            </label>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button busy={confirming} onClick={confirm}>Confirm pickup</Button>
            <Button variant="secondary" busy={cancelling} onClick={cancel}>Cancel</Button>
          </div>
        </div>
      )}

      {r.status === 'CONFIRMED' && (
        <div className="grid gap-4 border-t border-line bg-leaf/60 px-5 py-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="ticket flex flex-col items-center rounded-lg border-2 border-dashed border-basil bg-paper px-6 py-3 text-center">
            <p className="text-xs font-bold text-muted">Collection code</p>
            <p className="tabular font-display text-3xl font-extrabold tracking-[0.2em] text-basil">{r.code}</p>
            {r.code && <QrCode value={r.code} size={144} className="mt-2" />}
          </div>
          <div>
            {r.task ? (
              <p>
                {r.task.status === 'OPEN' && 'Looking for a volunteer to collect this for you.'}
                {r.task.status === 'ACCEPTED' && <>Volunteer <strong>{r.task.volunteer?.name}</strong> is on the way to the provider.</>}
                {r.task.status === 'PICKED_UP' && <>Volunteer <strong>{r.task.volunteer?.name}</strong> picked it up and is bringing it to you.</>}
                {r.task.status === 'DELIVERED' && <>Volunteer <strong>{r.task.volunteer?.name}</strong> says it was delivered.</>}
              </p>
            ) : (
              <p>Show this code at the counter. The provider scans the QR code or types the numbers to hand over your food.</p>
            )}
            {!r.recipientConfirmed && <Chat reservationId={r.id} className="mt-3" />}
            {r.providerConfirmed ? (
              <Button className="mt-3" busy={receiving} onClick={received}><PackageCheck size={18} /> I received it</Button>
            ) : (
              <Button className="mt-3" variant="ghost" size="sm" busy={cancelling} onClick={cancel}>I can't collect it anymore</Button>
            )}
          </div>
        </div>
      )}
    </Panel>
  )
}

// Ask for a rating while the pickup is fresh in mind: the last 7 days.
const RATE_WITHIN_MS = 7 * 24 * 60 * 60 * 1000
const rateable = (r) => r.collectedAt && serverNow() - new Date(r.collectedAt).getTime() < RATE_WITHIN_MS

export default function MyReservations() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useApi(() => api.myReservations(), [], { interval: 15000 })

  if (loading && !data) return <Loading />
  const items = data?.items || []
  const active = items.filter((r) => ['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status))
  const past = items.filter((r) => !['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status))

  return (
    <div>
      <PageHeader kicker="Your pickups"
        title="My reservations"
        subtitle={user.role === 'RECIPIENT'
          ? `Free portions used today: ${data?.donationPortionsToday ?? 0} of ${RULES.INDIVIDUAL_DONATION_DAILY_CAP}.`
          : 'Confirm pickups quickly so food reaches the people you serve while it is fresh.'}
        actions={<Button to="/browse" variant="secondary">Find more food</Button>}
      />
      <ErrorNote error={error} onRetry={reload} />
      <MyImpact className="mb-6" />
      <AlertsPanel className="mb-6" />

      {data?.strikes > 0 && (
        <p className="mb-6 rounded-md border-2 border-tomato bg-tomato/5 p-4 text-tomato-dark">
          You have {data.strikes} missed pickup{data.strikes > 1 ? 's' : ''} in the last 30 days. At {RULES.STRIKES_TO_BLOCK}, reserving is paused for {RULES.BLOCK_DAYS} days.
          Cancel early if your plans change, so someone else can have the food.
        </p>
      )}

      {active.length === 0 ? (
        <EmptyState icon={ShoppingBasket} title="No active reservations" action={<Button to="/browse">Find food</Button>}>
          When you reserve food, its collection code and pickup details appear here.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">{active.map((r) => <ActiveReservation key={r.id} r={r} />)}</div>
      )}

      {past.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 text-xl font-bold">History</h2>
          <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
            {past.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-bold">{r.quantity} {r.listing?.unit} · {r.listing?.title}</p>
                  <p className="text-sm text-muted">{r.listing?.provider.name} · {formatDateTime(r.createdAt)}</p>
                  {r.rejectReason && <p className="text-sm text-muted">{r.rejectReason}</p>}
                  {r.status === 'COLLECTED' && <Link to={`/story/${r.id}`} className="text-sm font-bold text-basil underline underline-offset-2">See its story</Link>}
                  {r.status === 'COLLECTED' && (r.rating
                    ? <p className="mt-1 flex items-center gap-2 text-sm text-muted">You rated it <StarsShown stars={r.rating.stars} /></p>
                    : rateable(r) && <RatePickup reservationId={r.id} onDone={reload} />)}
                  <WhyPanel reasons={r.reasons} className="mt-1" />
                </div>
                <StatusPill status={r.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
