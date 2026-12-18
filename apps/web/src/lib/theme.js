// Light (the default), dark, or follow the device. The choice is kept in localStorage;
// index.html applies it before the first paint so the page never flashes the wrong theme.
import { useCallback, useEffect, useState } from 'react'

export const THEME_KEY = 'foodloop-theme'
const PREFERENCES = ['light', 'dark', 'system']
const browserStorage = () => { try { return window.localStorage } catch { return null } }
const darkQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null)

/** 'light' | 'dark', from the saved preference and whether the device prefers dark. */
export function resolveTheme(preference, systemDark) {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference === 'dark' ? 'dark' : 'light'
}

/** The toggle's order: light → dark → system → light. */
export function nextPreference(preference) {
  return PREFERENCES[(PREFERENCES.indexOf(preference) + 1) % PREFERENCES.length]
}

export function readPreference(storage = browserStorage()) {
  const saved = storage?.getItem(THEME_KEY)
  return PREFERENCES.includes(saved) ? saved : 'light'
}

export function savePreference(preference, storage = browserStorage()) {
  try { storage?.setItem(THEME_KEY, preference) } catch { /* private mode: the choice lasts this visit */ }
}

export function applyTheme(preference, { root = document.documentElement, systemDark = darkQuery()?.matches ?? false } = {}) {
  const theme = resolveTheme(preference, systemDark)
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  return theme
}

/** [preference, cycle, theme]: the header toggle. Follows the device live when set to 'system'. */
export function useTheme() {
  const [preference, setPreference] = useState(readPreference)
  const [theme, setTheme] = useState(() => resolveTheme(preference, darkQuery()?.matches ?? false))
  useEffect(() => {
    setTheme(applyTheme(preference))
    if (preference !== 'system') return
    const q = darkQuery()
    const onChange = () => setTheme(applyTheme('system'))
    q?.addEventListener('change', onChange)
    return () => q?.removeEventListener('change', onChange)
  }, [preference])
  const cycle = useCallback(() => setPreference((p) => {
    const next = nextPreference(p)
    savePreference(next)
    return next
  }), [])
  return [preference, cycle, theme]
}
