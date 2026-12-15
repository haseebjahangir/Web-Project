import { describe, it, expect } from 'vitest'
import { formatKm } from './format.js'

describe('formatKm', () => {
  it('rounds to 100 m under 1 km and to one decimal above', () => {
    expect(formatKm(0.36)).toBe('0.4 km away')
    expect(formatKm(1.24)).toBe('1.2 km away')
    expect(formatKm(12)).toBe('12.0 km away')
  })
  it('never says 0 km', () => {
    expect(formatKm(0.02)).toBe('0.1 km away')
  })
})
