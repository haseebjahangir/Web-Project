import { useCallback, useEffect, useRef, useState } from 'react'
import { onDataChange } from './api.js'
import { subscribeLive, onReconnect } from './live.js'
import { serverNow } from './time.js'

/**
 * Load data and reload it whenever any mutation happens anywhere in the app,
 * plus on an optional interval (keeps "portions left" fresh on busy listings),
 * plus when a live event of one of `liveTypes` arrives (and after the live stream reconnects).
 */
export function useApi(loader, deps = [], { interval, liveTypes } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const load = useCallback(async (silent = false) => {
    if (!silent) setState((s) => ({ ...s, loading: true }))
    try {
      const data = await loaderRef.current()
      setState({ data, error: null, loading: false })
    } catch (error) {
      setState((s) => ({ data: silent ? s.data : null, error, loading: false }))
    }
  }, [])

  useEffect(() => {
    load()
    const off = onDataChange(() => load(true))
    const t = interval ? setInterval(() => load(true), interval) : null
    const offLive = liveTypes ? subscribeLive(() => load(true), liveTypes) : null
    const offReconnect = liveTypes ? onReconnect(() => load(true)) : null
    return () => {
      off()
      if (t) clearInterval(t)
      offLive?.()
      offReconnect?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { ...state, reload: () => load(true) }
}

/** Server-aligned "now" that re-renders every `ms` milliseconds (for countdowns). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(serverNow())
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

/** Wraps an async action with a busy flag. */
export function useAction(fn) {
  const [busy, setBusy] = useState(false)
  const run = async (...args) => {
    setBusy(true)
    try {
      return await fn(...args)
    } finally {
      setBusy(false)
    }
  }
  return [run, busy]
}
