import { describe, it, expect } from 'vitest'
import { codeFromQr } from './qr.js'

describe('codeFromQr', () => {
  it('accepts exactly six digits, ignoring surrounding spaces', () => {
    expect(codeFromQr('482913')).toBe('482913')
    expect(codeFromQr(' 482913\n')).toBe('482913')
  })
  it('rejects anything else', () => {
    for (const text of ['48291', '4829134', 'https://example.com/482913', 'abc123', '', null, undefined]) {
      expect(codeFromQr(text)).toBeNull()
    }
  })
})
