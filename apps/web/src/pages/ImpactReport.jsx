// Impact report (#13): a page a business or welfare organization can print or save
// as PDF for their records, a sponsor or a CSR report. Last 7 days and this month.
import { Printer } from 'lucide-react'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { units } from '../lib/constants.js'
import { Button, ErrorNote, Loading, PageHeader } from '../components/ui.jsx'
import { HorizontalBars, SERIES } from '../components/charts.jsx'

const fmt = (n) => Number(n).toLocaleString('en-PK', { maximumFractionDigits: 1 })
const dayLabel = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
const dateLabel = (iso) => new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' })

function Figures({ title, impact, showRupees }) {
  const cells = [
    ['Meals', fmt(impact.meals)],
    ['Food saved', `${fmt(impact.kg)} kg`],
    ['CO₂e avoided', `${fmt(impact.co2eKg)} kg`],
    ...(showRupees ? [['Saved by families', `Rs ${fmt(impact.rupeesSaved)}`]] : []),
  ]
  return (
    <section className="nb break-avoid rounded-xl bg-paper p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      <dl className={`mt-3 grid grid-cols-2 gap-4 ${showRupees ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="tabular font-display text-3xl font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Meals per day, one bar per day (single series, so no legend). */
function MealsByDay({ days }) {
  const max = Math.max(1, ...days.map((d) => d.meals))
  return (
    <figure>
      <div className="flex h-40 items-end gap-2" role="img"
        aria-label={`Meals by day: ${days.map((d) => `${dayLabel(d.date)} ${d.meals}`).join(', ')}`}>
        {days.map((d) => (
          <div key={d.date} className="flex flex-1 flex-col items-center justify-end gap-1 self-stretch">
            <span className="tabular text-xs font-bold">{d.meals || ''}</span>
            <div className="w-full rounded-t border-2 border-ink" style={{ height: `${(d.meals / max) * 100}%`, minHeight: d.meals ? 4 : 0, background: SERIES.collected.color }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 border-t-2 border-ink pt-1">
        {days.map((d) => <span key={d.date} className="flex-1 text-center text-xs text-muted">{dayLabel(d.date)}</span>)}
      </div>
    </figure>
  )
}

export default function ImpactReport() {
  const { data, loading, error, reload } = useApi(() => api.report(), [])
  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const r = data
  const giver = r.role === 'PROVIDER'
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader kicker="Impact report"
        title={r.name}
        subtitle={<>Food {giver ? 'rescued from your kitchen' : 'your organization collected'} through FoodLoop. Prepared {dateLabel(r.generatedAt)}.</>}
        actions={<Button className="print:hidden" onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> Save as PDF</Button>}
      />
      <div className="grid gap-5">
        <Figures title={`Last 7 days (since ${dateLabel(r.weekStart)})`} impact={r.week} showRupees={giver} />
        <Figures title={`This month (since ${dateLabel(r.monthStart)})`} impact={r.month} showRupees={giver} />
        <section className="nb break-avoid rounded-xl bg-paper p-5">
          <h2 className="mb-4 text-lg font-bold">Meals, day by day</h2>
          <MealsByDay days={r.byDay} />
        </section>
        <section className="nb break-avoid rounded-xl bg-paper p-5">
          <h2 className="mb-4 text-lg font-bold">Most {giver ? 'rescued' : 'collected'} this month</h2>
          {r.topItems.length
            ? <HorizontalBars rows={r.topItems.map((t) => ({ ...t, label: t.title, shown: t.quantity }))} valueKey="shown" labelKey="label" unit="" />
            : <p className="text-muted">Nothing collected yet this month.</p>}
          {r.topItems.length > 0 && <p className="mt-3 text-sm text-muted">{r.topItems.map((t) => `${t.title}: ${units(t.quantity, t.unit)}`).join(' · ')}</p>}
        </section>
        <p className="text-sm text-muted">
          How we count: one portion is one meal; 0.4 kg per meal; 2.5 kg CO₂e avoided per kg of food not wasted.
          Only food that was actually collected is counted. Details at foodloop /impact/how.
        </p>
      </div>
    </div>
  )
}
