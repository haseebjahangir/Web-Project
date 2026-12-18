// Where the story's moving dot is at time t, measured in steps (0 = first step,
// 1.5 = halfway from the second to the third). A step without a place keeps the
// last known place.

function placed(steps, upTo) {
  for (let i = upTo; i >= 0; i--) if (steps[i]?.lat != null) return steps[i]
  return steps.find((s) => s.lat != null) ?? null
}

/** { lat, lng, index } for progress t, or null for an empty story. */
export function storyPosition(steps, t) {
  if (!steps?.length) return null
  const max = steps.length - 1
  const c = Math.min(max, Math.max(0, t))
  const index = Math.floor(c)
  const a = placed(steps, index)
  if (!a) return null
  const next = steps[index + 1]
  const f = c - index
  if (f === 0 || !next || next.lat == null) return { lat: a.lat, lng: a.lng, index }
  return { lat: a.lat + (next.lat - a.lat) * f, lng: a.lng + (next.lng - a.lng) * f, index }
}
