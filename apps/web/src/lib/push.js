// Phone and desktop notifications (Web Push). The browser asks once; after that,
// new food alerts arrive even when FoodLoop is closed.
import { api } from './api.js'

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** 'granted' | 'denied' | 'default' | 'unsupported' */
export const pushPermission = () => (pushSupported() ? Notification.permission : 'unsupported')

// The server's public key arrives as base64url; the browser wants bytes.
function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

// serviceWorker.ready never settles if the worker failed to register (some privacy
// modes): give up after a moment rather than hang whatever waits on it.
const within = (ms, promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))])

async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await within(1500, navigator.serviceWorker.ready)
  return reg ? reg.pushManager.getSubscription() : null
}

/** Asks permission (if needed), subscribes this browser and tells the server. Resolves the outcome. */
export async function enablePush() {
  if (!pushSupported()) return 'unsupported'
  const { publicKey } = await api.pushKey()
  if (!publicKey) return 'off' // the server has no push keys configured
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  await api.savePush(sub.toJSON())
  return 'granted'
}

/** After signing in: if this browser already allowed notifications, attach them to this account. */
export async function syncPushAfterLogin() {
  try {
    if (pushPermission() !== 'granted') return
    const sub = await currentSubscription()
    if (sub) await api.savePush(sub.toJSON())
  } catch { /* best effort */ }
}

/** Before signing out: this browser stops getting that account's alerts. */
export async function forgetPushOnLogout() {
  try {
    if (pushPermission() !== 'granted') return // never subscribed here: nothing to forget
    const sub = await currentSubscription()
    if (sub) await api.removePush(sub.endpoint)
  } catch { /* best effort */ }
}
