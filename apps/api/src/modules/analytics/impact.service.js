// Impact counter (#2): figures computed from collected reservations.
import { impactOf } from '@foodloop/shared/impact';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { startOfLocalDay } from '../allocation/rules.js';

const EVENING_HOUR = 16;

/** "Tonight" starts at 4 pm Islamabad time; before 4 pm it is still last night. */
export function eveningStart(now) {
  const today = startOfLocalDay(now).getTime() + minutes(60 * EVENING_HOUR);
  return new Date(now.getTime() >= today ? today : today - minutes(60 * 24));
}

const rowSelect = { quantity: true, listing: { select: { unit: true, mode: true, price: true, originalPrice: true } } };
const toRows = (rs) => rs.map((r) => ({ quantity: r.quantity, ...r.listing }));

export async function collectedImpact(where = {}) {
  const rs = await prisma.reservation.findMany({ where: { status: 'COLLECTED', ...where }, select: rowSelect });
  return impactOf(toRows(rs));
}

export async function platformImpact() {
  const since = eveningStart(clockNow());
  const [tonight, allTime] = await Promise.all([collectedImpact({ collectedAt: { gte: since } }), collectedImpact()]);
  return { tonight, allTime, since: since.toISOString() };
}
