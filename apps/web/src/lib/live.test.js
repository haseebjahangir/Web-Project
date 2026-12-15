import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { subscribeLive, onReconnect, liveStatus, _resetLiveForTests } from './live.js'
import { serverNow, setServerNow } from './time.js'

// Minimal stand-in for the browser's EventSource.
class FakeEventSource {
  static instances = []
  constructor(url) {
    this.url = url
    this.listeners = {}
    this.closed = false
    FakeEventSource.instances.push(this)
  }
  addEventListener(type, fn) {
    ;(this.listeners[type] ||= []).push(fn)
  }
  close() {
    this.closed = true
  }
  emit(type, event) {
    ;(this.listeners[type] || []).forEach((fn) => fn({ data: JSON.stringify(event) }))
  }
  open() {
    this.onopen?.()
  }
  fail() {
    this.onerror?.()
  }
  // What a browser does when a reconnect attempt gets a 5xx: it stops retrying for good.
  giveUp() {
    this.readyState = 2
    this.onerror?.()
  }
}

beforeEach(() => {
  FakeEventSource.instances = []
  globalThis.EventSource = FakeEventSource
  _resetLiveForTests()
})
afterEach(() => {
  delete globalThis.EventSource
})

describe('live connection', () => {
  it('delivers only the requested types', () => {
    const got = []
    subscribeLive((e) => got.push(e.type), ['listing.posted'])
    const es = FakeEventSource.instances[0]
    es.emit('listing.posted', { type: 'listing.posted', data: {} })
    es.emit('queue.joined', { type: 'queue.joined', data: {} })
    expect(got).toEqual(['listing.posted'])
  })

  it('shares one connection between subscribers and closes it when the last leaves', () => {
    const off1 = subscribeLive(() => {})
    const off2 = subscribeLive(() => {})
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe('/api/v1/live')
    off1()
    expect(FakeEventSource.instances[0].closed).toBe(false)
    off2()
    expect(FakeEventSource.instances[0].closed).toBe(true)
  })

  it('runs reconnect callbacks once after an error and a reopen', () => {
    let reconnects = 0
    subscribeLive(() => {})
    onReconnect(() => { reconnects += 1 })
    const es = FakeEventSource.instances[0]
    es.open()
    expect(reconnects).toBe(0)
    expect(liveStatus()).toBe('open')
    es.fail()
    expect(liveStatus()).toBe('down')
    es.open()
    es.open()
    expect(reconnects).toBe(1)
  })
})

describe('server clock from live events', () => {
  afterEach(() => setServerNow(new Date().toISOString()))

  it('follows the server clock before handlers run, so a demo clock jump cannot cut animations short', () => {
    setServerNow(new Date().toISOString())
    const ahead = Date.now() + 45 * 60_000
    let seen = null
    subscribeLive(() => { seen = serverNow() })
    FakeEventSource.instances[0].emit('allocation.decided', { id: 1, type: 'allocation.decided', at: new Date(ahead).toISOString(), data: {} })
    expect(Math.abs(seen - ahead)).toBeLessThan(1000)
  })
})

describe('live connection after the browser gives up', () => {
  it('opens a new stream itself and re-syncs when it opens', () => {
    vi.useFakeTimers()
    try {
      let resynced = 0
      subscribeLive(() => {})
      onReconnect(() => { resynced += 1 })
      const first = FakeEventSource.instances[0]
      first.open()
      first.giveUp()
      expect(first.closed).toBe(true)
      expect(liveStatus()).toBe('down')
      vi.advanceTimersByTime(5000)
      expect(FakeEventSource.instances.length).toBe(2)
      FakeEventSource.instances[1].open()
      expect(resynced).toBe(1)
      expect(liveStatus()).toBe('open')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops trying once the last subscriber leaves', () => {
    vi.useFakeTimers()
    try {
      const off = subscribeLive(() => {})
      FakeEventSource.instances[0].giveUp()
      off()
      vi.advanceTimersByTime(60000)
      expect(FakeEventSource.instances.length).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

