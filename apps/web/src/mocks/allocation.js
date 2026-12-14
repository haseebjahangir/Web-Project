// Allocation rules as pure functions (docs/DECISIONS.md D-1, docs/ROADMAP.md §4).
// The mock server uses these now; the real API should implement the same rules.

import { RULES } from '../lib/constants.js'

const MIN = 60000

/** End of the organizations-only priority window for a donation. */
export function priorityEndsAt(listedAtMs, deadlineMs) {
  const byWindow = listedAtMs + RULES.PRIORITY_WINDOW_MINUTES * MIN
  const byFraction = listedAtMs + (deadlineMs - listedAtMs) * RULES.CAP_LIFT_FRACTION
  return Math.min(byWindow, byFraction)
}

/** After this moment the per-request cap is lifted to avoid waste. */
export function capLiftsAt(listedAtMs, deadlineMs) {
  return deadlineMs - (deadlineMs - listedAtMs) * RULES.CAP_LIFT_FRACTION
}

/** Largest quantity one request may take right now. */
export function maxPerRequest({ available, role, listedAtMs, deadlineMs, nowMs }) {
  if (available <= 0) return 0
  if (nowMs >= capLiftsAt(listedAtMs, deadlineMs)) return available
  const share = role === 'ORGANIZATION' ? RULES.ORG_REQUEST_SHARE : RULES.INDIVIDUAL_REQUEST_SHARE
  return Math.max(1, Math.ceil(available * share))
}

/**
 * Weighted score for an organization's request queued in the priority window.
 * score = 0.35·reach + 0.25·fairness + 0.25·capacityFit + 0.15·reliability
 *
 *  reach        – same area as the pickup (1), otherwise 0.6: a proxy for "can collect before the deadline"
 *  fairness     – fewer portions received in the last 7 days scores higher, so the same org doesn't win every time
 *  capacityFit  – can the org actually carry what it asked for
 *  reliability  – drops with recent no-show strikes
 */
export const WEIGHTS = { reach: 0.35, fairness: 0.25, capacityFit: 0.25, reliability: 0.15 }
export const FAIRNESS_CAP = 60 // portions in 7 days that count as "already well served"

export function scoreRequest({ requestedQty, sameArea, receivedLast7d, capacity, strikes }) {
  const reach = sameArea ? 1 : 0.6
  const fairness = 1 - Math.min(1, receivedLast7d / FAIRNESS_CAP)
  const capacityFit = Math.min(1, (capacity || requestedQty) / requestedQty)
  const reliability = 1 - Math.min(1, strikes / RULES.STRIKES_TO_BLOCK)
  const score =
    WEIGHTS.reach * reach +
    WEIGHTS.fairness * fairness +
    WEIGHTS.capacityFit * capacityFit +
    WEIGHTS.reliability * reliability
  return Math.round(score * 1000) / 1000
}

/**
 * Allocate a fixed supply among queued requests in score order.
 * Ties go to whoever asked first. The last winner may be partly filled.
 * Returns [{ id, granted }] where granted = 0 means rejected.
 */
export function allocate(supply, requests) {
  const ordered = [...requests].sort((a, b) => b.score - a.score || a.createdAtMs - b.createdAtMs)
  let left = supply
  return ordered.map((r) => {
    const granted = Math.min(r.quantity, left)
    left -= granted
    return { id: r.id, granted }
  })
}

/** 6-digit collection code. */
export function makeCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}
