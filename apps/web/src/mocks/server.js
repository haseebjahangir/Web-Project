// In-browser stand-in for the Express API, so the front end runs without a database.
// It answers the same REST paths (docs/ROADMAP.md §5) and applies the same business
// rules (docs/DECISIONS.md). State lives in localStorage; "Reset demo" rebuilds it.
//
// Switch to the real API by setting VITE_USE_MOCK=false in apps/web/.env.

import { buildSeed } from './seed.js'
import { RULES } from '../lib/constants.js'
import { allocate, capLiftsAt, makeCode, maxPerRequest, priorityEndsAt, scoreRequest } from './allocation.js'

const KEY = 'foodloop-mock-db-v1'
const CLOCK_KEY = 'foodloop-mock-clock-offset'
const MIN = 60000
const DAY = 24 * 60 * MIN

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

// ---------- clock (demo time travel lets you show the expiry case live) ----------
function clockOffset() {
  try { return Number(localStorage.getItem(CLOCK_KEY) || 0) } catch { return 0 }
}
function now() { return Date.now() + clockOffset() }
const iso = (ms) => new Date(ms).toISOString()
const ms = (s) => new Date(s).getTime()

// ---------- storage ----------
let db = null
function load() {
  if (db) return db
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) db = JSON.parse(raw)
  } catch { /* private mode: keep in memory */ }
  if (!db) reset()
  return db
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* ignore */ }
}
function reset() {
  try { localStorage.removeItem(CLOCK_KEY) } catch { /* ignore */ }
  db = buildSeed(Date.now())
  save()
}
const nextId = (p) => `${p}_${db.seq++}`

// ---------- helpers ----------
const userById = (id) => db.users.find((u) => u.id === id)
const listingById = (id) => db.listings.find((l) => l.id === id)

function publicUser(u) {
  if (!u) return null
  const { password, ...rest } = u
  return { ...rest, displayName: displayName(u), isVerified: isVerified(u), isBlocked: isBlocked(u) }
}
function displayName(u) {
  return u.profile?.businessName || u.profile?.orgName || u.name
}
function isVerified(u) {
  if (u.role === 'PROVIDER' || u.role === 'ORGANIZATION') return u.profile?.verificationStatus === 'APPROVED'
  return true
}
function recentStrikes(u) {
  return (u.strikes || []).filter((s) => ms(s) > now() - 30 * DAY)
}
function isBlocked(u) {
  return !!u.blockedUntil && ms(u.blockedUntil) > now()
}

function notify(userId, message, link = null) {
  db.notifications.unshift({ id: nextId('n'), userId, message, link, read: false, createdAt: iso(now()) })
}
function audit(actorId, action, entity, entityId, detail = {}) {
  db.audit.unshift({ id: nextId('a'), actorId, action, entity, entityId, detail, at: iso(now()) })
  if (db.audit.length > 500) db.audit.length = 500
}

function listingView(l) {
  const p = userById(l.providerId)
  const listedAtMs = ms(l.listedAt)
  const deadlineMs = ms(l.deadline)
  return {
    ...l,
    provider: { id: p.id, name: displayName(p), area: p.area },
    priorityEndsAt: l.mode === 'DONATION' ? iso(priorityEndsAt(listedAtMs, deadlineMs)) : null,
    capLiftsAt: iso(capLiftsAt(listedAtMs, deadlineMs)),
    queuedCount: db.reservations.filter((r) => r.listingId === l.id && r.status === 'QUEUED').length,
  }
}

function reservationView(r) {
  const l = listingById(r.listingId)
  const task = db.tasks.find((t) => t.reservationId === r.id) || null
  const requester = userById(r.requesterId)
  return {
    ...r,
    listing: l ? listingView(l) : null,
    requester: requester ? { id: requester.id, name: displayName(requester), role: requester.role, area: requester.area } : null,
    task: task ? { ...task, volunteer: task.volunteerId ? { id: task.volunteerId, name: userById(task.volunteerId)?.name } : null } : null,
  }
}

function taskView(t, viewer) {
  const r = db.reservations.find((x) => x.id === t.reservationId)
  const view = { ...t, reservation: reservationView(r) }
  // Only the accepted volunteer sees the code they need to show at pickup.
  if (!(viewer && t.volunteerId === viewer.id)) view.reservation = { ...view.reservation, code: null }
  return view
}

function returnToListing(r) {
  const l = listingById(r.listingId)
  if (!l) return
  l.quantityReserved -= r.quantity
  if (l.status === 'ACTIVE') l.quantityAvailable += r.quantity
  else l.quantityExpired += r.quantity
}

// ---------- scheduled jobs (the real API runs these with node-cron every minute) ----------
function tick() {
  const t = now()

  // 1. Release holds that were not confirmed in time.
  for (const r of db.reservations) {
    if (r.status === 'HELD' && ms(r.expiresAt) <= t) {
      r.status = 'EXPIRED'
      returnToListing(r)
      notify(r.requesterId, `Your hold on "${listingById(r.listingId)?.title}" ran out, so the food went back to the pool.`, '/me/reservations')
      audit(null, 'HOLD_EXPIRED', 'Reservation', r.id)
    }
  }

  // 2. Close donation priority windows and allocate by score.
  for (const l of db.listings) {
    if (l.status !== 'ACTIVE' || l.mode !== 'DONATION' || l.windowClosed) continue
    if (priorityEndsAt(ms(l.listedAt), ms(l.deadline)) > t) continue
    closeWindow(l)
  }

  // 3. Expire listings at their deadline: whatever is left is recorded as expired.
  for (const l of db.listings) {
    if (l.status === 'ACTIVE' && ms(l.deadline) <= t) {
      if (!l.windowClosed && l.mode === 'DONATION') closeWindow(l)
      l.quantityExpired += l.quantityAvailable
      l.quantityAvailable = 0
      l.status = 'EXPIRED'
      audit(null, 'LISTING_EXPIRED', 'FoodListing', l.id)
    }
    if (l.status === 'DRAFT' && ms(l.deadline) <= t) {
      l.status = 'REMOVED' // unpublished drafts quietly lapse
    }
  }

  // 4. No-shows: confirmed but not collected 30 minutes after the deadline.
  for (const r of db.reservations) {
    if (r.status !== 'CONFIRMED') continue
    const l = listingById(r.listingId)
    if (ms(l.deadline) + RULES.NO_SHOW_GRACE_MINUTES * MIN > t) continue
    r.status = 'NO_SHOW'
    l.quantityReserved -= r.quantity
    l.quantityExpired += r.quantity
    const task = db.tasks.find((x) => x.reservationId === r.id)
    if (task && task.status !== 'DELIVERED') task.status = 'CANCELLED'
    const u = userById(r.requesterId)
    u.strikes = [...recentStrikes(u), iso(t)]
    if (u.strikes.length >= RULES.STRIKES_TO_BLOCK) {
      u.blockedUntil = iso(t + RULES.BLOCK_DAYS * DAY)
      notify(u.id, `You missed ${RULES.STRIKES_TO_BLOCK} pickups in 30 days, so you can't reserve food for ${RULES.BLOCK_DAYS} days.`)
    } else {
      notify(u.id, `You didn't collect "${l.title}". That's strike ${u.strikes.length} of ${RULES.STRIKES_TO_BLOCK}.`, '/me/reservations')
    }
    audit(null, 'NO_SHOW', 'Reservation', r.id)
  }

  // 5. Recurring templates post themselves as drafts (the "nobody updates at 3 a.m." fix).
  const pk = new Date(t + 5 * 60 * MIN) // Asia/Karachi is UTC+5 with no DST
  const today = pk.toISOString().slice(0, 10)
  const minutesNow = pk.getUTCHours() * 60 + pk.getUTCMinutes()
  for (const tpl of db.templates) {
    if (!tpl.active || tpl.lastPostedOn === today || !tpl.days.includes(pk.getUTCDay())) continue
    const [hh, mm] = tpl.postAt.split(':').map(Number)
    if (minutesNow < hh * 60 + mm) continue
    tpl.lastPostedOn = today
    createDraftFromTemplate(tpl, t)
  }

  save()
}

function closeWindow(l) {
  l.windowClosed = true
  const queued = db.reservations.filter((r) => r.listingId === l.id && r.status === 'QUEUED')
  if (queued.length === 0) return
  const t = now()
  for (const r of queued) {
    const org = userById(r.requesterId)
    const receivedLast7d = db.reservations
      .filter((x) => x.requesterId === org.id && x.status === 'COLLECTED' && ms(x.collectedAt) > t - 7 * DAY)
      .reduce((s, x) => s + x.quantity, 0)
    r.score = scoreRequest({
      requestedQty: r.quantity,
      sameArea: org.area === l.area,
      receivedLast7d,
      capacity: org.profile?.capacity,
      strikes: recentStrikes(org).length,
    })
    r.createdAtMs = ms(r.createdAt)
  }
  const results = allocate(l.quantityAvailable, queued)
  for (const { id, granted } of results) {
    const r = queued.find((x) => x.id === id)
    delete r.createdAtMs
    if (granted > 0) {
      const partial = granted < r.quantity
      r.quantity = granted
      r.status = 'HELD'
      r.expiresAt = iso(Math.min(t + RULES.HOLD_MINUTES * MIN, ms(l.deadline)))
      l.quantityAvailable -= granted
      l.quantityReserved += granted
      notify(r.requesterId, `You were allocated ${granted} ${l.unit} of "${l.title}"${partial ? ' (part of what you asked for)' : ''}. Confirm pickup within ${RULES.HOLD_MINUTES} minutes.`, '/me/reservations')
    } else {
      r.status = 'REJECTED'
      r.rejectReason = 'Other organizations ranked higher for this listing. It is now open to everyone, so you can still request what is left.'
      notify(r.requesterId, `"${l.title}" was allocated to other organizations this time.`, '/me/reservations')
    }
    audit(null, 'WINDOW_ALLOCATED', 'Reservation', r.id, { score: r.score, granted })
  }
}

function createDraftFromTemplate(tpl, t) {
  const p = userById(tpl.providerId)
  const l = {
    id: nextId('l'), providerId: tpl.providerId, title: tpl.title, description: '', category: tpl.category,
    mode: tpl.mode, price: tpl.price, originalPrice: tpl.originalPrice, unit: tpl.unit,
    quantityTotal: tpl.quantity, quantityAvailable: tpl.quantity, quantityReserved: 0, quantityCollected: 0, quantityExpired: 0,
    dietary: tpl.dietary, allergens: tpl.allergens, handlingNotes: tpl.handlingNotes,
    area: p.area, address: p.profile?.address, timezone: 'Asia/Karachi',
    listedAt: iso(t), deadline: iso(t + tpl.pickupMinutes * MIN), status: 'DRAFT', windowClosed: false,
    templateId: tpl.id, photo: null,
  }
  db.listings.push(l)
  notify(tpl.providerId, `Your "${tpl.title}" listing is ready as a draft. Check the quantity and publish it.`, '/provider')
  return l
}

// ---------- guards ----------
function requireUser(ctx, ...roles) {
  if (!ctx.user) throw new ApiError(401, 'UNAUTHENTICATED', 'Log in to continue.')
  if (ctx.user.status === 'SUSPENDED') throw new ApiError(403, 'SUSPENDED', 'This account is suspended. Contact the FoodLoop admin.')
  if (roles.length && !roles.includes(ctx.user.role)) throw new ApiError(403, 'FORBIDDEN', 'Your account type cannot do this.')
  return ctx.user
}
function requireVerified(u) {
  if (!isVerified(u)) throw new ApiError(403, 'NOT_VERIFIED', 'An admin needs to verify your account first.')
}
function ownListing(ctx, id) {
  const l = listingById(id)
  if (!l || l.status === 'REMOVED') throw new ApiError(404, 'NOT_FOUND', 'That listing does not exist.')
  if (l.providerId !== ctx.user.id) throw new ApiError(403, 'FORBIDDEN', 'This listing belongs to another provider.')
  return l
}

function validateListingInput(b, { partial = false } = {}) {
  const errors = {}
  const need = (k, cond, msg) => { if ((!partial || b[k] !== undefined) && !cond) errors[k] = msg }
  need('title', b.title && b.title.trim().length >= 3, 'Give the food a name of at least 3 characters.')
  need('category', !!b.category, 'Choose a category.')
  need('quantityTotal', Number.isInteger(b.quantityTotal) && b.quantityTotal >= 1 && b.quantityTotal <= 1000, 'Enter a whole number between 1 and 1000.')
  need('deadline', b.deadline && ms(b.deadline) > now() + 15 * MIN, 'The collection deadline must be at least 15 minutes from now.')
  if (b.deadline && ms(b.deadline) > now() + 2 * DAY) errors.deadline = 'Surplus food should be collected within 48 hours.'
  if (b.mode === 'RESCUE_DEAL') {
    if (!(b.price > 0)) errors.price = 'Enter the rescue price in rupees.'
    if (!(b.originalPrice > 0)) errors.originalPrice = 'Enter the normal price so buyers can see the saving.'
    else if (b.price > b.originalPrice * (1 - RULES.MIN_DISCOUNT)) errors.price = 'Rescue deals must be at least 50% off the normal price.'
  }
  if (Object.keys(errors).length) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', errors)
}

/** What the current viewer may do with this listing right now. */
function viewerLimits(user, l) {
  const t = now()
  const base = { canReserve: false, reason: null, max: 0, phase: 'OPEN', existing: null }
  const listedAtMs = ms(l.listedAt)
  const deadlineMs = ms(l.deadline)
  const inWindow = l.mode === 'DONATION' && !l.windowClosed && t < priorityEndsAt(listedAtMs, deadlineMs)
  base.phase = inWindow ? 'PRIORITY' : 'OPEN'

  if (l.status !== 'ACTIVE' || deadlineMs <= t) return { ...base, reason: 'This listing has closed.' }
  if (!user) return { ...base, reason: 'LOGIN' }
  if (!['RECIPIENT', 'ORGANIZATION'].includes(user.role)) return { ...base, reason: 'Only individuals and welfare organizations can reserve food.' }
  if (!isVerified(user)) return { ...base, reason: 'Your organization is waiting for admin verification.' }
  if (isBlocked(user)) return { ...base, reason: `You missed too many pickups. You can reserve again after ${new Date(user.blockedUntil).toLocaleDateString('en-PK')}.` }

  const existing = db.reservations.find(
    (r) => r.listingId === l.id && r.requesterId === user.id && ['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status),
  )
  if (existing) return { ...base, existing: reservationView(existing), reason: 'You already have a reservation for this listing.' }

  if (inWindow) {
    if (user.role !== 'ORGANIZATION') {
      return { ...base, reason: 'Verified welfare organizations get this donation first. It opens to individuals when the priority window ends.' }
    }
    // In the window orgs queue for the whole listing, capped by their share.
    const max = Math.max(1, Math.ceil(l.quantityAvailable * RULES.ORG_REQUEST_SHARE))
    return { ...base, canReserve: l.quantityAvailable > 0, max: Math.min(max, l.quantityAvailable) }
  }

  let max = maxPerRequest({ available: l.quantityAvailable, role: user.role, listedAtMs, deadlineMs, nowMs: t })
  if (l.mode === 'DONATION' && user.role === 'RECIPIENT') {
    const usedToday = donationPortionsToday(user.id)
    const left = RULES.INDIVIDUAL_DONATION_DAILY_CAP - usedToday
    if (left <= 0) return { ...base, reason: `You've reached today's limit of ${RULES.INDIVIDUAL_DONATION_DAILY_CAP} free portions. Rescue deals have no daily limit.` }
    max = Math.min(max, left)
  }
  if (max <= 0) return { ...base, reason: 'Nothing is left on this listing.' }
  return { ...base, canReserve: true, max }
}

function donationPortionsToday(userId) {
  const pk = new Date(now() + 5 * 60 * MIN)
  const startOfDay = Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth(), pk.getUTCDate()) - 5 * 60 * MIN
  return db.reservations
    .filter((r) => r.requesterId === userId && ['HELD', 'CONFIRMED', 'COLLECTED', 'QUEUED'].includes(r.status) && ms(r.createdAt) >= startOfDay)
    .filter((r) => listingById(r.listingId)?.mode === 'DONATION')
    .reduce((s, r) => s + r.quantity, 0)
}

// ---------- routes ----------
const routes = []
const route = (method, path, fn) => {
  const keys = []
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)' }) + '$')
  routes.push({ method, re, keys, fn })
}

// Auth
route('POST', '/auth/login', (ctx) => {
  const { email, password } = ctx.body || {}
  const u = db.users.find((x) => x.email.toLowerCase() === String(email || '').trim().toLowerCase())
  if (!u || u.password !== password) throw new ApiError(401, 'BAD_CREDENTIALS', 'That email and password do not match.')
  if (u.status === 'SUSPENDED') throw new ApiError(403, 'SUSPENDED', 'This account is suspended. Contact the FoodLoop admin.')
  audit(u.id, 'LOGIN', 'User', u.id)
  return { accessToken: `mock:${u.id}`, user: publicUser(u) }
})

route('POST', '/auth/register', (ctx) => {
  const b = ctx.body || {}
  const errors = {}
  if (!b.name || b.name.trim().length < 2) errors.name = 'Enter your name.'
  if (!/^\S+@\S+\.\S+$/.test(b.email || '')) errors.email = 'Enter a valid email address.'
  if (!b.password || b.password.length < 8) errors.password = 'Use at least 8 characters.'
  if (!['RECIPIENT', 'ORGANIZATION', 'PROVIDER', 'VOLUNTEER'].includes(b.role)) errors.role = 'Choose how you will use FoodLoop.'
  if (!b.area) errors.area = 'Choose your area.'
  if (b.role === 'PROVIDER' && !b.businessName) errors.businessName = 'Enter your business name.'
  if (b.role === 'PROVIDER' && !b.address) errors.address = 'Enter the pickup address.'
  if (b.role === 'ORGANIZATION' && !b.orgName) errors.orgName = 'Enter the organization name.'
  if (b.role === 'ORGANIZATION' && !b.regNo) errors.regNo = 'Enter the registration number.'
  if (db.users.some((u) => u.email.toLowerCase() === String(b.email).toLowerCase())) errors.email = 'An account with this email already exists.'
  if (Object.keys(errors).length) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', errors)

  const profile =
    b.role === 'PROVIDER' ? { businessName: b.businessName, address: b.address, verificationStatus: 'PENDING' }
      : b.role === 'ORGANIZATION' ? { orgName: b.orgName, regNo: b.regNo, capacity: Number(b.capacity) || 30, verificationStatus: 'PENDING' }
        : b.role === 'VOLUNTEER' ? { capacity: Number(b.capacity) || 20 } : {}
  const u = {
    id: nextId('u'), name: b.name.trim(), email: b.email.trim(), password: b.password, role: b.role,
    phone: b.phone || '', area: b.area, status: 'ACTIVE', strikes: [], blockedUntil: null,
    createdAt: iso(now()), profile,
  }
  db.users.push(u)
  if (!isVerified(u)) {
    db.users.filter((x) => x.role === 'ADMIN').forEach((a) => notify(a.id, `${displayName(u)} signed up and is waiting for verification.`, '/admin/verifications'))
  }
  audit(u.id, 'REGISTER', 'User', u.id, { role: u.role })
  return { accessToken: `mock:${u.id}`, user: publicUser(u) }
})

route('POST', '/auth/logout', () => ({ ok: true }))
route('GET', '/me', (ctx) => ({ user: publicUser(requireUser(ctx)) }))

// Listings (public browse)
route('GET', '/listings', (ctx) => {
  const q = ctx.query
  const t = now()
  let items = db.listings.filter((l) => l.status === 'ACTIVE' && ms(l.deadline) > t)
  if (q.area) items = items.filter((l) => l.area === q.area)
  if (q.category) items = items.filter((l) => l.category === q.category)
  if (q.mode) items = items.filter((l) => l.mode === q.mode)
  if (q.dietary) {
    const want = q.dietary.split(',')
    items = items.filter((l) => want.every((d) => l.dietary.includes(d)))
  }
  if (q.q) {
    const s = q.q.toLowerCase()
    items = items.filter((l) => (l.title + ' ' + l.description + ' ' + displayName(userById(l.providerId))).toLowerCase().includes(s))
  }
  if (q.available !== 'all') items = items.filter((l) => l.quantityAvailable > 0)
  items.sort((a, b) => (q.sort === 'newest' ? ms(b.listedAt) - ms(a.listedAt) : ms(a.deadline) - ms(b.deadline)))
  return { items: items.map(listingView) }
})

route('GET', '/listings/:id', (ctx) => {
  const l = listingById(ctx.params.id)
  if (!l || l.status === 'REMOVED' || (l.status === 'DRAFT' && l.providerId !== ctx.user?.id)) {
    throw new ApiError(404, 'NOT_FOUND', 'That listing does not exist or was removed.')
  }
  return { listing: listingView(l), viewer: viewerLimits(ctx.user, l) }
})

// Reservations
route('POST', '/listings/:id/reservations', (ctx) => {
  const u = requireUser(ctx, 'RECIPIENT', 'ORGANIZATION')
  const l = listingById(ctx.params.id)
  if (!l || l.status === 'REMOVED') throw new ApiError(404, 'NOT_FOUND', 'That listing does not exist.')
  if (l.status !== 'ACTIVE' || ms(l.deadline) <= now()) throw new ApiError(410, 'LISTING_CLOSED', 'This listing closed before your request arrived.')
  const qty = Number(ctx.body?.quantity)
  if (!Number.isInteger(qty) || qty < 1) throw new ApiError(422, 'VALIDATION', 'Choose how many to reserve.')

  const limits = viewerLimits(u, l)
  if (!limits.canReserve) throw new ApiError(409, limits.existing ? 'DUPLICATE' : 'NOT_ALLOWED', limits.reason)
  if (qty > limits.max) {
    throw new ApiError(409, 'OVER_LIMIT', qty > l.quantityAvailable
      ? `Only ${l.quantityAvailable} ${l.unit} are left.`
      : `You can take up to ${limits.max} ${l.unit} right now so others get a share.`, { max: limits.max })
  }

  const t = now()
  const r = {
    id: nextId('r'), listingId: l.id, requesterId: u.id, quantity: qty, score: null, needsVolunteer: false,
    code: null, codeAttempts: 0, providerConfirmed: false, recipientConfirmed: false, rejectReason: null,
    createdAt: iso(t), expiresAt: null, confirmedAt: null, collectedAt: null,
  }

  if (limits.phase === 'PRIORITY') {
    // Queue now, allocate by score when the window closes.
    r.status = 'QUEUED'
    db.reservations.push(r)
    audit(u.id, 'RESERVATION_QUEUED', 'Reservation', r.id, { quantity: qty })
    return { reservation: reservationView(r) }
  }

  // The real API does this as one atomic UPDATE ... WHERE quantity_available >= $q.
  if (l.quantityAvailable < qty) throw new ApiError(409, 'NOT_ENOUGH_LEFT', `Only ${l.quantityAvailable} ${l.unit} are left.`)
  l.quantityAvailable -= qty
  l.quantityReserved += qty
  r.status = 'HELD'
  r.expiresAt = iso(Math.min(t + RULES.HOLD_MINUTES * MIN, ms(l.deadline)))
  db.reservations.push(r)
  notify(l.providerId, `${displayName(u)} is holding ${qty} ${l.unit} of "${l.title}".`, `/provider/listings/${l.id}`)
  audit(u.id, 'RESERVATION_HELD', 'Reservation', r.id, { quantity: qty })
  return { reservation: reservationView(r) }
})

route('GET', '/me/reservations', (ctx) => {
  const u = requireUser(ctx, 'RECIPIENT', 'ORGANIZATION')
  const items = db.reservations
    .filter((r) => r.requesterId === u.id)
    .sort((a, b) => ms(b.createdAt) - ms(a.createdAt))
    .map(reservationView)
  return { items, donationPortionsToday: donationPortionsToday(u.id), strikes: recentStrikes(u).length }
})

function ownReservation(ctx, id) {
  const r = db.reservations.find((x) => x.id === id)
  if (!r) throw new ApiError(404, 'NOT_FOUND', 'That reservation does not exist.')
  if (r.requesterId !== ctx.user.id) throw new ApiError(403, 'FORBIDDEN', 'This reservation belongs to someone else.')
  return r
}

route('POST', '/reservations/:id/confirm', (ctx) => {
  requireUser(ctx, 'RECIPIENT', 'ORGANIZATION')
  const r = ownReservation(ctx, ctx.params.id)
  if (r.status !== 'HELD') throw new ApiError(409, 'NOT_HELD', r.status === 'EXPIRED' ? 'Your hold ran out before you confirmed.' : 'This reservation cannot be confirmed now.')
  const l = listingById(r.listingId)
  r.status = 'CONFIRMED'
  r.confirmedAt = iso(now())
  r.code = makeCode()
  r.needsVolunteer = !!ctx.body?.needsVolunteer && ctx.user.role === 'ORGANIZATION'
  if (r.needsVolunteer) {
    db.tasks.push({ id: nextId('t'), reservationId: r.id, volunteerId: null, status: 'OPEN', createdAt: iso(now()), acceptedAt: null, pickedUpAt: null, deliveredAt: null })
    db.users.filter((v) => v.role === 'VOLUNTEER' && v.area === l.area).forEach((v) => notify(v.id, `New pickup in ${l.area}: ${r.quantity} ${l.unit} of "${l.title}".`, '/volunteer'))
  }
  notify(l.providerId, `${displayName(ctx.user)} confirmed pickup of ${r.quantity} ${l.unit} of "${l.title}".`, `/provider/listings/${l.id}`)
  audit(ctx.user.id, 'RESERVATION_CONFIRMED', 'Reservation', r.id, { needsVolunteer: r.needsVolunteer })
  return { reservation: reservationView(r) }
})

route('POST', '/reservations/:id/cancel', (ctx) => {
  requireUser(ctx, 'RECIPIENT', 'ORGANIZATION')
  const r = ownReservation(ctx, ctx.params.id)
  if (!['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status)) throw new ApiError(409, 'NOT_CANCELLABLE', 'This reservation is already finished.')
  if (r.providerConfirmed) throw new ApiError(409, 'NOT_CANCELLABLE', 'The provider has already handed this over.')
  if (r.status !== 'QUEUED') returnToListing(r)
  r.status = 'CANCELLED'
  const task = db.tasks.find((x) => x.reservationId === r.id)
  if (task) {
    if (task.volunteerId) notify(task.volunteerId, 'A pickup you accepted was cancelled by the recipient.', '/volunteer')
    task.status = 'CANCELLED'
  }
  audit(ctx.user.id, 'RESERVATION_CANCELLED', 'Reservation', r.id)
  return { reservation: reservationView(r) }
})

route('POST', '/reservations/:id/verify-code', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  const r = db.reservations.find((x) => x.id === ctx.params.id)
  if (!r) throw new ApiError(404, 'NOT_FOUND', 'That reservation does not exist.')
  const l = listingById(r.listingId)
  if (l.providerId !== u.id) throw new ApiError(403, 'FORBIDDEN', 'This reservation is for another provider.')
  if (r.status !== 'CONFIRMED') throw new ApiError(409, 'NOT_CONFIRMED', 'This reservation is not waiting for handover.')
  if (r.providerConfirmed) return { reservation: reservationView(r) }
  if (r.codeAttempts >= RULES.MAX_CODE_ATTEMPTS) throw new ApiError(423, 'LOCKED', 'Too many wrong codes. The admin has been notified.')
  if (String(ctx.body?.code || '').trim() !== r.code) {
    r.codeAttempts++
    const left = RULES.MAX_CODE_ATTEMPTS - r.codeAttempts
    if (left === 0) db.users.filter((a) => a.role === 'ADMIN').forEach((a) => notify(a.id, `Handover locked after ${RULES.MAX_CODE_ATTEMPTS} wrong codes on "${l.title}".`, '/admin'))
    throw new ApiError(422, 'WRONG_CODE', left > 0 ? `That code is wrong. ${left} attempts left.` : 'That code is wrong. Handover is now locked.')
  }
  r.providerConfirmed = true
  const task = db.tasks.find((x) => x.reservationId === r.id)
  if (task && task.status === 'ACCEPTED') {
    task.status = 'PICKED_UP'
    task.pickedUpAt = iso(now())
  }
  notify(r.requesterId, `"${l.title}" was handed over. Tap "I received it" once it reaches you.`, '/me/reservations')
  audit(u.id, 'HANDOVER_PROVIDER_CONFIRMED', 'Reservation', r.id)
  maybeComplete(r)
  return { reservation: reservationView(r) }
})

route('POST', '/reservations/:id/received', (ctx) => {
  requireUser(ctx, 'RECIPIENT', 'ORGANIZATION')
  const r = ownReservation(ctx, ctx.params.id)
  if (r.status !== 'CONFIRMED') throw new ApiError(409, 'NOT_CONFIRMED', 'This reservation is not waiting for handover.')
  if (!r.providerConfirmed) throw new ApiError(409, 'NOT_HANDED_OVER', 'The provider has not checked your collection code yet.')
  r.recipientConfirmed = true
  audit(ctx.user.id, 'HANDOVER_RECIPIENT_CONFIRMED', 'Reservation', r.id)
  maybeComplete(r)
  return { reservation: reservationView(r) }
})

function maybeComplete(r) {
  if (!(r.providerConfirmed && r.recipientConfirmed)) return
  const l = listingById(r.listingId)
  r.status = 'COLLECTED'
  r.collectedAt = iso(now())
  l.quantityReserved -= r.quantity
  l.quantityCollected += r.quantity
  const task = db.tasks.find((x) => x.reservationId === r.id)
  if (task && task.status !== 'CANCELLED') {
    task.status = 'DELIVERED'
    task.deliveredAt = task.deliveredAt || iso(now())
  }
  notify(l.providerId, `${r.quantity} ${l.unit} of "${l.title}" reached ${displayName(userById(r.requesterId))}. Thank you!`)
  audit(null, 'HANDOVER_COMPLETED', 'Reservation', r.id)
}

// Provider
route('GET', '/provider/listings', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  const items = db.listings
    .filter((l) => l.providerId === u.id && l.status !== 'REMOVED')
    .sort((a, b) => ms(b.listedAt) - ms(a.listedAt))
    .map((l) => ({
      ...listingView(l),
      activeReservations: db.reservations.filter((r) => r.listingId === l.id && ['QUEUED', 'HELD', 'CONFIRMED'].includes(r.status)).length,
    }))
  return { items }
})

route('POST', '/listings', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  requireVerified(u)
  const b = ctx.body || {}
  validateListingInput(b)
  const t = now()
  const l = {
    id: nextId('l'), providerId: u.id, title: b.title.trim(), description: b.description || '', category: b.category,
    mode: b.mode === 'RESCUE_DEAL' ? 'RESCUE_DEAL' : 'DONATION',
    price: b.mode === 'RESCUE_DEAL' ? Number(b.price) : 0,
    originalPrice: b.mode === 'RESCUE_DEAL' ? Number(b.originalPrice) : null,
    unit: b.unit || 'portions', quantityTotal: b.quantityTotal, quantityAvailable: b.quantityTotal,
    quantityReserved: 0, quantityCollected: 0, quantityExpired: 0,
    dietary: b.dietary || [], allergens: b.allergens || [], handlingNotes: b.handlingNotes || '',
    area: b.area || u.area, address: b.address || u.profile?.address, timezone: 'Asia/Karachi',
    listedAt: iso(t), deadline: b.deadline, status: 'ACTIVE', windowClosed: b.mode === 'RESCUE_DEAL',
    templateId: null, photo: b.photo || null,
  }
  db.listings.push(l)
  if (l.mode === 'DONATION') {
    db.users.filter((o) => o.role === 'ORGANIZATION' && isVerified(o) && o.area === l.area)
      .forEach((o) => notify(o.id, `New donation in ${l.area}: ${l.quantityTotal} ${l.unit} of "${l.title}". Organizations get first pick.`, `/listings/${l.id}`))
  }
  audit(u.id, 'LISTING_CREATED', 'FoodListing', l.id)
  return { listing: listingView(l) }
})

route('PATCH', '/listings/:id', (ctx) => {
  requireUser(ctx, 'PROVIDER')
  const l = ownListing(ctx, ctx.params.id)
  if (!['ACTIVE', 'DRAFT'].includes(l.status)) throw new ApiError(409, 'CLOSED', 'Closed listings cannot be edited.')
  const b = ctx.body || {}
  validateListingInput({ ...l, ...b, mode: l.mode, deadline: b.deadline ?? l.deadline }, { partial: true })
  if (b.quantityTotal !== undefined) {
    const committed = l.quantityReserved + l.quantityCollected
    if (b.quantityTotal < committed) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', { quantityTotal: `${committed} are already reserved or collected, so the total can't go below that.` })
    l.quantityAvailable = b.quantityTotal - committed
    l.quantityTotal = b.quantityTotal
  }
  for (const k of ['title', 'description', 'category', 'unit', 'dietary', 'allergens', 'handlingNotes', 'deadline', 'price', 'originalPrice', 'photo']) {
    if (b[k] !== undefined) l[k] = b[k]
  }
  audit(ctx.user.id, 'LISTING_UPDATED', 'FoodListing', l.id)
  return { listing: listingView(l) }
})

route('POST', '/listings/:id/publish', (ctx) => {
  requireUser(ctx, 'PROVIDER')
  requireVerified(ctx.user)
  const l = ownListing(ctx, ctx.params.id)
  if (l.status !== 'DRAFT') throw new ApiError(409, 'NOT_DRAFT', 'This listing is already published.')
  if (ms(l.deadline) <= now() + 15 * MIN) throw new ApiError(422, 'VALIDATION', 'Move the deadline at least 15 minutes ahead before publishing.')
  l.status = 'ACTIVE'
  l.listedAt = iso(now())
  l.windowClosed = l.mode === 'RESCUE_DEAL'
  audit(ctx.user.id, 'LISTING_PUBLISHED', 'FoodListing', l.id)
  return { listing: listingView(l) }
})

route('POST', '/listings/:id/repost', (ctx) => {
  requireUser(ctx, 'PROVIDER')
  requireVerified(ctx.user)
  const src = ownListing(ctx, ctx.params.id)
  const t = now()
  const span = Math.max(60 * MIN, ms(src.deadline) - ms(src.listedAt))
  const l = {
    ...src, id: nextId('l'), status: 'DRAFT', listedAt: iso(t), deadline: iso(t + span),
    quantityAvailable: src.quantityTotal, quantityReserved: 0, quantityCollected: 0, quantityExpired: 0,
    windowClosed: false, templateId: null,
  }
  db.listings.push(l)
  return { listing: listingView(l) }
})

route('DELETE', '/listings/:id', (ctx) => {
  requireUser(ctx, 'PROVIDER')
  const l = ownListing(ctx, ctx.params.id)
  for (const r of db.reservations.filter((x) => x.listingId === l.id && ['QUEUED', 'HELD', 'CONFIRMED'].includes(x.status))) {
    if (r.status !== 'QUEUED') {
      l.quantityReserved -= r.quantity
    }
    r.status = 'CANCELLED'
    r.rejectReason = 'The provider removed this listing.'
    const task = db.tasks.find((x) => x.reservationId === r.id)
    if (task) task.status = 'CANCELLED'
    notify(r.requesterId, `"${l.title}" was removed by the provider, so your reservation was cancelled.`, '/me/reservations')
  }
  l.quantityAvailable = 0
  l.status = 'REMOVED'
  audit(ctx.user.id, 'LISTING_REMOVED', 'FoodListing', l.id)
  return { ok: true }
})

route('GET', '/provider/listings/:id/reservations', (ctx) => {
  requireUser(ctx, 'PROVIDER')
  const l = ownListing(ctx, ctx.params.id)
  const items = db.reservations
    .filter((r) => r.listingId === l.id)
    .sort((a, b) => ms(b.createdAt) - ms(a.createdAt))
    .map((r) => ({ ...reservationView(r), code: null })) // providers never see the code
  return { listing: listingView(l), items }
})

route('GET', '/provider/templates', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  return { items: db.templates.filter((t) => t.providerId === u.id) }
})
route('POST', '/provider/templates', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  requireVerified(u)
  const b = ctx.body || {}
  const errors = {}
  if (!b.title || b.title.trim().length < 3) errors.title = 'Give the food a name of at least 3 characters.'
  if (!(b.quantity >= 1)) errors.quantity = 'Enter the usual quantity.'
  if (!/^\d\d:\d\d$/.test(b.postAt || '')) errors.postAt = 'Choose a time.'
  if (!(b.pickupMinutes >= 30)) errors.pickupMinutes = 'Allow at least 30 minutes for pickup.'
  if (!b.days?.length) errors.days = 'Choose at least one day.'
  if (Object.keys(errors).length) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', errors)
  const tpl = {
    id: nextId('tpl'), providerId: u.id, title: b.title.trim(), category: b.category || 'Cooked meals', mode: b.mode || 'DONATION',
    unit: b.unit || 'portions', quantity: b.quantity, dietary: b.dietary || [], allergens: b.allergens || [],
    price: b.price || 0, originalPrice: b.originalPrice || null, handlingNotes: b.handlingNotes || '',
    postAt: b.postAt, pickupMinutes: b.pickupMinutes, days: b.days, active: true, lastPostedOn: null,
  }
  db.templates.push(tpl)
  return { template: tpl }
})
route('PATCH', '/provider/templates/:id', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  const tpl = db.templates.find((t) => t.id === ctx.params.id && t.providerId === u.id)
  if (!tpl) throw new ApiError(404, 'NOT_FOUND', 'That schedule does not exist.')
  Object.assign(tpl, ctx.body || {})
  return { template: tpl }
})
route('DELETE', '/provider/templates/:id', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  db.templates = db.templates.filter((t) => !(t.id === ctx.params.id && t.providerId === u.id))
  return { ok: true }
})
route('POST', '/provider/templates/:id/run', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  const tpl = db.templates.find((t) => t.id === ctx.params.id && t.providerId === u.id)
  if (!tpl) throw new ApiError(404, 'NOT_FOUND', 'That schedule does not exist.')
  const l = createDraftFromTemplate(tpl, now())
  return { listing: listingView(l) }
})

route('GET', '/provider/impact', (ctx) => {
  const u = requireUser(ctx, 'PROVIDER')
  const mine = db.listings.filter((l) => l.providerId === u.id && l.status !== 'DRAFT' && l.status !== 'REMOVED')
  const sum = (k) => mine.reduce((s, l) => s + l[k], 0)
  const recipients = new Set(db.reservations.filter((r) => r.status === 'COLLECTED' && mine.some((l) => l.id === r.listingId)).map((r) => r.requesterId))
  return {
    listed: sum('quantityTotal'), collected: sum('quantityCollected'), expired: sum('quantityExpired'),
    listings: mine.length, recipients: recipients.size,
  }
})

// Volunteers
route('GET', '/tasks', (ctx) => {
  const u = requireUser(ctx, 'VOLUNTEER')
  const items = db.tasks
    .filter((t) => t.status === 'OPEN')
    .map((t) => taskView(t, u))
    .filter((t) => t.reservation.listing && ms(t.reservation.listing.deadline) > now())
    .sort((a, b) => ms(a.reservation.listing.deadline) - ms(b.reservation.listing.deadline))
  return { items }
})
route('GET', '/me/tasks', (ctx) => {
  const u = requireUser(ctx, 'VOLUNTEER')
  const items = db.tasks
    .filter((t) => t.volunteerId === u.id)
    .sort((a, b) => ms(b.acceptedAt || b.createdAt) - ms(a.acceptedAt || a.createdAt))
    .map((t) => taskView(t, u))
  return { items }
})
route('POST', '/tasks/:id/accept', (ctx) => {
  const u = requireUser(ctx, 'VOLUNTEER')
  const t = db.tasks.find((x) => x.id === ctx.params.id)
  if (!t) throw new ApiError(404, 'NOT_FOUND', 'That task does not exist.')
  // The real API makes this atomic: UPDATE ... WHERE status = 'OPEN'.
  if (t.status !== 'OPEN') throw new ApiError(409, 'TAKEN', 'Another volunteer accepted this pickup first.')
  t.status = 'ACCEPTED'
  t.volunteerId = u.id
  t.acceptedAt = iso(now())
  const r = db.reservations.find((x) => x.id === t.reservationId)
  const l = listingById(r.listingId)
  notify(r.requesterId, `${u.name} will collect "${l.title}" for you.`, '/me/reservations')
  notify(l.providerId, `Volunteer ${u.name} will collect "${l.title}". Ask them for the collection code.`, `/provider/listings/${l.id}`)
  audit(u.id, 'TASK_ACCEPTED', 'CollectionTask', t.id)
  return { task: taskView(t, u) }
})
route('POST', '/tasks/:id/status', (ctx) => {
  const u = requireUser(ctx, 'VOLUNTEER')
  const t = db.tasks.find((x) => x.id === ctx.params.id)
  if (!t || t.volunteerId !== u.id) throw new ApiError(404, 'NOT_FOUND', 'That task is not assigned to you.')
  const next = ctx.body?.status
  const allowed = { ACCEPTED: ['DELIVERED', 'RELEASED'], PICKED_UP: ['DELIVERED'] }
  if (!allowed[t.status]?.includes(next)) throw new ApiError(409, 'BAD_TRANSITION', 'That step is not available yet.')
  if (next === 'DELIVERED' && t.status !== 'PICKED_UP') throw new ApiError(409, 'BAD_TRANSITION', 'The provider must check the collection code before you can deliver.')
  if (next === 'RELEASED') {
    t.status = 'OPEN'
    t.volunteerId = null
    t.acceptedAt = null
  } else {
    t.status = next
    t.deliveredAt = iso(now())
    const r = db.reservations.find((x) => x.id === t.reservationId)
    notify(r.requesterId, `${u.name} says your food was delivered. Tap "I received it" to finish.`, '/me/reservations')
  }
  audit(u.id, `TASK_${next}`, 'CollectionTask', t.id)
  return { task: taskView(t, u) }
})

// Reports
route('POST', '/listings/:id/reports', (ctx) => {
  const u = requireUser(ctx)
  const l = listingById(ctx.params.id)
  if (!l) throw new ApiError(404, 'NOT_FOUND', 'That listing does not exist.')
  const b = ctx.body || {}
  if (!b.type) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', { type: 'Choose what went wrong.' })
  if (!b.description || b.description.trim().length < 10) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', { description: 'Describe the problem in at least 10 characters.' })
  const rep = { id: nextId('rep'), listingId: l.id, reporterId: u.id, type: b.type, description: b.description.trim(), status: 'OPEN', createdAt: iso(now()), resolution: null, resolvedById: null }
  db.reports.unshift(rep)
  db.users.filter((a) => a.role === 'ADMIN').forEach((a) => notify(a.id, `New report on "${l.title}".`, '/admin/reports'))
  audit(u.id, 'REPORT_CREATED', 'FeedbackReport', rep.id)
  return { report: rep }
})

// Admin
route('GET', '/admin/verifications', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const status = ctx.query.status || 'PENDING'
  const items = db.users
    .filter((u) => ['PROVIDER', 'ORGANIZATION'].includes(u.role) && u.profile?.verificationStatus === status)
    .map(publicUser)
  return { items }
})
route('POST', '/admin/verifications/:id/approve', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const u = userById(ctx.params.id)
  if (!u) throw new ApiError(404, 'NOT_FOUND', 'That account does not exist.')
  u.profile.verificationStatus = 'APPROVED'
  u.profile.verifiedAt = iso(now())
  u.profile.rejectionReason = null
  notify(u.id, u.role === 'PROVIDER' ? 'Your business is verified. You can now post surplus food.' : 'Your organization is verified. You can now request donations.', u.role === 'PROVIDER' ? '/provider' : '/browse')
  audit(ctx.user.id, 'VERIFICATION_APPROVED', 'User', u.id)
  return { user: publicUser(u) }
})
route('POST', '/admin/verifications/:id/reject', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const u = userById(ctx.params.id)
  if (!u) throw new ApiError(404, 'NOT_FOUND', 'That account does not exist.')
  const reason = (ctx.body?.reason || '').trim()
  if (reason.length < 5) throw new ApiError(422, 'VALIDATION', 'Some details need fixing.', { reason: 'Tell the applicant why, in at least 5 characters.' })
  u.profile.verificationStatus = 'REJECTED'
  u.profile.rejectionReason = reason
  notify(u.id, `Your verification was not approved: ${reason}`)
  audit(ctx.user.id, 'VERIFICATION_REJECTED', 'User', u.id, { reason })
  return { user: publicUser(u) }
})
route('GET', '/admin/users', (ctx) => {
  requireUser(ctx, 'ADMIN')
  return { items: db.users.map(publicUser).map((u) => ({ ...u, strikeCount: recentStrikes(u).length })) }
})
route('PATCH', '/admin/users/:id', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const u = userById(ctx.params.id)
  if (!u) throw new ApiError(404, 'NOT_FOUND', 'That account does not exist.')
  if (u.id === ctx.user.id) throw new ApiError(409, 'SELF', 'You cannot suspend your own account.')
  if (ctx.body?.status) u.status = ctx.body.status
  if (ctx.body?.clearStrikes) { u.strikes = []; u.blockedUntil = null }
  audit(ctx.user.id, `USER_${u.status}`, 'User', u.id)
  return { user: publicUser(u) }
})
route('GET', '/admin/reports', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const items = db.reports.map((r) => ({
    ...r,
    listing: listingById(r.listingId) ? listingView(listingById(r.listingId)) : null,
    reporter: publicUser(userById(r.reporterId)),
  }))
  return { items }
})
route('POST', '/admin/reports/:id/resolve', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const rep = db.reports.find((r) => r.id === ctx.params.id)
  if (!rep) throw new ApiError(404, 'NOT_FOUND', 'That report does not exist.')
  const action = ctx.body?.action
  if (!['DISMISSED', 'LISTING_REMOVED', 'PROVIDER_WARNED'].includes(action)) throw new ApiError(422, 'VALIDATION', 'Choose an action.')
  const l = listingById(rep.listingId)
  if (action === 'LISTING_REMOVED' && l && l.status === 'ACTIVE') {
    for (const r of db.reservations.filter((x) => x.listingId === l.id && ['QUEUED', 'HELD', 'CONFIRMED'].includes(x.status))) {
      if (r.status !== 'QUEUED') l.quantityReserved -= r.quantity
      r.status = 'CANCELLED'
      r.rejectReason = 'An admin removed this listing after a report.'
      notify(r.requesterId, `"${l.title}" was removed after a safety report, so your reservation was cancelled.`, '/me/reservations')
    }
    l.quantityAvailable = 0
    l.status = 'REMOVED'
  }
  if (action !== 'DISMISSED' && l) notify(l.providerId, `An admin reviewed a report on "${l.title}": ${action === 'LISTING_REMOVED' ? 'the listing was removed' : 'please describe food accurately'}.`)
  notify(rep.reporterId, `Thanks for your report on "${l?.title}". An admin has reviewed it.`)
  rep.status = 'RESOLVED'
  rep.resolution = action
  rep.note = ctx.body?.note || ''
  rep.resolvedById = ctx.user.id
  audit(ctx.user.id, `REPORT_${action}`, 'FeedbackReport', rep.id)
  return { report: rep }
})

route('GET', '/admin/stats', (ctx) => {
  requireUser(ctx, 'ADMIN')
  const t = now()
  const published = db.listings.filter((l) => !['DRAFT', 'REMOVED'].includes(l.status))
  const sum = (arr, k) => arr.reduce((s, l) => s + l[k], 0)
  const totals = {
    listed: sum(published, 'quantityTotal'),
    collected: sum(published, 'quantityCollected'),
    expired: sum(published, 'quantityExpired'),
    reserved: sum(published, 'quantityReserved'),
    available: sum(published.filter((l) => l.status === 'ACTIVE'), 'quantityAvailable'),
  }
  totals.rescueRate = totals.listed ? totals.collected / (totals.collected + totals.expired || 1) : 0

  // Daily series for the last 14 days (Asia/Karachi days).
  const days = []
  for (let d = 13; d >= 0; d--) {
    const pk = new Date(t + 5 * 60 * MIN - d * DAY)
    const start = Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth(), pk.getUTCDate()) - 5 * 60 * MIN
    const inDay = published.filter((l) => ms(l.listedAt) >= start && ms(l.listedAt) < start + DAY)
    days.push({ day: iso(start), collected: sum(inDay, 'quantityCollected'), expired: sum(inDay, 'quantityExpired'), listed: sum(inDay, 'quantityTotal') })
  }

  const byProvider = db.users.filter((u) => u.role === 'PROVIDER').map((p) => {
    const mine = published.filter((l) => l.providerId === p.id)
    return { id: p.id, name: displayName(p), listed: sum(mine, 'quantityTotal'), collected: sum(mine, 'quantityCollected') }
  }).filter((p) => p.listed > 0).sort((a, b) => b.collected - a.collected)

  const volunteers = db.users.filter((u) => u.role === 'VOLUNTEER').map((v) => ({
    id: v.id, name: v.name,
    delivered: db.tasks.filter((x) => x.volunteerId === v.id && x.status === 'DELIVERED').length,
    active: db.tasks.filter((x) => x.volunteerId === v.id && ['ACCEPTED', 'PICKED_UP'].includes(x.status)).length,
  })).sort((a, b) => b.delivered - a.delivered)

  const byMode = ['DONATION', 'RESCUE_DEAL'].map((m) => {
    const mine = published.filter((l) => l.mode === m)
    return { mode: m, listed: sum(mine, 'quantityTotal'), collected: sum(mine, 'quantityCollected') }
  })

  const counts = {
    activeListings: published.filter((l) => l.status === 'ACTIVE').length,
    providers: db.users.filter((u) => u.role === 'PROVIDER' && isVerified(u)).length,
    organizations: db.users.filter((u) => u.role === 'ORGANIZATION' && isVerified(u)).length,
    individuals: db.users.filter((u) => u.role === 'RECIPIENT').length,
    volunteers: db.users.filter((u) => u.role === 'VOLUNTEER').length,
    pendingVerifications: db.users.filter((u) => u.profile?.verificationStatus === 'PENDING').length,
    openReports: db.reports.filter((r) => r.status === 'OPEN').length,
    openTasks: db.tasks.filter((x) => x.status === 'OPEN').length,
    noShows30d: db.reservations.filter((r) => r.status === 'NO_SHOW').length,
  }
  return { totals, days, byProvider, volunteers, byMode, counts }
})

route('GET', '/admin/audit', (ctx) => {
  requireUser(ctx, 'ADMIN')
  return { items: db.audit.slice(0, 100).map((a) => ({ ...a, actor: a.actorId ? displayName(userById(a.actorId)) : 'System' })) }
})

// Notifications
route('GET', '/me/notifications', (ctx) => {
  const u = requireUser(ctx)
  const items = db.notifications.filter((n) => n.userId === u.id).slice(0, 50)
  return { items, unread: items.filter((n) => !n.read).length }
})
route('POST', '/me/notifications/read', (ctx) => {
  const u = requireUser(ctx)
  db.notifications.forEach((n) => { if (n.userId === u.id) n.read = true })
  return { ok: true }
})

// Demo controls (mock only; the real API should expose these only when NODE_ENV=development)
route('POST', '/demo/skip', (ctx) => {
  const minutes = Number(ctx.body?.minutes) || 0
  try { localStorage.setItem(CLOCK_KEY, String(clockOffset() + minutes * MIN)) } catch { /* ignore */ }
  return { now: iso(now()) }
})
route('POST', '/demo/reset', () => {
  reset()
  return { ok: true }
})

// ---------- entry point used by lib/api.js ----------
export async function mockRequest(method, path, { body, token } = {}) {
  load()
  const [pathname, search = ''] = path.split('?')
  const query = Object.fromEntries(new URLSearchParams(search))
  const userId = token?.startsWith('mock:') ? token.slice(5) : null
  tick()
  const user = userId ? userById(userId) || null : null

  for (const r of routes) {
    if (r.method !== method) continue
    const m = pathname.match(r.re)
    if (!m) continue
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]))
    // Simulate a little network latency so loading states are visible.
    await new Promise((res) => setTimeout(res, 120))
    // Work on a copy so a thrown error leaves the stored data untouched (like a rolled-back transaction).
    const snapshot = JSON.stringify(db)
    try {
      const data = r.fn({ params, query, body, user })
      save()
      return { data: JSON.parse(JSON.stringify(data)), serverNow: iso(now()) }
    } catch (e) {
      db = JSON.parse(snapshot)
      throw e
    }
  }
  throw new ApiError(404, 'NO_ROUTE', `No route for ${method} ${pathname}`)
}
