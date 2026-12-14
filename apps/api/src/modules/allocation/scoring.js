// Weighted score for organizations queued in a donation's priority window.
// Higher score is served first; ties go to whoever asked first.
// See docs/allocation.md for why each weight was chosen.
import { RULES } from '@foodloop/shared';

export const WEIGHTS = {
  reach: 0.35, // same area as the pickup: most likely to collect before the deadline
  fairness: 0.25, // fewer portions received in the last 7 days scores higher
  capacityFit: 0.25, // can the organization actually carry what it asked for
  reliability: 0.15, // drops with recent no-show strikes
};

const clamp01 = (n) => Math.max(0, Math.min(1, n));

/**
 * @param {object} r
 * @param {number} r.requestedQty
 * @param {boolean} r.sameArea
 * @param {number} r.receivedLast7d   portions collected in the last 7 days
 * @param {number} [r.capacity]       portions the organization can carry per pickup
 * @param {number} r.strikes          no-shows in the last 30 days
 */
export function scoreRequest({ requestedQty, sameArea, receivedLast7d, capacity, strikes }) {
  const parts = {
    reach: sameArea ? 1 : 0.6,
    fairness: 1 - clamp01(receivedLast7d / RULES.FAIRNESS_CAP),
    capacityFit: clamp01((capacity || requestedQty) / requestedQty),
    reliability: 1 - clamp01(strikes / RULES.STRIKES_TO_BLOCK),
  };
  const score = Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * parts[k], 0);
  return { score: Math.round(score * 1000) / 1000, parts };
}

/**
 * Share a fixed supply among scored requests, best first.
 * The last winner may be partly filled; granted 0 means rejected.
 */
export function allocate(supply, requests) {
  const ordered = [...requests].sort((a, b) => b.score - a.score || a.createdAt - b.createdAt);
  let left = supply;
  return ordered.map((r) => {
    const granted = Math.min(r.quantity, left);
    left -= granted;
    return { id: r.id, granted };
  });
}
