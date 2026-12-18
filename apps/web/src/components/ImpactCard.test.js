import { describe, it, expect } from 'vitest'
import { fitFontSize } from './ImpactCard.js'

// A stand-in canvas: each character is half the font size wide.
const fakeCtx = () => {
  const ctx = { font: '' }
  ctx.measureText = (t) => ({ width: t.length * (Number(/(\d+)px/.exec(ctx.font)[1]) / 2) })
  return ctx
}

describe('fitFontSize', () => {
  it('keeps the large size for a short name', () => {
    expect(fitFontSize(fakeCtx(), 'Karachi Grill rescued', 840, 2)).toBe(64)
  })
  it('shrinks a long name until it fits in two lines', () => {
    const size = fitFontSize(fakeCtx(), 'The Very Long Named Community Kitchen And Bakery Of Sector G-9 Markaz rescued', 840, 2)
    expect(size).toBeLessThan(64)
    expect(size).toBeGreaterThanOrEqual(32)
  })
})
