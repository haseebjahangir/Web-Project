// Two small hand-built SVG charts for the admin dashboard.
// Palette validated with the dataviz skill's validator (light surface, all checks pass):
//   rescued #3A8F68, expired #C76E1F.

import { useState } from 'react'
import { formatDay } from '../lib/time.js'

export const SERIES = {
  collected: { label: 'Rescued', color: '#3A8F68' },
  expired: { label: 'Expired', color: '#C76E1F' },
}

/** Axis ticks from 0 in even, round steps (1, 2, 2.5 or 5 × 10ⁿ), ending at or above max. */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1]
  const raw = max / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw - 1e-12)
  const n = Math.ceil(max / step - 1e-9)
  return Array.from({ length: n + 1 }, (_, i) => +(i * step).toFixed(10))
}

/** Path for a bar with 4px rounded top corners only, anchored to the baseline. */
function topRoundedRect(x, y, w, h, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, h, w / 2)
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`
}

/** Stacked daily bars: rescued (bottom) + expired (top). Hover shows the day's numbers. */
export function DailyStackedBars({ days }) {
  const [hover, setHover] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const W = 640, H = 220, padL = 36, padB = 26, padT = 10
  const plotW = W - padL - 8
  const plotH = H - padB - padT
  const ticks = niceTicks(Math.max(...days.map((d) => d.collected + d.expired)))
  const max = ticks.at(-1)
  const todayIdx = days.length - 1 // the series ends with today, which is still going
  const slot = plotW / days.length
  const barW = Math.min(28, slot - 6)
  const y = (v) => padT + plotH - (v / max) * plotH

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex gap-4 text-sm" aria-label="Legend">
          {Object.values(SERIES).map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
        <button className="text-sm font-bold text-basil hover:underline" onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead className="text-left text-muted"><tr><th className="py-1 font-normal">Day</th><th className="py-1 font-normal">Rescued</th><th className="py-1 font-normal">Expired</th></tr></thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} className="border-t border-line"><td className="py-1">{formatDay(d.day)}{days.indexOf(d) === todayIdx && ' (today so far)'}</td><td className="py-1">{d.collected}</td><td className="py-1">{d.expired}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Portions rescued and expired per day, last 14 days">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth="1" />
                <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)" className="tabular">{t}</text>
              </g>
            ))}
            {days.map((d, i) => {
              const x = padL + i * slot + (slot - barW) / 2
              const hCol = (d.collected / max) * plotH
              const hExp = (d.expired / max) * plotH
              const gap = d.collected > 0 && d.expired > 0 ? 2 : 0
              const base = padT + plotH
              return (
                <g key={d.day} opacity={i === todayIdx ? 0.5 : 1}>
                  {/* collected sits on the baseline; square top if expired stacks on it */}
                  {d.collected > 0 && (
                    d.expired > 0
                      ? <rect x={x} y={base - hCol} width={barW} height={hCol} fill={SERIES.collected.color} />
                      : <path d={topRoundedRect(x, base - hCol, barW, hCol)} fill={SERIES.collected.color} />
                  )}
                  {d.expired > 0 && (
                    <path d={topRoundedRect(x, base - hCol - gap - hExp, barW, hExp)} fill={SERIES.expired.color} />
                  )}
                  {i === todayIdx ? (
                    <text x={x + barW / 2} y={H - 8} textAnchor="end" fontSize="11" fill="var(--color-muted)">today so far</text>
                  ) : (i % 2 === 0 || days.length <= 7) && i < todayIdx - 1 && (
                    <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{formatDay(d.day)}</text>
                  )}
                  {/* generous invisible hit target */}
                  <rect
                    x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent"
                    onMouseEnter={() => setHover({ i, d })} onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover({ i, d })} onBlur={() => setHover(null)} tabIndex={0}
                    aria-label={`${formatDay(d.day)}${i === todayIdx ? ' (today so far)' : ''}: ${d.collected} rescued, ${d.expired} expired`}
                  />
                </g>
              )
            })}
          </svg>
          {hover && (
            <div
              className="pointer-events-none absolute top-0 nb rounded-md bg-paper px-3 py-2 text-sm"
              style={{ left: `${Math.min(80, ((padL + hover.i * slot) / W) * 100)}%` }}
            >
              <p className="font-bold">{formatDay(hover.d.day)}{hover.i === todayIdx && ', so far'}</p>
              <p className="tabular flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.collected.color }} />{hover.d.collected} rescued</p>
              <p className="tabular flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.expired.color }} />{hover.d.expired} expired</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Single-series horizontal bars (one colour, so no legend). */
export function HorizontalBars({ rows, valueKey, labelKey = 'name', unit = '' }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]))
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id ?? r[labelKey]}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="truncate font-bold">{r[labelKey]}</span>
            <span className="tabular text-muted">{r[valueKey]}{unit}</span>
          </div>
          <div className="h-3 rounded-r bg-crate">
            <div className="h-3 rounded-r" style={{ width: `${(r[valueKey] / max) * 100}%`, background: SERIES.collected.color }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
