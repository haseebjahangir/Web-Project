import { useState } from 'react'
import { LiveMap } from '../components/map/LazyMaps.jsx'
import ImpactCounter from '../components/ImpactCounter.jsx'
import { api, USE_MOCK } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { peakHours } from '../lib/heat.js'

const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`

/** Kilograms rescued by hour of the day, as a strip of 24 bars. */
function HourStrip({ hours, kind }) {
  const verb = kind === 'wasted' ? 'wasted' : 'rescued'
  const max = Math.max(1, ...hours)
  const peaks = peakHours(hours, 2)
  return (
    <figure className="nb rounded-xl bg-paper p-4">
      <figcaption className="mb-2 text-sm">
        <span className="font-bold">{kind === 'wasted' ? 'When food goes to waste' : 'When food gets rescued'}</span>
        {peaks.length > 0 && <span className="text-muted"> · busiest around {peaks.map(hourLabel).join(' and ')}</span>}
      </figcaption>
      <div className="flex h-16 items-end gap-0.5" role="img"
        aria-label={`Kilograms ${verb} by hour over the last 30 days. ${peaks.length ? `Busiest: ${peaks.map(hourLabel).join(', ')}.` : `None ${verb} yet.`}`}>
        {hours.map((kg, h) => (
          <div key={h} title={`${hourLabel(h)}: ${Math.round(kg)} kg`} className={`flex-1 rounded-t-sm ${kind === 'wasted' ? 'bg-tomato' : 'bg-basil'}`}
            style={{ height: `${(kg / max) * 100}%`, minHeight: kg > 0 ? 2 : 0, opacity: kg > 0 ? 0.35 + 0.65 * (kg / max) : 1 }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span><span>11 pm</span></div>
    </figure>
  )
}

// Full-screen live map of Islamabad.
export default function MapPage() {
  const [layer, setLayer] = useState('') // '', 'rescued' or 'wasted'
  const showHeat = Boolean(layer)
  const { data: heat } = useApi(() => (USE_MOCK || !showHeat ? Promise.resolve(null) : api.heat(30)), [showHeat])
  const heatSet = !heat || !layer ? null : layer === 'wasted' ? heat.wasted : heat
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-basil">Islamabad, live</h1>
          <p className="mt-1 text-muted">Every pin is real activity on FoodLoop: food posted, organizations waiting, volunteers on the road.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Last 30 days on the map">
          <span className="text-sm font-bold">Last 30 days:</span>
          {[['rescued', 'Where food was rescued', 'bg-basil text-white'], ['wasted', 'Where food was wasted', 'bg-tomato text-white']].map(([v, label, on]) => (
            <button key={v} type="button" aria-pressed={layer === v} onClick={() => setLayer((cur) => (cur === v ? '' : v))}
              className={`nb-press rounded-md px-3 py-2 text-sm font-bold ${layer === v ? on : 'bg-paper'}`}>{label}</button>
          ))}
        </div>
      </div>
      <ImpactCounter className="mt-4" />
      <LiveMap className="mt-4 h-[70vh] min-h-[420px] rounded-2xl ring-1 ring-line" heat={heatSet ? { sectors: heatSet.sectors, kind: layer } : null} />
      {heatSet && <div className="mt-4"><HourStrip hours={heatSet.hours} kind={layer} /></div>}
    </div>
  )
}
