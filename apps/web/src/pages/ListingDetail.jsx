import { useEffect, useState } from 'react'
import DirectionsLink from '../components/DirectionsLink.jsx'
import FollowButton from '../components/FollowButton.jsx'
import { ProviderRating } from '../components/Rating.jsx'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Flag, Info, MapPin, ShieldAlert, Users } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAction, useApi, useNow } from '../lib/hooks.js'
import { REPORT_TYPES, RULES, units } from '../lib/constants.js'
import { formatDateTime, formatDuration, formatTime } from '../lib/time.js'
import { useAuth } from '../auth/AuthContext.jsx'
import DeadlineTag from '../components/DeadlineTag.jsx'
import { useToast } from '../components/Toast.jsx'
import { Button, ErrorNote, Field, Loading, ModeBadge, Panel, Pill, QuantityStepper, Select, StatusPill, Textarea } from '../components/ui.jsx'
import { ListingImage } from '../components/CategoryArt.jsx'
import { MiniMap } from '../components/map/LazyMaps.jsx'
import Initials from '../components/Initials.jsx'
import { useMyPoint } from '../lib/useMyPoint.js'
import { formatKm } from '../lib/format.js'
import { distanceKm } from '@foodloop/shared/geo'

// Sold out: wait in line. The first waiter who could reserve hears when portions come back.
function WaitlistPanel({ listing, place, onChange }) {
  const toast = useToast()
  const [toggle, busy] = useAction(async () => {
    try {
      if (place) {
        await api.leaveWaitlist(listing.id)
        toast('You left the waitlist.')
      } else {
        const { waitlist } = await api.joinWaitlist(listing.id)
        toast(`You're number ${waitlist.position} on the waitlist.`)
      }
      onChange?.()
    } catch (err) {
      toast(err.message, 'error')
    }
  })
  return (
    <Panel className="p-5">
      <p className="font-bold">All reserved for now.</p>
      <p className="mt-1 text-muted">
        {place
          ? place.notified
            ? 'Some came back and we told you. If it shows as reservable, grab it.'
            : <>You're <strong className="text-ink">number {place.position}</strong> on the waitlist. If someone cancels or misses their pickup, we'll tell you here and, if you turned on alerts, on your phone.</>
          : "People cancel or miss pickups. Join the waitlist and we'll tell you if some comes back."}
      </p>
      <Button className="mt-4" variant={place ? 'secondary' : 'primary'} busy={busy} onClick={toggle}>
        {place ? 'Leave the waitlist' : 'Join the waitlist'}
      </Button>
    </Panel>
  )
}

function ReservePanel({ listing, viewer, onChange }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [qty, setQty] = useState(1)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const now = useNow(1000)
  const max = viewer.max || 1

  useEffect(() => { if (qty > max) setQty(max) }, [max, qty])

  const [reserve, busy] = useAction(async () => {
    setError(null)
    try {
      const { reservation } = await api.reserve(listing.id, qty)
      setDone(reservation)
      toast(reservation.status === 'QUEUED' ? 'Request queued for allocation' : `Holding ${units(qty, listing.unit)} for you`)
    } catch (e) {
      setError(e)
    }
  })

  if (done) {
    return (
      <div className="peel-in nb rounded-lg bg-leaf p-5">
        {done.status === 'QUEUED' ? (
          <>
            <p className="font-display text-xl font-bold text-basil">You're in the queue</p>
            <p className="mt-1">
              At {formatTime(listing.priorityEndsAt, listing.timezone)} FoodLoop shares this donation among the organizations
              that asked, ranked by distance, recent need, capacity and reliability. We'll notify you of the result.
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-xl font-bold text-basil">{units(done.quantity, listing.unit)} held for you</p>
            <p className="mt-1">Confirm pickup within {RULES.HOLD_MINUTES} minutes or they go back to the pool.</p>
          </>
        )}
        <Button className="mt-4" to="/me/reservations">Go to my reservations</Button>
      </div>
    )
  }

  if (viewer.existing) {
    return (
      <Panel className="p-5">
        <p className="font-bold">You already reserved this.</p>
        <p className="mt-1 text-muted">{units(viewer.existing.quantity, listing.unit)}</p>
        <div className="mt-2"><StatusPill status={viewer.existing.status} /></div>
        <Button className="mt-4" variant="secondary" to="/me/reservations">See reservation</Button>
      </Panel>
    )
  }

  if (!viewer.canReserve) {
    const soldOut = listing.status === 'ACTIVE' && listing.quantityAvailable === 0
    if (soldOut && ['RECIPIENT', 'ORGANIZATION'].includes(user?.role)) {
      return <WaitlistPanel listing={listing} place={viewer.waitlist} onChange={onChange} />
    }
    if (viewer.reason === 'LOGIN') {
      return (
        <Panel className="p-5">
          <p className="font-bold">Log in to reserve this food.</p>
          <p className="mt-1 text-muted">Free accounts for individuals. Welfare organizations are verified by our admin.</p>
          <div className="mt-4 flex gap-2">
            <Button to="/login" state={{ from: `/listings/${listing.id}` }}>Log in</Button>
            <Button to="/register" variant="secondary">Sign up</Button>
          </div>
        </Panel>
      )
    }
    return (
      <Panel className="flex gap-3 p-5">
        <Info className="mt-0.5 shrink-0 text-basil" size={20} />
        <p>{viewer.reason}</p>
      </Panel>
    )
  }

  const priority = viewer.phase === 'PRIORITY'
  return (
    <Panel className="p-5">
      <p className="font-bold">How many do you need?</p>
      {priority ? (
        <p className="mt-1 text-sm text-muted">
          Priority window for organizations: requests are ranked when it ends in {formatDuration(new Date(listing.priorityEndsAt).getTime() - now)}.
          You can ask for up to {max}.
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted">
          You can take up to {max} right now{user?.role === 'RECIPIENT' && listing.mode === 'DONATION' ? ` (daily limit ${RULES.INDIVIDUAL_DONATION_DAILY_CAP} free portions)` : ''} so others get a share.
        </p>
      )}
      <div className="mt-4">
        <QuantityStepper value={qty} onChange={setQty} max={max} unit={listing.unit} />
      </div>
      {listing.mode === 'RESCUE_DEAL' && (
        <p className="tabular mt-3 font-bold">Pay Rs {qty * listing.price} in cash at pickup</p>
      )}
      {error && (
        <p className="mt-3 text-sm font-bold text-tomato" role="alert">{error.message}</p>
      )}
      <Button className="mt-4 w-full" size="lg" busy={busy} onClick={reserve}>
        {priority ? `Request ${units(qty, listing.unit)}` : `Reserve ${units(qty, listing.unit)}`}
      </Button>
    </Panel>
  )
}

function ReportForm({ listingId, onClose }) {
  const toast = useToast()
  const [form, setForm] = useState({ type: '', description: '' })
  const [errors, setErrors] = useState({})
  const [submit, busy] = useAction(async (e) => {
    e.preventDefault()
    try {
      await api.reportListing(listingId, form)
      toast('Report sent. An admin will review it.')
      onClose()
    } catch (err) {
      setErrors(err.details || { description: err.message })
    }
  })
  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-4 nb rounded-lg bg-paper p-5">
      <Field label="What went wrong?" id="rep-type" error={errors.type}>
        <Select id="rep-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} error={errors.type}>
          <option value="">Choose one</option>
          {Object.entries(REPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Details" id="rep-desc" error={errors.description} hint="What did you see? Admins read every report.">
        <Textarea id="rep-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} error={errors.description} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" busy={busy}>Send report</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  )
}

export default function ListingDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const [reporting, setReporting] = useState(false)
  const { data, loading, error, reload } = useApi(() => api.listing(id), [id, user?.id], { interval: 10000 })
  const { point } = useMyPoint()

  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const { listing, viewer } = data
  const isOwner = user?.id === listing.providerId
  const distance = point && listing.provider.lat != null && !isOwner ? distanceKm(point, listing.provider) : null

  return (
    <div>
      <Link to="/browse" className="mb-6 inline-flex items-center gap-1 font-bold text-basil hover:underline">
        <ArrowLeft size={16} /> All listings
      </Link>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <article>
          <ListingImage listing={listing} className="mb-6 aspect-[16/7] w-full rounded-2xl ring-1 ring-line" />
          <div className="flex flex-wrap items-start gap-5">
            <DeadlineTag deadline={listing.deadline} left={listing.quantityAvailable} unit={listing.unit} size="lg" tilt />
            <div className="min-w-[12rem] flex-1">
              <div className="flex flex-wrap gap-2">
                <Pill tone={listing.mode === 'DONATION' ? 'green' : 'yellow'}>{listing.mode === 'DONATION' ? 'Free donation' : 'Rescue deal'}</Pill>
                {listing.status !== 'ACTIVE' && <StatusPill status={listing.status} />}
              </div>
              <h1 className="mt-2 text-3xl font-extrabold break-words">{listing.title}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted"><Initials name={listing.provider.name} size={28} /> {listing.provider.name}<ProviderRating rating={listing.provider.rating} />{distance != null && <span className="text-sm">· {formatKm(distance)}</span>}
                {!isOwner && <FollowButton what={{ providerId: listing.provider.id }} label={listing.provider.name} className="ml-1" />}</p>
              <div className="mt-2"><ModeBadge listing={listing} /></div>
            </div>
          </div>

          {listing.description && <p className="mt-6 max-w-prose text-lg">{listing.description}</p>}

          <dl className="mt-8 grid gap-x-8 gap-y-5 nb rounded-xl bg-paper p-5 sm:grid-cols-2 sm:p-6">
            <div>
              <dt className="text-sm text-muted">Pickup address</dt>
              <dd className="font-bold">{listing.address}, {listing.area}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Collect before</dt>
              <dd className="font-bold">{formatDateTime(listing.deadline, listing.timezone)} <span className="font-normal text-muted">(Islamabad time)</span></dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Posted</dt>
              <dd className="font-bold">{formatDateTime(listing.listedAt, listing.timezone)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Quantity</dt>
              <dd className="tabular font-bold">
                {listing.quantityAvailable} left of {units(listing.quantityTotal, listing.unit)}
                {listing.quantityReserved > 0 && <span className="font-normal text-muted"> · {listing.quantityReserved} reserved</span>}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Dietary</dt>
              <dd className="font-bold">{listing.dietary.length ? listing.dietary.join(', ') : 'Not specified'}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Contains</dt>
              <dd className={`font-bold ${listing.allergens.length ? 'text-tomato-dark' : ''}`}>
                {listing.allergens.length ? listing.allergens.join(', ') : 'No common allergens listed'}
              </dd>
            </div>
          </dl>
          <MiniMap provider={listing.provider} className="mt-4" />
          <DirectionsLink provider={listing.provider} address={listing.address} area={listing.area} className="mt-3" />

          {listing.handlingNotes && (
            <div className="mt-6 flex gap-3 rounded-lg bg-sticker/30 p-4">
              <AlertTriangle className="mt-0.5 shrink-0" size={20} />
              <div>
                <p className="font-bold">Handling notes from the provider</p>
                <p>{listing.handlingNotes}</p>
              </div>
            </div>
          )}

          {listing.mode === 'DONATION' && listing.priorityEndsAt && !listing.windowClosed && (
            <div className="mt-4 flex gap-3 nb rounded-lg bg-paper p-4">
              <Users className="mt-0.5 shrink-0 text-basil" size={20} />
              <p>
                Verified organizations get first pick until {formatTime(listing.priorityEndsAt, listing.timezone)}.
                {listing.queuedCount > 0 && ` ${listing.queuedCount} organization${listing.queuedCount > 1 ? 's have' : ' has'} asked so far.`}
                {' '}After that it opens to everyone.
              </p>
            </div>
          )}

          <p className="mt-8 flex gap-2 text-sm text-muted">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            FoodLoop doesn't inspect food. The provider is responsible for its condition. Check it at pickup and report anything wrong.
          </p>
          {user && !isOwner && !reporting && (
            <button onClick={() => setReporting(true)} className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-tomato hover:underline">
              <Flag size={14} /> Report this listing
            </button>
          )}
          {reporting && <ReportForm listingId={listing.id} onClose={() => setReporting(false)} />}
        </article>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          {isOwner ? (
            <Panel className="p-5">
              <p className="font-bold">This is your listing.</p>
              <Button className="mt-3" to={`/provider/listings/${listing.id}`}>Manage reservations</Button>
            </Panel>
          ) : (
            <ReservePanel listing={listing} viewer={viewer} onChange={reload} />
          )}
        </aside>
      </div>
    </div>
  )
}
