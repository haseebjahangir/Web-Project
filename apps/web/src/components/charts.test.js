import { describe, it, expect } from 'vitest'
import { niceTicks } from './charts.jsx'

describe('niceTicks', () => {
  it('rounds the axis up to even, round steps from 0', () => {
    expect(niceTicks(296)).toEqual([0, 100, 200, 300])
    expect(niceTicks(8)).toEqual([0, 2, 4, 6, 8])
  })
  it('handles an empty chart and fractional maxima', () => {
    expect(niceTicks(0)).toEqual([0, 1])
    expect(niceTicks(0.9)).toEqual([0, 0.25, 0.5, 0.75, 1])
  })
})
