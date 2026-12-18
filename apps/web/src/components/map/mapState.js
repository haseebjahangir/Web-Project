// Live map state: a snapshot from GET /map, kept current by live events.
// Pure functions, so every device that sees the same events draws the same map.
import { arcPoints, progressBetween, travelMinutes } from '@foodloop/shared/geo'

export const FLASH_MS = 4000
export const DECISION_MS = 6000
export const DELIVERED_LINGER_MS = 2500 // a delivered dot stays this long, then leaves

const lingering = (t, nowMs) => t.status !== 'DELIVERED' || nowMs - t.seenAt < DELIVERED_LINGER_MS

/** Drops what has run out (glows, the decision card, delivered dots). Same object if nothing did. */
export function pruneMapState(state, nowMs) {
  if (!state) return state
  const flashes = state.flashes.filter((f) => f.until > nowMs)
  const decision = state.decision && state.decision.until > nowMs ? state.decision : null
  const keep = Object.values(state.tasks).filter((t) => lingering(t, nowMs))
  const tasksChanged = keep.length !== Object.keys(state.tasks).length
  if (flashes.length === state.flashes.length && decision === state.decision && !tasksChanged) return state
  return { ...state, flashes, decision, tasks: tasksChanged ? Object.fromEntries(keep.map((t) => [t.id, t])) : state.tasks }
}

/** True while anything on the map still changes with time: a glow, a decision card or a dot. */
export function isMapBusy(state, nowMs) {
  if (!state) return false
  return state.flashes.some((f) => f.until > nowMs)
    || Boolean(state.decision && state.decision.until > nowMs)
    || Object.values(state.tasks).some((t) => moving(t, nowMs))
}

// A dot changes with time only while it travels, or while a delivered one waits to go.
// A pickup that stalls (accepted, never moved on) stays on the map without redrawing it.
function moving(t, nowMs) {
  if (t.status === 'DELIVERED') return lingering(t, nowMs)
  const p = volunteerPosition(t, nowMs)
  return Boolean(p) && p.t < 1
}

const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]))
const hasPoint = (p) => p && p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined
const isLive = (l) => l.status === 'ACTIVE' && l.quantityAvailable > 0

export function initialMapState(snapshot) {
  return {
    providers: byId(snapshot.providers.map((p) => ({ ...p, listings: p.listings.filter(isLive), dim: !p.listings.some(isLive) }))),
    organizations: byId(snapshot.organizations),
    tasks: byId(snapshot.tasks),
    flashes: [],
    decision: null,
    liveNight: null,
  }
}

/** A fresh snapshot (after a reconnect or Live Night's re-seed) that keeps the evening's caption. */
export function reloadMapState(state, snapshot, nowMs = Date.now()) {
  const next = initialMapState(snapshot)
  if (!state) return next
  return {
    ...next,
    // A reload must not wipe a glow or decision card that is still showing.
    flashes: state.flashes.filter((f) => f.until > nowMs),
    decision: state.decision && state.decision.until > nowMs ? state.decision : null,
    // Keep the caption only while the server says Live Night is still playing.
    liveNight: state.liveNight && snapshot?.liveNightRunning ? state.liveNight : null,
  }
}

function flash(state, kind, id, nowMs) {
  return [...state.flashes.filter((f) => f.until > nowMs && !(f.kind === kind && f.id === id)), { kind, id, until: nowMs + FLASH_MS }]
}

function withListing(state, listing) {
  const { provider, ...rest } = listing
  if (!provider || !hasPoint(provider)) return state
  const current = state.providers[provider.id] ?? { ...provider, listings: [] }
  const others = current.listings.filter((l) => l.id !== rest.id)
  const listings = isLive(rest) ? [...others, rest] : others
  return { ...state, providers: { ...state.providers, [provider.id]: { ...current, ...provider, listings, dim: listings.length === 0 } } }
}

function withOrg(state, org, change = {}) {
  if (!org || !hasPoint(org)) return state
  const current = state.organizations[org.id] ?? { ...org, queued: 0 }
  return { ...state, organizations: { ...state.organizations, [org.id]: { ...current, ...org, ...change(current) } } }
}

export function mapReducer(state, event, nowMs = Date.now()) {
  const d = event.data ?? {}
  switch (event.type) {
    case 'listing.posted': {
      const s = withListing(state, d.listing)
      return s === state ? state : { ...s, flashes: flash(s, 'provider', d.listing.provider.id, nowMs) }
    }
    case 'listing.updated':
    case 'listing.expired':
      return withListing(state, d.listing)
    case 'queue.joined': {
      const s = withOrg(state, d.organization, (o) => ({ queued: (o.queued ?? 0) + 1 }))
      return s === state ? state : { ...s, flashes: flash(s, 'org', d.organization.id, nowMs) }
    }
    case 'allocation.decided': {
      let s = state
      let flashes = state.flashes
      for (const r of d.results ?? []) {
        if (!r.organization) continue
        s = withOrg(s, r.organization, (o) => ({ queued: Math.max(0, (o.queued ?? 0) - 1) }))
        flashes = flash({ flashes }, 'org', r.organization.id, nowMs)
      }
      return { ...s, flashes, decision: { listingId: d.listingId, results: d.results ?? [], until: nowMs + DECISION_MS } }
    }
    case 'task.accepted':
    case 'task.picked_up':
    case 'task.delivered':
      return { ...state, tasks: { ...state.tasks, [d.task.id]: { ...d.task, seenAt: nowMs } } }
    case 'task.ended': {
      const { [d.taskId]: _gone, ...tasks } = state.tasks
      return { ...state, tasks }
    }
    case 'livenight.step':
      // Setting the stage: the database is about to be re-seeded, so nothing on the map is current.
      if (d.clearing) return { ...state, providers: {}, organizations: {}, tasks: {}, flashes: [], decision: null, liveNight: d }
      return { ...state, liveNight: d.stopped ? null : d }
    default:
      return state
  }
}

function along(from, to, t) {
  const steps = 64
  const [lat, lng] = arcPoints(from, to, steps)[Math.round(t * steps)]
  return { lat, lng }
}

/** Where a volunteer is estimated to be now: no GPS, just status times and an average speed. */
export function volunteerPosition(task, nowMs) {
  if (!hasPoint(task.from) || !hasPoint(task.to)) return null
  if (task.status === 'DELIVERED') return { lat: task.to.lat, lng: task.to.lng, leg: 'arrived', t: 1 }
  if (task.status === 'ACCEPTED') {
    const start = hasPoint(task.start) ? task.start : task.from
    const t = progressBetween(Date.parse(task.acceptedAt), travelMinutes(start, task.from) * 60000, nowMs)
    return { ...along(start, task.from, t), leg: 'to-pickup', t }
  }
  const t = progressBetween(Date.parse(task.pickedUpAt), travelMinutes(task.from, task.to) * 60000, nowMs)
  return { ...along(task.from, task.to, t), leg: 'to-dropoff', t }
}
