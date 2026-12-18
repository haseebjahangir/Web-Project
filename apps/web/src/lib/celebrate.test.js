import { describe, it, expect, vi } from 'vitest'
import { celebrate } from './celebrate.js'

describe('celebrate', () => {
  it('fires confetti when motion is allowed', async () => {
    const fire = vi.fn()
    expect(await celebrate({ reducedMotion: false, load: async () => fire })).toBe(true)
    expect(fire).toHaveBeenCalled()
  })
  it('does nothing for people who asked for less motion', async () => {
    const load = vi.fn()
    expect(await celebrate({ reducedMotion: true, load })).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })
  it('never throws if the library fails to load (a celebration is optional)', async () => {
    expect(await celebrate({ reducedMotion: false, load: async () => { throw new Error('offline') } })).toBe(false)
  })
})
