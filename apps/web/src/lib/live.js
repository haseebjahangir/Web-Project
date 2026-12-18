// One shared connection to the API's live event stream (GET /api/v1/live).
// Every map, counter and toast subscribes here; the connection opens with the
// first subscriber and closes with the last.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { setServerNow } from './time.js'

export const LIVE_TYPES = [
  'listing.posted', 'listing.updated', 'listing.expired',
  'queue.joined', 'allocation.decided', 'reservation.made',
  'task.accepted', 'task.picked_up', 'task.delivered', 'task.ended',
  'handover.confirmed', 'impact.changed', 'livenight.step',
  'message.new', // private: only reaches the people on that pickup
]

const MOCK = import.meta.env?.VITE_USE_MOCK === 'true'

let source = null
let status = 'connecting'
let hadError = false
let retryTimer = null
const RETRY_MS = 3000
const handlers = new Set() // { fn, types }
const reconnectFns = new Set()
const statusFns = new Set()

function setStatus(next) {
  if (status === next) return
  status = next
  statusFns.forEach((fn) => fn())
}

function connect() {
  if (source || MOCK || typeof EventSource === 'undefined') {
    if (MOCK) setStatus('down')
    return
  }
  source = new EventSource('/api/v1/live')
  setStatus('connecting')
  source.onopen = () => {
    setStatus('open')
    if (hadError) {
      hadError = false
      reconnectFns.forEach((fn) => fn())
    }
  }
  // The browser retries on its own; we only remember that something was missed.
  // But if a retry gets an error page (a 5xx while the API restarts), the browser
  // gives up for good (readyState 2 = CLOSED), so we open a fresh stream ourselves.
  source.onerror = () => {
    hadError = true
    setStatus('down')
    if (source?.readyState === 2) {
      source.close()
      source = null
      clearTimeout(retryTimer)
      retryTimer = setTimeout(() => {
        retryTimer = null
        if (handlers.size) connect()
      }, RETRY_MS)
    }
  }
  for (const type of LIVE_TYPES) {
    source.addEventListener(type, (msg) => {
      let event
      try {
        event = JSON.parse(msg.data)
      } catch {
        return
      }
      // Each event is stamped by the server clock, which the demo can move forward:
      // follow it first, so timers that handlers set are measured on the same clock.
      setServerNow(event.at)
      handlers.forEach((h) => {
        if (!h.types || h.types.includes(type)) h.fn(event)
      })
    })
  }
}

function disconnect() {
  clearTimeout(retryTimer)
  retryTimer = null
  source?.close()
  source = null
  hadError = false
  setStatus('connecting')
}

/** The account changed (login, logout): reopen the stream so private events follow it. */
export function reconnectLive() {
  if (!source) return
  source.close()
  source = null
  connect()
}

/** Listen to live events; returns an unsubscribe function. */
export function subscribeLive(fn, types) {
  const h = { fn, types }
  handlers.add(h)
  connect()
  return () => {
    handlers.delete(h)
    if (!handlers.size) disconnect()
  }
}

/** Runs after the stream comes back from an outage, so views can re-sync anything they missed. */
export function onReconnect(fn) {
  reconnectFns.add(fn)
  return () => reconnectFns.delete(fn)
}

export function liveStatus() {
  return status
}

/** React: call handler for each live event of the given types. */
export function useLive(handler, types) {
  const ref = useRef(handler)
  ref.current = handler
  const key = types ? types.join(',') : ''
  useEffect(() => subscribeLive((e) => ref.current(e), types), [key]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** React: 'connecting' | 'open' | 'down'. */
export function useLiveStatus() {
  return useSyncExternalStore(
    (fn) => {
      statusFns.add(fn)
      return () => statusFns.delete(fn)
    },
    liveStatus,
  )
}

export function _resetLiveForTests() {
  clearTimeout(retryTimer)
  retryTimer = null
  source = null
  status = 'connecting'
  hadError = false
  handlers.clear()
  reconnectFns.clear()
  statusFns.clear()
}
