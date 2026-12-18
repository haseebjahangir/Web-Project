// Post several listings at once (#15): one row per dish, shared deadline and mode.
// All rows go live together, or none do and the bad rows are marked.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { suggestCategory } from '@foodloop/shared'
import { api } from '../../lib/api.js'
import { useAction } from '../../lib/hooks.js'
import { CATEGORIES, UNITS } from '../../lib/constants.js'
import { fromLocalInput, serverNow, toLocalInput } from '../../lib/time.js'
import { useToast } from '../../components/Toast.jsx'
import { Button, Field, Input, PageHeader, Select } from '../../components/ui.jsx'

const MAX_ROWS = 10
let nextKey = 1
const blankRow = () => ({ key: nextKey++, title: '', category: CATEGORIES[0], picked: false, quantityTotal: 10, unit: 'portions', price: '', originalPrice: '' })

export default function BulkPost() {
  const navigate = useNavigate()
  const toast = useToast()
  const [mode, setMode] = useState('DONATION')
  const [deadline, setDeadline] = useState(() => toLocalInput(new Date(serverNow() + 2 * 3600000).toISOString()))
  const [rows, setRows] = useState(() => [blankRow(), blankRow(), blankRow()])
  const [errors, setErrors] = useState({})
  const deal = mode === 'RESCUE_DEAL'

  const update = (key, patch) => setRows((rs) => rs.map((r) => {
    if (r.key !== key) return r
    const next = { ...r, ...patch }
    if ('title' in patch && !r.picked) next.category = suggestCategory(patch.title) ?? r.category
    return next
  }))
  const err = (i, field) => errors[`listings.${i}.${field}`]

  const [submit, busy] = useAction(async (e) => {
    e.preventDefault()
    setErrors({})
    const filled = rows.filter((r) => r.title.trim())
    if (!filled.length) return setErrors({ form: 'Add at least one dish.' })
    try {
      const { listings } = await api.bulkListings(filled.map((r) => ({
        title: r.title, category: r.category, unit: r.unit, quantityTotal: Number(r.quantityTotal), mode,
        deadline: fromLocalInput(deadline), dietary: ['Halal'],
        ...(deal && { price: Number(r.price) || 0, originalPrice: Number(r.originalPrice) || null }),
      })))
      toast(`${listings.length} listings are live`)
      navigate('/provider')
    } catch (error) {
      // Row numbers in the errors count filled rows only; map them back to the table.
      const details = error.details || { form: error.message }
      const mapped = {}
      for (const [k, v] of Object.entries(details)) {
        const m = k.match(/^listings\.(\d+)\.(.+)$/)
        if (m) mapped[`listings.${rows.indexOf(filled[Number(m[1])])}.${m[2]}`] = v
        else mapped[k] = v
      }
      setErrors(mapped)
    }
  })

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader kicker="Provider · Post several" title="Post several dishes at once"
        subtitle="One row per dish. They share a deadline and go live together. Leave a row's name empty to skip it." />
      <form onSubmit={submit} className="nb flex flex-col gap-5 rounded-xl bg-paper p-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" id="bulk-mode">
            <Select id="bulk-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="DONATION">Free donation</option>
              <option value="RESCUE_DEAL">Rescue deal (at least 50% off)</option>
            </Select>
          </Field>
          <Field label="Collect before (Islamabad time)" id="bulk-deadline" error={errors['listings.0.deadline'] || Object.entries(errors).find(([k]) => k.endsWith('.deadline'))?.[1]}>
            <Input id="bulk-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="pb-2 pr-2 font-normal">Dish</th>
                <th className="pb-2 pr-2 font-normal">Category</th>
                <th className="w-20 pb-2 pr-2 font-normal">Qty</th>
                <th className="w-28 pb-2 pr-2 font-normal">Unit</th>
                {deal && <th className="w-24 pb-2 pr-2 font-normal">Normal Rs</th>}
                {deal && <th className="w-24 pb-2 pr-2 font-normal">Deal Rs</th>}
                <th className="w-10 pb-2"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const rowError = ['title', 'category', 'quantityTotal', 'price', 'originalPrice'].map((f) => err(i, f)).find(Boolean)
                return (
                  <tr key={r.key} className="align-top">
                    <td className="py-1 pr-2">
                      <Input aria-label={`Dish ${i + 1}`} placeholder={i === 0 ? 'e.g. Chicken karahi' : ''} value={r.title} onChange={(e) => update(r.key, { title: e.target.value })} error={err(i, 'title')} />
                      {rowError && <p className="mt-1 text-xs font-bold text-tomato" role="alert">{rowError}</p>}
                    </td>
                    <td className="py-1 pr-2">
                      <Select aria-label={`Category for dish ${i + 1}`} value={r.category} onChange={(e) => update(r.key, { category: e.target.value, picked: true })}>
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </Select>
                    </td>
                    <td className="py-1 pr-2"><Input aria-label={`Quantity for dish ${i + 1}`} type="number" min="1" value={r.quantityTotal} onChange={(e) => update(r.key, { quantityTotal: e.target.value })} error={err(i, 'quantityTotal')} /></td>
                    <td className="py-1 pr-2">
                      <Select aria-label={`Unit for dish ${i + 1}`} value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })}>
                        {UNITS.map((u) => <option key={u}>{u}</option>)}
                      </Select>
                    </td>
                    {deal && <td className="py-1 pr-2"><Input aria-label={`Normal price for dish ${i + 1}`} type="number" min="1" value={r.originalPrice} onChange={(e) => update(r.key, { originalPrice: e.target.value })} error={err(i, 'originalPrice')} /></td>}
                    {deal && <td className="py-1 pr-2"><Input aria-label={`Deal price for dish ${i + 1}`} type="number" min="1" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} error={err(i, 'price')} /></td>}
                    <td className="py-1">
                      <button type="button" aria-label={`Remove dish ${i + 1}`} disabled={rows.length === 1}
                        onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                        className="grid size-10 place-items-center rounded-md text-muted hover:text-tomato disabled:opacity-30"><Trash2 size={16} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {errors.form && <p className="font-bold text-tomato" role="alert">{errors.form}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="secondary" disabled={rows.length >= MAX_ROWS} onClick={() => setRows((rs) => [...rs, blankRow()])}>
            <Plus size={16} /> Add a row {rows.length >= MAX_ROWS && '(10 at most)'}
          </Button>
          <Button type="submit" busy={busy}>Post {rows.filter((r) => r.title.trim()).length || ''} listings</Button>
        </div>
      </form>
    </div>
  )
}
