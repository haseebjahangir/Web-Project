// Rescue heatmap helpers (#18).
const MIN_M = 300
const MAX_M = 1200

/** Circles for the map: radius grows with the square root of kg, so area tracks the amount. */
export function heatCircles(sectors, verb = 'rescued') {
  const live = (sectors ?? []).filter((s) => s.kg > 0 && s.lat != null)
  const max = Math.max(0, ...live.map((s) => s.kg))
  return live.map((s) => ({
    ...s,
    radius: Math.round(MIN_M + (MAX_M - MIN_M) * Math.sqrt(s.kg / max)),
    label: `${s.area}: ${Number(s.kg).toLocaleString('en-PK', { maximumFractionDigits: 1 })} kg ${verb}`,
  }))
}

/** The `n` busiest hours (0–23) with any rescues, busiest first; a later hour wins a tie. */
export function peakHours(hours, n = 3) {
  return hours.map((kg, h) => ({ kg, h })).filter((x) => x.kg > 0)
    .sort((a, b) => b.kg - a.kg || b.h - a.h).slice(0, n).map((x) => x.h)
}
