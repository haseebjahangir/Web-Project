// One place where the front end talks to the back end.
// Requests go to the real Express API at /api/v1 (proxied by Vite in development).
// VITE_USE_MOCK=true swaps in an in-browser mock that answers the same routes,
// so the UI can be shown without a database.

import { setServerNow } from './time.js'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'
// Demo controls (account switcher, clock skip) appear in development and mock mode only.
export const SHOW_DEMO = USE_MOCK || import.meta.env.DEV
const BASE = '/api/v1'
const TOKEN_KEY = 'foodloop-token'

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

// The real API keeps the session in one httpOnly cookie shared by every tab (auth/authSync.js
// keeps the tabs in step); this token is only for mock mode.
let token = null
try { token = sessionStorage.getItem(TOKEN_KEY) } catch { /* ignore */ }

export function setToken(t) {
  token = t
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, t)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch { /* ignore */ }
}

// Components subscribe to this to refresh after any change (simple cache-busting).
const listeners = new Set()
export function onDataChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
let lastChangeAt = -Infinity
/** When this tab last changed something on the server (ms), so live popups can skip our own actions. */
export const lastChangeTime = () => lastChangeAt
function emitChange(stamp = true) {
  if (stamp) lastChangeAt = Date.now()
  listeners.forEach((fn) => fn())
}
const isChange = (method, path) => method !== 'GET' && !path.startsWith('/auth/')
// Demo controls start what everyone should see (Live Night's first popup included): not "our own" change.
const isOwnChange = (method, path) => isChange(method, path) && !path.startsWith('/demo/')

async function realRequest(method, path, body) {
  let res
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: 'include', // session cookie
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach FoodLoop. Check your connection and try again.')
  }
  const serverTime = res.headers.get('X-Server-Time')
  if (serverTime) setServerNow(serverTime)

  const data = res.status === 204 ? {} : await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = data.error || {}
    throw new ApiError(res.status, e.code || 'ERROR', e.message || 'Something went wrong on the server. Try again.', e.details)
  }
  return data
}

// multipart/form-data: the browser sets the boundary, so no Content-Type here.
async function uploadImage(path, file) {
  lastChangeAt = Date.now()
  const form = new FormData()
  form.append('image', file)
  let res
  try {
    res = await fetch(BASE + path, { method: 'POST', credentials: 'include', body: form })
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach FoodLoop. Check your connection and try again.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error?.code || 'ERROR', data.error?.message || 'The photo could not be uploaded.')
  emitChange()
  return data
}

let mockModule = null
async function mockCall(method, path, body) {
  mockModule = mockModule || (await import('../mocks/server.js'))
  try {
    const { data, serverNow } = await mockModule.mockRequest(method, path, { body, token })
    setServerNow(serverNow)
    return data
  } catch (e) {
    throw new ApiError(e.status || 500, e.code || 'ERROR', e.message, e.details)
  }
}

export async function request(method, path, body) {
  // Stamp the change when it starts too: the server publishes its live event before it replies.
  if (isOwnChange(method, path)) lastChangeAt = Date.now()
  const data = USE_MOCK ? await mockCall(method, path, body) : await realRequest(method, path, body)
  // Auth calls change the token, not data; emitting here would race the token update.
  if (isChange(method, path)) emitChange(isOwnChange(method, path))
  return data
}

const qs = (o = {}) => {
  const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const api = {
  // auth
  login: (email, password) => request('POST', '/auth/login', { email, password }),
  register: (data) => request('POST', '/auth/register', data),
  logout: () => request('POST', '/auth/logout'),
  me: () => request('GET', '/me'),

  // listings
  listings: (filters) => request('GET', `/listings${qs(filters)}`),
  listing: (id) => request('GET', `/listings/${id}`),
  createListing: (data) => request('POST', '/listings', data),
  updateListing: (id, data) => request('PATCH', `/listings/${id}`, data),
  publishListing: (id) => request('POST', `/listings/${id}/publish`),
  repostListing: (id) => request('POST', `/listings/${id}/repost`),
  removeListing: (id) => request('DELETE', `/listings/${id}`),
  uploadListingImage: (id, file) => uploadImage(`/listings/${id}/image`, file),

  // provider
  myListings: () => request('GET', '/provider/listings'),
  listingReservations: (id) => request('GET', `/provider/listings/${id}/reservations`),
  templates: () => request('GET', '/provider/templates'),
  createTemplate: (data) => request('POST', '/provider/templates', data),
  updateTemplate: (id, data) => request('PATCH', `/provider/templates/${id}`, data),
  deleteTemplate: (id) => request('DELETE', `/provider/templates/${id}`),
  runTemplate: (id) => request('POST', `/provider/templates/${id}/run`),
  impact: () => request('GET', '/provider/impact'),
  verifyCode: (reservationId, code) => request('POST', `/reservations/${reservationId}/verify-code`, { code }),

  // reservations
  reserve: (listingId, quantity) => request('POST', `/listings/${listingId}/reservations`, { quantity }),
  myReservations: () => request('GET', '/me/reservations'),
  confirmReservation: (id, needsVolunteer) => request('POST', `/reservations/${id}/confirm`, { needsVolunteer }),
  cancelReservation: (id) => request('POST', `/reservations/${id}/cancel`),
  markReceived: (id) => request('POST', `/reservations/${id}/received`),
  messages: (id) => request('GET', `/reservations/${id}/messages`),
  sendMessage: (id, body) => request('POST', `/reservations/${id}/messages`, { body }),
  joinWaitlist: (id) => request('POST', `/listings/${id}/waitlist`),
  leaveWaitlist: (id) => request('DELETE', `/listings/${id}/waitlist`),
  ratePickup: (id, rating) => request('POST', `/reservations/${id}/rating`, rating),

  // volunteers
  openTasks: () => request('GET', '/tasks'),
  myTasks: () => request('GET', '/me/tasks'),
  acceptTask: (id) => request('POST', `/tasks/${id}/accept`),
  setTaskStatus: (id, status) => request('POST', `/tasks/${id}/status`, { status }),

  // reports
  reportListing: (id, data) => request('POST', `/listings/${id}/reports`, data),

  // admin
  verifications: (status) => request('GET', `/admin/verifications${qs({ status })}`),
  approve: (userId) => request('POST', `/admin/verifications/${userId}/approve`),
  reject: (userId, reason) => request('POST', `/admin/verifications/${userId}/reject`, { reason }),
  users: () => request('GET', '/admin/users'),
  updateUser: (id, data) => request('PATCH', `/admin/users/${id}`, data),
  reports: () => request('GET', '/admin/reports'),
  resolveReport: (id, action, note) => request('POST', `/admin/reports/${id}/resolve`, { action, note }),
  stats: () => request('GET', '/admin/stats'),
  auditLog: () => request('GET', '/admin/audit'),

  // notifications
  notifications: () => request('GET', '/me/notifications'),
  readNotifications: () => request('POST', '/me/notifications/read'),

  // demo controls
  skipTime: (minutes) => request('POST', '/demo/skip', { minutes }),
  resetDemo: () => request('POST', '/demo/reset'),
  liveNight: () => request('GET', '/demo/live-night'),
  startLiveNight: () => request('POST', '/demo/live-night/start', {}),
  stopLiveNight: () => request('POST', '/demo/live-night/stop'),

  // live map and impact
  map: () => request('GET', '/map'),
  platformImpact: () => request('GET', '/impact'),
  myImpact: () => request('GET', '/me/impact'),
  report: () => request('GET', '/me/report'),
  story: (id) => request('GET', `/stories/${id}`),
  status: () => request('GET', '/status'),
  adminErrors: () => request('GET', '/admin/errors'),
  heat: (days = 30) => request('GET', `/analytics/heat?days=${days}`),
  bulkListings: (listings) => request('POST', '/listings/bulk', { listings }),
  leaderboard: (period = 'month', area = '') => request('GET', `/leaderboard?period=${period}${area ? `&area=${encodeURIComponent(area)}` : ''}`),
  myBadges: () => request('GET', '/me/badges'),
  setLeaderboardName: (showFirstName) => request('PATCH', '/me/leaderboard', { showFirstName }),
  // Follows, nearby alerts and phone notifications
  follows: () => request('GET', '/me/follows'),
  follow: (what) => request('POST', '/me/follows', what),
  unfollow: (what) => request('DELETE', `/me/follows?${new URLSearchParams(what)}`),
  setNearbyAlerts: (nearby) => request('PATCH', '/me/alerts', { nearby }),
  pushKey: () => request('GET', '/push/key'),
  savePush: (subscription) => request('POST', '/me/push', subscription),
  removePush: (endpoint) => request('DELETE', `/me/push?${new URLSearchParams({ endpoint })}`),
}
