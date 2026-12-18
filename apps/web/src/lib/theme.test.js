import { describe, it, expect } from 'vitest'
import { resolveTheme, nextPreference, applyTheme, readPreference, savePreference } from './theme.js'

const fakeRoot = () => {
  const classes = new Set()
  return { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) }, style: {} }
}
const fakeStorage = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

describe('theme', () => {
  it('follows the system when the preference is "system"', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })
  it('an explicit choice wins over the system', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
  it('the toggle goes light → dark → system → light', () => {
    expect(nextPreference('light')).toBe('dark')
    expect(nextPreference('dark')).toBe('system')
    expect(nextPreference('system')).toBe('light')
  })
  it('applyTheme sets the dark class and the browser colour scheme', () => {
    const root = fakeRoot()
    applyTheme('dark', { root, systemDark: false })
    expect(root.classList.contains('dark')).toBe(true)
    expect(root.style.colorScheme).toBe('dark')
    applyTheme('system', { root, systemDark: false })
    expect(root.classList.contains('dark')).toBe(false)
    expect(root.style.colorScheme).toBe('light')
  })
  it('remembers the choice, and defaults to light (the site is light first)', () => {
    const storage = fakeStorage()
    expect(readPreference(storage)).toBe('light')
    savePreference('dark', storage)
    expect(readPreference(storage)).toBe('dark')
    storage.setItem('foodloop-theme', 'purple')
    expect(readPreference(storage)).toBe('light')
  })
})
