import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { subscribeLive, onReconnect, liveStatus, _resetLiveForTests } from './live.js'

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
