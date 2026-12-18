// One-line popups for what is happening elsewhere on FoodLoop (#8).
// Payloads are the public-safe ones from apps/api/src/modules/live/payloads.js:
// individuals only ever appear as "A neighbour".

const units = (n, unit) => `${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`
const lowerFirst = (s) => (s.startsWith('A ') ? `a ${s.slice(2)}` : s)

/** The sentence for a live event, or null when it is not worth a popup. */
export function messageFor(event) {
  const d = event?.data ?? {}
  switch (event?.type) {
    case 'listing.posted': {
      const l = d.listing
      if (!l?.provider) return null
      return `${l.provider.name} just posted ${units(l.quantityAvailable, l.unit)} of ${l.title}.`
    }
    case 'reservation.made':
      return `${d.who} just reserved ${units(d.quantity, d.unit)} of ${d.title}.`
    case 'allocation.decided': {
      const n = (d.results ?? []).filter((r) => r.granted > 0).length
      if (!n) return null
      return n === 1 ? `${d.title} went to 1 organization.` : `${d.title} was shared between ${n} organizations.`
    }
    case 'task.picked_up':
      return d.task?.orgName ? `A volunteer is on the way with ${d.task.orgName}'s food.` : null
    case 'handover.confirmed':
      return `${units(d.quantity, d.unit)} reached ${lowerFirst(d.who)}.`
    default:
      return null
  }
}

/** Runs fn and returns true at most once per `ms`; calls in between are dropped. */
export function createThrottle(ms) {
  let last = -Infinity
  return (fn) => {
    const now = Date.now()
    if (now - last < ms) return false
    last = now
    fn()
    return true
  }
}

/** A line for the presenter's live feed: the toast sentence, plus quieter events. Null to skip. */
export function feedLine(event) {
  const said = messageFor(event)
  if (said) return said
  const d = event?.data ?? {}
  switch (event?.type) {
    case 'task.accepted':
      return d.task?.orgName ? `A volunteer is heading out for ${d.task.orgName}'s food.` : 'A volunteer accepted a pickup.'
    case 'task.delivered':
      return 'A volunteer delivered food.'
    case 'listing.expired':
      return d.listing?.title ? `${d.listing.title} closed.` : null
    case 'livenight.step':
      return d.clearing || !d.label ? null : `Live Night: ${d.label}`
    default:
      return null
  }
}
