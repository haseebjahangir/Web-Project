import { describe, it, expect, vi, afterEach } from 'vitest'
import { messageFor, createThrottle, feedLine } from './liveMessages.js'

const ev = (type, data) => ({ id: 1, type, at: '2026-12-15T15:00:00.000Z', data })
const grill = { id: 1, name: 'Karachi Grill', initials: 'KG', area: 'G-9' }

describe('messageFor', () => {
  it('describes a new listing', () => {
    const e = ev('listing.posted', { listing: { id: 5, title: 'Chicken biryani', unit: 'portions', quantityAvailable: 40, provider: grill } })
    expect(messageFor(e)).toBe('Karachi Grill just posted 40 portions of Chicken biryani.')
  })

  it('describes a reservation without naming the person', () => {
    const e = ev('reservation.made', { listingId: 6, title: 'Butter croissants', unit: 'items', who: 'A neighbour', quantity: 2 })
    expect(messageFor(e)).toBe('A neighbour just reserved 2 items of Butter croissants.')
  })

  it('describes an allocation', () => {
    const e = ev('allocation.decided', { listingId: 5, title: 'Chicken biryani', results: [{ granted: 24 }, { granted: 16 }] })
    expect(messageFor(e)).toBe('Chicken biryani was shared between 2 organizations.')
  })

  it('describes a volunteer pickup', () => {
    const e = ev('task.picked_up', { task: { id: 3, status: 'PICKED_UP', orgName: 'Hope Foundation' } })
    expect(messageFor(e)).toBe("A volunteer is on the way with Hope Foundation's food.")
  })

  it('describes a completed handover', () => {
    const e = ev('handover.confirmed', { listingId: 5, title: 'Chicken biryani', unit: 'portions', quantity: 24, who: 'Rizq Food Bank' })
    expect(messageFor(e)).toBe('24 portions reached Rizq Food Bank.')
  })

  it('says nothing for other events', () => {
    expect(messageFor(ev('listing.updated', { listing: {} }))).toBeNull()
    expect(messageFor(ev('impact.changed', {}))).toBeNull()
  })

  it('uses the singular for one portion and counts only organizations that got food', () => {
    expect(messageFor(ev('handover.confirmed', { quantity: 1, unit: 'portions', who: 'A neighbour' }))).toBe('1 portion reached a neighbour.')
    expect(messageFor(ev('allocation.decided', { title: 'Kheer', results: [{ granted: 5 }, { granted: 0 }] }))).toBe('Kheer went to 1 organization.')
  })
})

describe('createThrottle', () => {
  afterEach(() => vi.useRealTimers())

  it('runs at most once per interval and drops the rest', () => {
    vi.useFakeTimers()
    const throttle = createThrottle(3000)
    const fn = vi.fn()
    expect(throttle(fn)).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(throttle(fn)).toBe(false)
    vi.advanceTimersByTime(2100)
    expect(throttle(fn)).toBe(true)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})

describe('feedLine (presenter feed)', () => {
  it('uses the toast wording where there is one', () => {
    expect(feedLine(ev('handover.confirmed', { quantity: 2, unit: 'portions', who: 'Hope Shelter' }))).toBe('2 portions reached Hope Shelter.')
  })

  it('also covers volunteers, expiry and Live Night steps', () => {
    expect(feedLine(ev('task.accepted', { task: { orgName: 'Rizq' } }))).toBe("A volunteer is heading out for Rizq's food.")
    expect(feedLine(ev('task.accepted', { task: {} }))).toBe('A volunteer accepted a pickup.')
    expect(feedLine(ev('task.delivered', {}))).toBe('A volunteer delivered food.')
    expect(feedLine(ev('listing.expired', { listing: { title: 'Daal chawal' } }))).toBe('Daal chawal closed.')
    expect(feedLine(ev('livenight.step', { label: 'Karachi Grill posts biryani', index: 1, total: 9 }))).toBe('Live Night: Karachi Grill posts biryani')
  })

  it('stays quiet for events with nothing to say', () => {
    expect(feedLine(ev('impact.changed', {}))).toBeNull()
    expect(feedLine(ev('livenight.step', { clearing: true, label: 'Setting the stage…', index: 0, total: 9 }))).toBeNull()
    expect(feedLine(ev('message.new', { reservationId: 3 }))).toBeNull()
  })
})
