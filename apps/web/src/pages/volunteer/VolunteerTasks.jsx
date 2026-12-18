import { useState } from 'react'
import DirectionsLink from '../../components/DirectionsLink.jsx'
import { Bike, CheckCircle2, MapPin, PackageCheck } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi } from '../../lib/hooks.js'
import { formatDateTime } from '../../lib/time.js'
import { useAuth } from '../../auth/AuthContext.jsx'
import { celebrate } from '../../lib/celebrate.js'
import Chat from '../../components/Chat.jsx'
import { useToast } from '../../components/Toast.jsx'
import DeadlineTag from '../../components/DeadlineTag.jsx'
import { Button, EmptyState, Loading, PageHeader, Panel, StatusPill } from '../../components/ui.jsx'
import { units } from '../../lib/constants.js'
import MyImpact from '../../components/MyImpact.jsx'

const STEPS = [
  ['ACCEPTED', 'Accepted'],
  ['PICKED_UP', 'Picked up'],
  ['DELIVERED', 'Delivered'],
]

function Stepper({ status }) {
  const idx = STEPS.findIndex(([s]) => s === status)
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Progress">
      {STEPS.map(([s, label], i) => (
        <li key={s} className="flex items-center gap-2">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${i <= idx ? 'bg-basil text-white' : 'bg-line text-muted'}`}>
            {i < idx ? <CheckCircle2 size={14} /> : i + 1}
          </span>
          <span className={i <= idx ? 'font-bold' : 'text-muted'}>{label}</span>
          {i < STEPS.length - 1 && <span className="h-px w-4 bg-line sm:w-8" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  )
}

function TaskCard({ task, mine }) {
  const toast = useToast()
  const r = task.reservation
  const l = r.listing
  const act = (fn, msg) => async () => {
    try { await fn(); toast(msg) } catch (e) { toast(e.message, 'error') }
  }
  const [accept, accepting] = useAction(act(() => api.acceptTask(task.id), 'Pickup accepted. Head to the provider.'))
  const [deliver, delivering] = useAction(act(async () => { await api.setTaskStatus(task.id, 'DELIVERED'); celebrate() }, 'Marked delivered. The organization will confirm.'))
  const [release, releasing] = useAction(act(() => api.setTaskStatus(task.id, 'RELEASED'), 'Pickup released for another volunteer.'))

  return (
    <Panel className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row">
        <DeadlineTag deadline={l.deadline} className="self-start" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">{units(r.quantity, l.unit)} · {l.title}</p>
          <p className="mt-1 flex items-start gap-1 text-sm"><MapPin size={14} className="mt-1 shrink-0" /> <span><strong>Pick up:</strong> {l.provider.name}, {l.address}, {l.area}</span></p>
          <DirectionsLink provider={l.provider} address={l.address} area={l.area} className="mt-2" />
          <p className="mt-1 flex items-start gap-1 text-sm"><Bike size={14} className="mt-1 shrink-0" /> <span><strong>Deliver to:</strong> {r.requester.name}, {r.requester.area}</span></p>
          <p className="mt-1 text-sm text-muted">Collect before {formatDateTime(l.deadline, l.timezone)}</p>
        </div>
      </div>

      {mine ? (
        <div className="mt-4 border-t border-line pt-4">
          {['ACCEPTED', 'PICKED_UP', 'DELIVERED'].includes(task.status) ? <Stepper status={task.status} /> : <StatusPill status={task.status} />}
          {['ACCEPTED', 'PICKED_UP'].includes(task.status) && <Chat reservationId={r.id} className="mt-3" />}
          {task.status === 'ACCEPTED' && (
            <div className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="ticket rounded-lg border-2 border-dashed border-basil bg-paper px-8 py-3 text-center">
                <p className="text-xs font-bold text-muted">Show this code at pickup</p>
                <p className="tabular font-display text-3xl font-extrabold tracking-[0.2em] text-basil">{r.code}</p>
              </div>
              <div>
                <p className="text-sm">The provider types this code in to hand the food over to you.</p>
                <Button className="mt-2" size="sm" variant="ghost" busy={releasing} onClick={release}>I can't do this pickup</Button>
              </div>
            </div>
          )}
          {task.status === 'PICKED_UP' && (
            <Button className="mt-4" busy={delivering} onClick={deliver}><PackageCheck size={18} /> Mark as delivered</Button>
          )}
        </div>
      ) : (
        <Button className="mt-4" busy={accepting} onClick={accept}>Accept pickup</Button>
      )}
    </Panel>
  )
}

export default function VolunteerTasks() {
  const { user } = useAuth()
  const [tab, setTab] = useState('open')
  const open = useApi(() => api.openTasks(), [], { interval: 15000 })
  const mine = useApi(() => api.myTasks(), [], { interval: 15000 })

  const myItems = mine.data?.items || []
  const myActive = myItems.filter((t) => ['ACCEPTED', 'PICKED_UP'].includes(t.status))
  const myDone = myItems.filter((t) => !['ACCEPTED', 'PICKED_UP'].includes(t.status))
  const openItems = (open.data?.items || []).sort((a, b) => (a.reservation.listing.area === user.area ? -1 : 0) - (b.reservation.listing.area === user.area ? -1 : 0))

  const tabClass = (t) => `nb-press rounded-md px-4 py-2 font-bold ${tab === t ? 'bg-basil text-white' : 'bg-paper text-ink'}`

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Volunteer · Deliveries"
        title="Pickups"
        subtitle={`Collect food for organizations that can't come themselves. Pickups in ${user.area} are shown first.`}
      />
      <MyImpact className="mb-6" />
      <div className="mb-6 flex gap-2" role="tablist">
        <button role="tab" aria-selected={tab === 'open'} className={tabClass('open')} onClick={() => setTab('open')}>
          Available ({openItems.length})
        </button>
        <button role="tab" aria-selected={tab === 'mine'} className={tabClass('mine')} onClick={() => setTab('mine')}>
          My pickups ({myActive.length})
        </button>
      </div>

      {tab === 'open' && (
        open.loading && !open.data ? <Loading /> : openItems.length === 0 ? (
          <EmptyState icon={Bike} title="No pickups need a volunteer right now">
            When an organization asks for help collecting, it shows up here and you get a notification.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-4">{openItems.map((t) => <TaskCard key={t.id} task={t} />)}</div>
        )
      )}

      {tab === 'mine' && (
        mine.loading && !mine.data ? <Loading /> : (
          <>
            {myActive.length === 0 ? (
              <EmptyState icon={Bike} title="You have no pickups in progress" action={<Button onClick={() => setTab('open')}>See available pickups</Button>} />
            ) : (
              <div className="flex flex-col gap-4">{myActive.map((t) => <TaskCard key={t.id} task={t} mine />)}</div>
            )}
            {myDone.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-3 text-xl font-bold">Done</h2>
                <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">
                  {myDone.map((t) => (
                    <li key={t.id} className="flex items-center justify-between px-4 py-3">
                      <div>
                        <p className="font-bold">{units(t.reservation.quantity, t.reservation.listing.unit)} · {t.reservation.listing.title}</p>
                        <p className="text-sm text-muted">From {t.reservation.listing.provider.name} to {t.reservation.requester.name}</p>
                      </div>
                      <StatusPill status={t.status} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )
      )}
    </div>
  )
}
