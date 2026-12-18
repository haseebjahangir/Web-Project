import { describe, it, expect } from 'vitest'
import { AREA_CENTERS, travelMinutes } from '@foodloop/shared/geo'
import { initialMapState, mapReducer, reloadMapState, volunteerPosition, FLASH_MS } from './mapState.js'

const G9 = AREA_CENTERS['G-9']
const I8 = AREA_CENTERS['I-8']
const provider = { id: 1, name: 'Karachi Grill', initials: 'KG', area: 'G-9', lat: G9.lat, lng: G9.lng }
const org = { id: 7, name: 'Hope Foundation', area: 'I-8', lat: I8.lat, lng: I8.lng }
const listing = (over = {}) => ({ id: 10, title: 'Chicken biryani', unit: 'portions', status: 'ACTIVE', quantityAvailable: 40, provider, ...over })
const ev = (type, data) => ({ id: 1, type, at: '2026-12-15T15:00:00.000Z', data })
const empty = () => initialMapState({ providers: [], organizations: [], tasks: [] })

describe('map state', () => {
  it('listing.posted adds the provider and lights it up for 4 seconds', () => {
    const s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 1000)
    expect(s.providers[1].listings.map((l) => l.id)).toEqual([10])
    expect(s.providers[1].dim).toBe(false)
    expect(s.flashes).toContainEqual({ kind: 'provider', id: 1, until: 1000 + FLASH_MS })
    expect(FLASH_MS).toBe(4000)
  })

  it('listing.updated with nothing left dims the provider', () => {
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 0)
    s = mapReducer(s, ev('listing.updated', { listing: listing({ quantityAvailable: 0 }) }), 10)
    expect(s.providers[1].listings).toEqual([])
    expect(s.providers[1].dim).toBe(true)
  })

  it('listing.expired removes the listing', () => {
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 0)
    s = mapReducer(s, ev('listing.expired', { listing: listing({ status: 'EXPIRED', quantityAvailable: 0 }) }), 10)
    expect(s.providers[1].listings).toEqual([])
  })

  it('queue.joined adds the organization and makes it pulse', () => {
    const s = mapReducer(empty(), ev('queue.joined', { listingId: 10, organization: org, quantity: 5 }), 500)
    expect(s.organizations[7]).toMatchObject({ name: 'Hope Foundation', queued: 1 })
    expect(s.flashes).toContainEqual({ kind: 'org', id: 7, until: 500 + FLASH_MS })
  })

  it('allocation.decided pulses each organization and remembers the decision', () => {
    let s = mapReducer(empty(), ev('queue.joined', { listingId: 10, organization: org, quantity: 5 }), 0)
    s = mapReducer(s, ev('allocation.decided', { listingId: 10, results: [{ organization: org, requested: 5, granted: 5, reasons: ['x'] }] }), 100)
    expect(s.organizations[7].queued).toBe(0)
    expect(s.decision).toMatchObject({ listingId: 10, until: 100 + 6000 })
  })

  it('task.picked_up stores the task and task.delivered marks it delivered', () => {
    const task = { id: 3, status: 'PICKED_UP', from: G9, to: I8, start: null, pickedUpAt: '2026-12-15T15:00:00.000Z' }
    let s = mapReducer(empty(), ev('task.picked_up', { task }), 0)
    expect(s.tasks[3].status).toBe('PICKED_UP')
    s = mapReducer(s, ev('task.delivered', { task: { ...task, status: 'DELIVERED' } }), 0)
    expect(s.tasks[3].status).toBe('DELIVERED')
  })

  it('an unknown event returns the same state', () => {
    const s = empty()
    expect(mapReducer(s, ev('something.else', {}), 0)).toBe(s)
  })

  it('drops flashes that have ended on the next event', () => {
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 0)
    s = mapReducer(s, ev('queue.joined', { listingId: 10, organization: org, quantity: 1 }), FLASH_MS + 1)
    expect(s.flashes.map((f) => f.kind)).toEqual(['org'])
  })
})

describe('volunteer position', () => {
  const pickedUpAt = Date.parse('2026-12-15T15:00:00.000Z')
  const task = { id: 3, status: 'PICKED_UP', from: G9, to: I8, start: null, pickedUpAt: new Date(pickedUpAt).toISOString() }

  it('is at the restaurant right after pickup', () => {
    const p = volunteerPosition(task, pickedUpAt)
    expect(p.lat).toBeCloseTo(G9.lat, 6)
    expect(p.lng).toBeCloseTo(G9.lng, 6)
  })

  it('arrives at the organization after the travel time, and stays there', () => {
    const later = pickedUpAt + travelMinutes(G9, I8) * 60000 + 1
    for (const t of [later, later + 3_600_000]) {
      const p = volunteerPosition(task, t)
      expect(p.lat).toBeCloseTo(I8.lat, 6)
      expect(p.lng).toBeCloseTo(I8.lng, 6)
    }
  })

  it('heads to the restaurant from the volunteer\'s home after accepting', () => {
    const home = AREA_CENTERS['F-7']
    const p = volunteerPosition({ ...task, status: 'ACCEPTED', start: home, acceptedAt: new Date(pickedUpAt).toISOString(), pickedUpAt: null }, pickedUpAt)
    expect(p.lat).toBeCloseTo(home.lat, 6)
  })

  it('has no position without a destination', () => {
    expect(volunteerPosition({ ...task, to: { lat: null, lng: null } }, pickedUpAt)).toBeNull()
  })
})

describe('reloadMapState', () => {
  it('keeps the Live Night caption when the snapshot reloads mid-evening', () => {
    const step = { index: 1, total: 16, label: 'Early evening.', reset: true }
    const before = mapReducer(initialMapState({ providers: [], organizations: [], tasks: [] }), { type: 'livenight.step', data: step }, 0)
    const after = reloadMapState(before, { providers: [{ id: 9, name: 'Karachi Grill', lat: 33.69, lng: 73.03, listings: [] }], organizations: [], tasks: [], liveNightRunning: true })
    expect(after.liveNight).toEqual(step)
    expect(Object.keys(after.providers)).toEqual(['9'])
  })

  it('drops the caption when the snapshot says Live Night is no longer playing (e.g. the API restarted)', () => {
    const step = { index: 7, total: 16, label: 'Rizq will collect.', reset: false }
    const before = mapReducer(initialMapState({ providers: [], organizations: [], tasks: [] }), { type: 'livenight.step', data: step }, 0)
    expect(reloadMapState(before, { providers: [], organizations: [], tasks: [], liveNightRunning: false }).liveNight).toBeNull()
  })

  it('keeps glows and the decision card that have not run out, so a reload does not wipe the moment', () => {
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 1000)
    s = mapReducer(s, ev('allocation.decided', { listingId: 10, results: [] }), 1000)
    const snap = { providers: [{ ...provider, listings: [] }], organizations: [], tasks: [] }
    const soon = reloadMapState(s, snap, 1500)
    expect(soon.flashes.map((f) => f.id)).toEqual([1])
    expect(soon.decision?.listingId).toBe(10)
    const late = reloadMapState(s, snap, 1000 + FLASH_MS + 60_000)
    expect(late.flashes).toEqual([])
    expect(late.decision).toBeNull()
  })

  it('starts fresh when there was no state yet', () => {
    expect(reloadMapState(null, { providers: [], organizations: [], tasks: [] }).liveNight ?? null).toBeNull()
  })
})

describe('Live Night stop', () => {
  it('a stopped step clears the caption', () => {
    const s = mapReducer(empty(), ev('livenight.step', { index: 7, total: 16, label: 'Rizq will collect.' }), 0)
    expect(mapReducer(s, ev('livenight.step', { index: 7, total: 16, label: 'Live Night stopped.', stopped: true }), 0).liveNight).toBeNull()
  })
})

describe('ended pickups', () => {
  it('task.ended removes the volunteer dot', () => {
    const task = { id: 5, status: 'ACCEPTED', from: provider, to: org, start: null, acceptedAt: '2026-12-15T15:00:00.000Z' }
    const s = mapReducer(empty(), ev('task.accepted', { task }), 0)
    expect(Object.keys(s.tasks)).toEqual(['5'])
    expect(mapReducer(s, ev('task.ended', { taskId: 5 }), 0).tasks).toEqual({})
  })
})


describe('pruning, so an idle map stops re-rendering', () => {
  it('drops expired glows, an expired decision and delivered pickups past their linger', async () => {
    const { pruneMapState, isMapBusy, DELIVERED_LINGER_MS } = await import('./mapState.js')
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 0)
    s = mapReducer(s, ev('allocation.decided', { listingId: 10, results: [] }), 0)
    s = mapReducer(s, ev('task.delivered', { task: { id: 5, status: 'DELIVERED', from: provider, to: org } }), 0)
    expect(isMapBusy(s, 100)).toBe(true)
    const later = 60_000
    const pruned = pruneMapState(s, later)
    expect(pruned.flashes).toEqual([])
    expect(pruned.decision).toBeNull()
    expect(pruned.tasks).toEqual({})
    expect(isMapBusy(pruned, later)).toBe(false)
    expect(DELIVERED_LINGER_MS).toBeGreaterThan(0)
  })

  it('keeps a pickup that is still on the road, and stays busy for it', async () => {
    const { pruneMapState, isMapBusy } = await import('./mapState.js')
    const s = mapReducer(empty(), ev('task.accepted', { task: { id: 6, status: 'ACCEPTED', from: provider, to: org, acceptedAt: '2026-12-15T15:00:00.000Z' } }), 0)
    const pruned = pruneMapState(s, 60_000)
    expect(Object.keys(pruned.tasks)).toEqual(['6'])
    expect(isMapBusy(pruned, 60_000)).toBe(true)
  })

  it("stops being busy once a volunteer's dot has reached where it was going, but keeps the dot", async () => {
    const { pruneMapState, isMapBusy } = await import('./mapState.js')
    const acceptedAt = '2026-12-15T15:00:00.000Z'
    const s = mapReducer(empty(), ev('task.accepted', { task: { id: 7, status: 'ACCEPTED', from: provider, to: org, start: org, acceptedAt } }), 0)
    const hoursLater = Date.parse(acceptedAt) + 3 * 3_600_000 // long arrived at the pickup, never marked picked up
    expect(isMapBusy(s, hoursLater)).toBe(false)
    expect(Object.keys(pruneMapState(s, hoursLater).tasks)).toEqual(['7'])
  })

  it('returns the same object when nothing expired, so React can skip the render', async () => {
    const { pruneMapState } = await import('./mapState.js')
    const s = empty()
    expect(pruneMapState(s, 1)).toBe(s)
  })
})

describe('Live Night setting the stage', () => {
  it('a clearing step empties the map so old pins do not linger while it re-seeds', () => {
    let s = mapReducer(empty(), ev('listing.posted', { listing: listing() }), 0)
    expect(Object.keys(s.providers)).not.toHaveLength(0)
    s = mapReducer(s, ev('livenight.step', { index: 0, total: 9, label: 'Setting the stage…', clearing: true }), 0)
    expect(s.providers).toEqual({})
    expect(s.tasks).toEqual({})
    expect(s.flashes).toEqual([])
    expect(s.liveNight.label).toBe('Setting the stage…')
  })
})
