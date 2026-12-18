import { describe, it, expect } from 'vitest'
import { storyPosition } from './story.js'

const steps = [
  { kind: 'posted', lat: 33.7, lng: 73.0 },
  { kind: 'reserved', lat: 33.6, lng: 73.2 },
  { kind: 'collected', lat: null, lng: null },
]

describe('storyPosition', () => {
  it('sits on a step at whole numbers', () => {
    expect(storyPosition(steps, 0)).toEqual({ lat: 33.7, lng: 73.0, index: 0 })
    expect(storyPosition(steps, 1)).toEqual({ lat: 33.6, lng: 73.2, index: 1 })
  })

  it('moves in a straight line between steps', () => {
    const p = storyPosition(steps, 0.5)
    expect(p.index).toBe(0)
    expect(p.lat).toBeCloseTo(33.65)
    expect(p.lng).toBeCloseTo(73.1)
  })

  it('stays at the last known point when a step has no place, and clamps the range', () => {
    expect(storyPosition(steps, 2)).toEqual({ lat: 33.6, lng: 73.2, index: 2 })
    expect(storyPosition(steps, 1.5)).toMatchObject({ lat: 33.6, lng: 73.2, index: 1 })
    expect(storyPosition(steps, 9)).toMatchObject({ index: 2 })
    expect(storyPosition(steps, -1)).toMatchObject({ index: 0 })
    expect(storyPosition([], 0)).toBeNull()
  })
})
