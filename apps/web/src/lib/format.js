/** "0.4 km away" / "1.2 km away": 100 m steps under 1 km (never "0 km"), one decimal above. */
export function formatKm(km) {
  const shown = km < 1 ? Math.max(0.1, Math.round(km * 10) / 10) : km
  return `${shown.toFixed(1)} km away`
}
