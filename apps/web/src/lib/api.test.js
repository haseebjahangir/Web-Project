import { describe, it, expect, afterEach } from 'vitest'
import { api, lastChangeTime } from './api.js'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

describe('lastChangeTime', () => {
  it('is already set while a change is in flight, because the live event can arrive before the response', async () => {
    let seenDuringRequest = null
    globalThis.fetch = async () => {
      seenDuringRequest = Date.now() - lastChangeTime()
      return new Response(JSON.stringify({ listing: { id: 1 } }), { status: 201, headers: { 'Content-Type': 'application/json' } })
    }
    await api.createListing({ title: 'Aloo paratha' })
    expect(seenDuringRequest).toBeLessThan(100)
  })

  it('is not set by reads', async () => {
    const before = lastChangeTime()
    globalThis.fetch = async () => new Response('{"items":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    await api.listings()
    expect(lastChangeTime()).toBe(before)
  })

  it('is not set by demo controls, so the presenter still sees the first Live Night popup', async () => {
    const before = lastChangeTime()
    globalThis.fetch = async () => new Response('{"running":true}', { status: 202, headers: { 'Content-Type': 'application/json' } })
    await api.startLiveNight(5)
    expect(lastChangeTime()).toBe(before)
  })
})
