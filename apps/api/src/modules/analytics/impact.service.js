// Impact counter (#2): figures computed from collected reservations.
import { impactOf } from '@foodloop/shared/impact';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { startOfLocalDay } from '../allocation/rules.js';
import { forbidden } from '../../lib/errors.js';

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

const PKT_OFFSET_MIN = 300; // Asia/Karachi is UTC+5 all year

/** The first moment of this calendar month in Islamabad. */
export function monthStart(now) {
  const local = new Date(now.getTime() + minutes(PKT_OFFSET_MIN));
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - minutes(PKT_OFFSET_MIN));
}

/** Which collected reservations count as this person's rescues (#11). Null for roles without any. */
function personalWhere(user) {
  switch (user.role) {
    case 'RECIPIENT':
    case 'ORGANIZATION':
      return { requesterId: user.id };
    case 'PROVIDER':
      return user.provider ? { listing: { providerId: user.provider.id } } : { id: -1 };
    case 'VOLUNTEER':
      return user.volunteer ? { task: { volunteerId: user.volunteer.id, status: 'DELIVERED' } } : { id: -1 };
    default:
      return null;
  }
}

export async function personalImpact(user) {
  const where = personalWhere(user);
  if (!where) throw forbidden('Impact is counted for people who give, collect or deliver food.');
  const since = monthStart(clockNow());
  const [thisMonth, allTime] = await Promise.all([collectedImpact({ ...where, collectedAt: { gte: since } }), collectedImpact(where)]);
  return { thisMonth, allTime, month: since.toISOString() };
}
