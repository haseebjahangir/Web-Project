import { describe, it, expect } from 'vitest'
import { createAuthSync } from './authSync.js'

const tick = () => new Promise((r) => setTimeout(r, 20))

describe('authSync', () => {
  it('tells the other tabs when this one logs in or out, but not itself', async () => {
    const a = createAuthSync()
    const b = createAuthSync()
    const seenA = []
    const seenB = []
    a.onChange((kind) => seenA.push(kind))
    b.onChange((kind) => seenB.push(kind))
    a.announce('login')
    await tick()
    b.announce('logout')
    await tick()
    expect(seenB).toEqual(['login'])
    expect(seenA).toEqual(['logout'])
    a.close()
    b.close()
  })

  it('does nothing, without failing, where tabs cannot talk', () => {
    const s = createAuthSync(null)
    expect(() => s.announce('login')).not.toThrow()
    expect(typeof s.onChange(() => {})).toBe('function')
  })
})
