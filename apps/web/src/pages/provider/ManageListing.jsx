import { Suspense, lazy, useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Bike, KeyRound, Pencil, ScanLine, Trash2 } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi } from '../../lib/hooks.js'
import { formatDateTime, formatTime } from '../../lib/time.js'
import { celebrate } from '../../lib/celebrate.js'
import { useToast } from '../../components/Toast.jsx'
import DeadlineTag from '../../components/DeadlineTag.jsx'
import { Button, ErrorNote, Input, Loading, ModeBadge, Panel, StatusPill } from '../../components/ui.jsx'
import { units } from '../../lib/constants.js'
import WhyPanel from '../../components/WhyPanel.jsx'
import Chat from '../../components/Chat.jsx'
const QrScanner = lazy(() => import('../../components/QrScanner.jsx'))

function CodeEntry({ r }) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [check, busy] = useAction(async (value) => {
    setError(null)
    try {
      await api.verifyCode(r.id, value)
      toast('Code accepted. Hand over the food.')
      celebrate()
    } catch (err) {
      setError(err.message)
    }
  })
  const submit = (e) => {
    e.preventDefault()
    check(code)
  }
  // A scanned code fills the box and is checked straight away.
  const scanned = useCallback((value) => {
    setScanning(false)
    setCode(value)
    check(value)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (r.providerConfirmed) {
    return <p className="text-sm font-bold text-basil">Handed over. Waiting for the recipient to confirm they received it.</p>
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-start gap-2">
      <div>
        <label htmlFor={`code-${r.id}`} className="sr-only">Collection code</label>
        <Input
          id={`code-${r.id}`}
          inputMode="numeric"
          maxLength={6}
          placeholder="6-digit code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="tabular w-40 tracking-widest"
          error={error}
        />
        {error && <p className="mt-1 text-sm font-bold text-tomato" role="alert">{error}</p>}
      </div>
      <Button type="submit" busy={busy} disabled={code.length !== 6}><KeyRound size={16} /> Check code</Button>
      <Button type="button" variant="secondary" onClick={() => setScanning(true)}><ScanLine size={16} /> Scan</Button>
      {scanning && <Suspense fallback={null}><QrScanner onCode={scanned} onClose={() => setScanning(false)} /></Suspense>}
    </form>
  )
}

export default function ManageListing() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, loading, error, reload } = useApi(() => api.listingReservations(id), [id], { interval: 10000 })

  const [remove, removing] = useAction(async () => {
    const active = data.items.filter((r) => ['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status)).length
    const msg = active
      ? `Remove this listing? ${active} active reservation${active > 1 ? 's' : ''} will be cancelled and those people notified.`
      : 'Remove this listing? It disappears from FoodLoop straight away.'
    if (!window.confirm(msg)) return
    try {
      await api.removeListing(id)
      toast('Listing removed')
      navigate('/provider')
    } catch (e) {
      toast(e.message, 'error')
    }
  })

  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const { listing: l, items } = data
  const handover = items.filter((r) => r.status === 'CONFIRMED')
  const others = items.filter((r) => r.status !== 'CONFIRMED')
  const editable = ['ACTIVE', 'DRAFT'].includes(l.status)

  return (
    <div>
      <Link to="/provider" className="mb-6 inline-flex items-center gap-1 font-bold text-basil hover:underline">
        <ArrowLeft size={16} /> My listings
      </Link>

      <div className="mb-8 flex flex-col gap-5 md:flex-row md:items-start">
        <DeadlineTag deadline={l.deadline} left={l.quantityAvailable} unit={l.unit} size="lg" />
        <div className="min-w-0 flex-1">
          <StatusPill status={l.status} label={l.status === 'EXPIRED' ? 'Closed' : undefined} />
          <h1 className="mt-2 text-3xl font-extrabold">{l.title}</h1>
          <ModeBadge listing={l} />
          <p className="tabular mt-2 text-muted">
            {units(l.quantityTotal, l.unit)} listed · {l.quantityReserved} reserved · {l.quantityCollected} collected · {l.quantityExpired} expired
          </p>
          <p className="text-sm text-muted">Collect before {formatDateTime(l.deadline, l.timezone)}</p>
          {l.priorityEndsAt && !l.windowClosed && (
            <p className="mt-1 text-sm font-bold text-basil">
              Organizations-only window until {formatTime(l.priorityEndsAt, l.timezone)} · {l.queuedCount} queued
            </p>
          )}
        </div>
        {editable && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" to={`/provider/listings/${l.id}/edit`}><Pencil size={16} /> Edit</Button>
            <Button variant="danger" busy={removing} onClick={remove}><Trash2 size={16} /> Remove</Button>
          </div>
        )}
      </div>

      <section className="mb-10">
        <h2 className="text-xl font-bold">Waiting for handover</h2>
        <p className="mb-3 text-muted">Ask the person collecting for their 6-digit code, then scan its QR code or type it in.</p>
        {handover.length === 0 ? (
          <p className="rounded-lg border-2 border-dashed border-ink/60 bg-paper/60 p-5 text-muted">No one is waiting to collect right now.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {handover.map((r) => (
              <Panel key={r.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-lg font-bold">{units(r.quantity, l.unit)} for {r.requester.name}</p>
                  {r.task ? (
                    <p className="flex items-center gap-1 text-sm text-muted">
                      <Bike size={14} /> {r.task.volunteer ? `Volunteer ${r.task.volunteer.name} is collecting` : 'Waiting for a volunteer to accept'}
                    </p>
                  ) : (
                    <p className="text-sm text-muted">Collecting in person</p>
                  )}
                  {l.mode === 'RESCUE_DEAL' && <p className="tabular text-sm font-bold">Collect Rs {r.quantity * l.price} in cash</p>}
                  <Chat reservationId={r.id} className="mt-2" />
                </div>
                <CodeEntry r={r} />
              </Panel>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">All requests</h2>
        {others.length === 0 ? (
          <p className="text-muted">No other requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left">
              <thead className="border-b border-line text-sm text-muted">
                <tr><th className="py-2 pr-4 font-normal">Who</th><th className="py-2 pr-4 font-normal">Quantity</th><th className="py-2 pr-4 font-normal">Status</th><th className="py-2 font-normal">When</th></tr>
              </thead>
              <tbody>
                {others.map((r) => (
                  <tr key={r.id} className="border-b border-line">
                    <td className="py-3 pr-4 font-bold">{r.requester.name}<span className="block text-xs font-normal text-muted">{r.requester.role === 'ORGANIZATION' ? 'Organization' : 'Individual'}{r.score !== null && ` · score ${r.score}`}</span><WhyPanel reasons={r.reasons} className="mt-1 font-normal" /></td>
                    <td className="tabular py-3 pr-4">{r.quantity}</td>
                    <td className="py-3 pr-4"><StatusPill status={r.status} /></td>
                    <td className="py-3 text-sm text-muted">{formatDateTime(r.createdAt, l.timezone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
