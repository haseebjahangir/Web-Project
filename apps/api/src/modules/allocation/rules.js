// Pure allocation rules (docs/DECISIONS.md D-1). No database access, so each
// rule can be unit-tested and explained on its own.
import { RULES } from '@foodloop/shared';

const MIN = 60_000;
const t = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

// Donations: verified organizations only until this moment —
// 60 minutes after posting, or 25% of the time to the deadline, whichever is sooner.
export function priorityEndsAt(listedAt, deadline) {
  const listed = t(listedAt);
  return new Date(Math.min(listed + RULES.PRIORITY_WINDOW_MINUTES * MIN, listed + (t(deadline) - listed) * RULES.CAP_LIFT_FRACTION));
}

// In the last 25% of a listing's life the per-request cap is lifted:
// anything left would otherwise be wasted.
export function capLiftsAt(listedAt, deadline) {
  const listed = t(listedAt);
  return new Date(t(deadline) - (t(deadline) - listed) * RULES.CAP_LIFT_FRACTION);
}

// Most one request may take right now: 30% of what is left for individuals,
// 60% for organizations, at least 1, and everything once the cap lifts.
export function maxPerRequest({ available, role, listedAt, deadline, now }) {
  if (available <= 0) return 0;
  if (t(now) >= t(capLiftsAt(listedAt, deadline))) return available;
  const share = role === 'ORGANIZATION' ? RULES.ORG_REQUEST_SHARE : RULES.INDIVIDUAL_REQUEST_SHARE;
  return Math.min(available, Math.max(1, Math.ceil(available * share)));
}

export function holdExpiry(now, deadline) {
  return new Date(Math.min(t(now) + RULES.HOLD_MINUTES * MIN, t(deadline)));
}

// Start of today in the pilot time zone (Asia/Karachi has no daylight saving).
export function startOfLocalDay(now, utcOffsetMinutes = 300) {
  const local = new Date(t(now) + utcOffsetMinutes * MIN);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - utcOffsetMinutes * MIN);
}
