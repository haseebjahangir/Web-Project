import { Link } from 'react-router-dom'
import { api } from '../../lib/api.js'
import { useApi } from '../../lib/hooks.js'
import { DailyStackedBars, HorizontalBars } from '../../components/charts.jsx'
import { ErrorNote, Loading, PageHeader, Panel } from '../../components/ui.jsx'

export default function AdminOverview() {
  const { data, loading, error, reload } = useApi(() => api.stats(), [], { interval: 30000 })
  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const { totals, days, byProvider, volunteers, byMode, counts } = data
  const rate = Math.round(totals.rescueRate * 100)

  return (
    <div>
      <PageHeader kicker="Admin · Islamabad pilot" title="Overview" subtitle="Food recovered across the Islamabad pilot." />

      {/* Headline: the one number that matters, with its parts beside it */}
      <section className="mb-8 grid gap-px overflow-hidden nb rounded-lg bg-line md:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div className="bg-basil p-5 text-white">
          <p className="text-sm text-white/80">Rescue rate</p>
          <p className="tabular font-display text-5xl font-extrabold">{rate}%</p>
          <p className="text-sm text-white/80">of food that closed was collected rather than wasted</p>
        </div>
        {[
          ['Rescued', totals.collected, 'portions collected'],
          ['Expired', totals.expired, 'portions not collected'],
          ['On the way', totals.reserved + totals.available, `${totals.reserved} reserved, ${totals.available} still free`],
        ].map(([label, value, note]) => (
          <div key={label} className="bg-white p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="tabular font-display text-3xl font-extrabold">{value}</p>
            <p className="text-sm text-muted">{note}</p>
          </div>
        ))}
      </section>

      {(counts.pendingVerifications > 0 || counts.openReports > 0) && (
        <div className="mb-8 flex flex-wrap gap-3">
          {counts.pendingVerifications > 0 && (
            <Link to="/admin/verifications" className="rounded-md bg-sticker px-4 py-2 font-bold hover:brightness-95">
              {counts.pendingVerifications} account{counts.pendingVerifications > 1 ? 's' : ''} waiting for verification
            </Link>
          )}
          {counts.openReports > 0 && (
            <Link to="/admin/reports" className="rounded-md bg-tomato px-4 py-2 font-bold text-white hover:bg-tomato-dark">
              {counts.openReports} open report{counts.openReports > 1 ? 's' : ''}
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <h2 className="mb-4 text-lg font-bold">Last 14 days</h2>
          <DailyStackedBars days={days} />
        </Panel>
        <Panel className="p-5">
          <h2 className="mb-4 text-lg font-bold">Who's on the platform</h2>
          <dl className="tabular grid grid-cols-2 gap-y-3">
            {[
              ['Live listings', counts.activeListings],
              ['Verified providers', counts.providers],
              ['Verified organizations', counts.organizations],
              ['Individuals', counts.individuals],
              ['Volunteers', counts.volunteers],
              ['Pickups needing a volunteer', counts.openTasks],
              ['Missed pickups', counts.noShows30d],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel className="p-5">
          <h2 className="mb-4 text-lg font-bold">Portions rescued by provider</h2>
          <HorizontalBars rows={byProvider} valueKey="collected" />
        </Panel>
        <Panel className="p-5">
          <h2 className="mb-4 text-lg font-bold">Deliveries by volunteer</h2>
          <HorizontalBars rows={volunteers} valueKey="delivered" />
        </Panel>
        <Panel className="p-5">
          <h2 className="mb-4 text-lg font-bold">Donations vs rescue deals</h2>
          <table className="tabular w-full">
            <thead className="text-left text-sm text-muted"><tr><th className="pb-2 font-normal">Type</th><th className="pb-2 text-right font-normal">Listed</th><th className="pb-2 text-right font-normal">Rescued</th></tr></thead>
            <tbody>
              {byMode.map((m) => (
                <tr key={m.mode} className="border-t border-line">
                  <td className="py-2 font-bold">{m.mode === 'DONATION' ? 'Free donations' : 'Rescue deals'}</td>
                  <td className="py-2 text-right">{m.listed}</td>
                  <td className="py-2 text-right">{m.collected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </div>
  )
}
