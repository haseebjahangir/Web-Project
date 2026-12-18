// Recurring listings: the answer to "nobody updates their inventory at 3 a.m."
// A schedule drafts tonight's listing automatically; the provider only taps Publish.

import { useState } from 'react'
import { CalendarClock, Play, Trash2 } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi } from '../../lib/hooks.js'
import { CATEGORIES, DIETARY, UNITS, units } from '../../lib/constants.js'
import { useToast } from '../../components/Toast.jsx'
import { Button, ChipGroup, EmptyState, Field, Input, Loading, PageHeader, Panel, Select } from '../../components/ui.jsx'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function NewSchedule({ onDone }) {
  const toast = useToast()
  const [form, setForm] = useState({
    title: '', category: 'Bakery', mode: 'DONATION', unit: 'items', quantity: 20,
    postAt: '22:00', pickupMinutes: 90, days: [0, 1, 2, 3, 4, 5, 6], dietary: ['Halal'],
  })
  const [errors, setErrors] = useState({})
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const [submit, busy] = useAction(async (e) => {
    e.preventDefault()
    try {
      await api.createTemplate({ ...form, quantity: Number(form.quantity), pickupMinutes: Number(form.pickupMinutes) })
      toast('Schedule saved')
      onDone()
    } catch (err) {
      setErrors(err.details || { form: err.message })
    }
  })

  return (
    <Panel className="p-5">
      <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <h2 className="text-xl font-bold">New schedule</h2>
        <Field label="What do you usually have left?" id="s-title" error={errors.title}>
          <Input id="s-title" placeholder="e.g. End-of-day bread" value={form.title} onChange={(e) => set('title', e.target.value)} error={errors.title} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Usual quantity" id="s-qty" error={errors.quantity}>
            <Input id="s-qty" type="number" min="1" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field label="Unit" id="s-unit">
            <Select id="s-unit" value={form.unit} onChange={(e) => set('unit', e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select>
          </Field>
          <Field label="Category" id="s-cat">
            <Select id="s-cat" value={form.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Draft it at" id="s-time" error={errors.postAt} hint="Islamabad time. You'll get a notification.">
            <Input id="s-time" type="time" value={form.postAt} onChange={(e) => set('postAt', e.target.value)} />
          </Field>
          <Field label="Pickup window (minutes)" id="s-win" error={errors.pickupMinutes}>
            <Input id="s-win" type="number" min="30" step="15" value={form.pickupMinutes} onChange={(e) => set('pickupMinutes', e.target.value)} />
          </Field>
        </div>
        <div>
          <p className="mb-2 font-bold">On these days</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
            {DAYS.map((d, i) => {
              const on = form.days.includes(i)
              return (
                <button type="button" key={d} aria-pressed={on} onClick={() => set('days', on ? form.days.filter((x) => x !== i) : [...form.days, i])}
                  className={`nb-press w-12 rounded-md py-1.5 text-sm font-bold ${on ? 'bg-basil text-white' : 'bg-white'}`}>
                  {d}
                </button>
              )
            })}
          </div>
          {errors.days && <p className="mt-1 text-sm font-bold text-tomato">{errors.days}</p>}
        </div>
        <div>
          <p className="mb-2 font-bold">Dietary</p>
          <ChipGroup name="Dietary" options={DIETARY} value={form.dietary} onChange={(v) => set('dietary', v)} />
        </div>
        {errors.form && <p className="font-bold text-tomato">{errors.form}</p>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>Save schedule</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Panel>
  )
}

export default function Schedules() {
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const { data, loading } = useApi(() => api.templates(), [])

  const act = (fn, msg) => async () => {
    try { await fn(); toast(msg) } catch (e) { toast(e.message, 'error') }
  }

  if (loading && !data) return <Loading />
  const items = data?.items || []

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Provider · Every week"
        title="Schedules"
        subtitle="Have surplus most nights? Set it up once. FoodLoop drafts the listing at the time you choose, and you only check the quantity and publish. Drafts you don't publish never go public."
        actions={!adding && <Button onClick={() => setAdding(true)}>New schedule</Button>}
      />
      {adding && <div className="mb-8"><NewSchedule onDone={() => setAdding(false)} /></div>}

      {items.length === 0 && !adding ? (
        <EmptyState icon={CalendarClock} title="No schedules yet" action={<Button onClick={() => setAdding(true)}>New schedule</Button>}>
          A bakery that has bread left every night can schedule "20 loaves at 10 pm" and stop thinking about it.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((t) => (
            <li key={t.id}>
              <Panel className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div className="flex-1">
                  <p className="text-lg font-bold">{t.title}</p>
                  <p className="tabular text-muted">
                    ~{units(t.quantity, t.unit)} · drafted at {t.postAt} · {t.pickupMinutes} min to collect
                  </p>
                  <p className="text-sm text-muted">{t.days.length === 7 ? 'Every day' : t.days.map((d) => DAYS[d]).join(', ')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <input type="checkbox" className="h-5 w-5 accent-basil" checked={t.active}
                      onChange={act(() => api.updateTemplate(t.id, { active: !t.active }), t.active ? 'Schedule paused' : 'Schedule resumed')} />
                    Active
                  </label>
                  <Button size="sm" variant="secondary" onClick={act(() => api.runTemplate(t.id), 'Draft created. Publish it from My listings.')}>
                    <Play size={14} /> Draft now
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${t.title}`} onClick={act(() => api.deleteTemplate(t.id), 'Schedule deleted')}>
                    <Trash2 size={16} />
                  </Button>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
