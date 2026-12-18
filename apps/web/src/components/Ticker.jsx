// The strip under the header: tonight's numbers and the house rules, scrolling past.
// It updates live, pauses on hover, and stands still when the device asks for less motion.
import { api, USE_MOCK } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { formatDuration, serverNow } from '../lib/time.js'

const nf = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 })

const RULES = [
  'Free to use, always',
  'Organizations get the first hour on donations',
  'Rescue deals are at least 50% off',
  'Pay cash at pickup, FoodLoop never handles money',
  'Up to 3 free portions a day for anyone',
]

export default function Ticker() {
  const { data: impact } = useApi(() => api.platformImpact(), [], { liveTypes: ['impact.changed'] })
  const { data: listings } = useApi(() => api.listings({ sort: 'deadline' }), [], {
    interval: 60000,
    liveTypes: ['listing.posted', 'listing.updated', 'listing.expired'],
  })

  const items = []
  if (impact?.tonight) {
    items.push(`${nf.format(impact.tonight.meals)} meals saved tonight`)
    items.push(`${nf.format(impact.tonight.kg)} kg kept out of the bin`)
  }
  if (listings) {
    const open = listings.items || []
    items.push(`${open.length} listing${open.length === 1 ? '' : 's'} open now`)
    const next = open[0]
    if (next) {
      const left = new Date(next.deadline).getTime() - serverNow()
      if (left > 0) items.push(`Closing soonest: ${next.title}, ${formatDuration(left)} left`)
    }
  }
  if (impact?.allTime) items.push(`${nf.format(impact.allTime.meals)} meals rescued so far`)
  items.push(...RULES)
  if (USE_MOCK) items.unshift('Demo data')

  const row = (hidden) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((t, i) => (
        <li key={i} className="flex items-center whitespace-nowrap">
          <span className="px-4 text-basil" aria-hidden="true">★</span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="ticker overflow-hidden border-b-2 border-ink bg-paper py-2 font-mono text-xs font-bold uppercase tracking-[0.18em] text-ink" role="region" aria-label="Tonight on FoodLoop">
      <div className="ticker-track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  )
}
