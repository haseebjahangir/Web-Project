import { describe, it, expect } from 'vitest'
import { heatCircles, peakHours } from './heat.js'

describe('heatCircles', () => {
  it('sizes circles by area, so the biggest sector gets the largest radius', () => {
    const c = heatCircles([{ area: 'G-9', lat: 1, lng: 2, kg: 100 }, { area: 'F-7', lat: 3, lng: 4, kg: 25 }])
    expect(c[0]).toEqual({ area: 'G-9', lat: 1, lng: 2, kg: 100, radius: 1200, label: 'G-9: 100 kg rescued' })
    expect(c[1].radius).toBe(750) // 300 + 900 × √(25/100)
  })

  it('labels wasted food as wasted', () => {
    expect(heatCircles([{ area: 'I-8', lat: 1, lng: 1, kg: 4 }], 'wasted')[0].label).toBe('I-8: 4 kg wasted')
  })

  it('leaves out empty sectors and handles no data', () => {
    expect(heatCircles([{ area: 'I-8', lat: 1, lng: 1, kg: 0 }])).toEqual([])
    expect(heatCircles([])).toEqual([])
  })
})

describe('peakHours', () => {
  it('names the busiest hours, latest first on a tie', () => {
    const h = Array(24).fill(0)
    h[21] = 10
    h[20] = 10
    h[13] = 4
    expect(peakHours(h, 2)).toEqual([21, 20])
    expect(peakHours(Array(24).fill(0))).toEqual([])
  })
})
