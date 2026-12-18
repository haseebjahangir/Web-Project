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
export function personalWhere(user) {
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

const DAY_MS = minutes(60 * 24);
const localDate = (d) => new Date(d.getTime() + minutes(PKT_OFFSET_MIN)).toISOString().slice(0, 10);

/**
 * Impact report (#13) for a provider or an organization: the last 7 days (today
 * included) and this calendar month, meals per day for the chart, and the top items.
 */
export async function impactReport(user) {
  let where;
  let name;
  if (user.role === 'PROVIDER' && user.provider) {
    where = { listing: { providerId: user.provider.id } };
    name = user.provider.businessName;
  } else if (user.role === 'ORGANIZATION' && user.organization) {
    where = { requesterId: user.id };
    name = user.organization.name;
  } else {
    throw forbidden('The impact report is for food businesses and welfare organizations.');
  }
  const now = clockNow();
  const weekStart = new Date(startOfLocalDay(now).getTime() - 6 * DAY_MS);
  const month = monthStart(now);
  const since = weekStart < month ? weekStart : month;
  const rows = await prisma.reservation.findMany({
    where: { ...where, status: 'COLLECTED', collectedAt: { gte: since } },
    select: { quantity: true, collectedAt: true, listing: { select: { title: true, unit: true, mode: true, price: true, originalPrice: true } } },
  });
  const flat = (rs) => rs.map((r) => ({ quantity: r.quantity, ...r.listing }));
  const inWeek = rows.filter((r) => r.collectedAt >= weekStart);
  const inMonth = rows.filter((r) => r.collectedAt >= month);

  const byDay = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(weekStart.getTime() + i * DAY_MS);
    const end = new Date(start.getTime() + DAY_MS);
    const day = inWeek.filter((r) => r.collectedAt >= start && r.collectedAt < end);
    const { meals, kg } = impactOf(flat(day));
    return { date: localDate(start), meals, kg };
  });

  const items = new Map();
  for (const r of inMonth) {
    const key = `${r.listing.title}\u0000${r.listing.unit}`;
    items.set(key, { title: r.listing.title, unit: r.listing.unit, quantity: (items.get(key)?.quantity ?? 0) + r.quantity });
  }
  const topItems = [...items.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);

  return {
    name, role: user.role, generatedAt: now.toISOString(), weekStart: weekStart.toISOString(), monthStart: month.toISOString(),
    week: impactOf(flat(inWeek)), month: impactOf(flat(inMonth)), byDay, topItems,
  };
}
