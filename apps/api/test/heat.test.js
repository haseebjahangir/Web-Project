// Rescue heatmap (#18): kilograms rescued per sector (where the food came from) and
// per hour of the day in Islamabad, over the last N days.
import { describe, it, expect, beforeEach } from 'vitest';
import { AREA_CENTERS } from '@foodloop/shared/geo';
import { resetDb, makeUser, makeListing, as } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

const DAY = 86_400_000;
/** A UTC instant that is `hour`:15 in Islamabad (UTC+5), `daysAgo` days back. */
function atLocalHour(hour, daysAgo = 1) {
  const d = new Date(now().getTime() - daysAgo * DAY);
  d.setUTCHours(hour - 5, 15, 0, 0);
  return d;
}

async function collected(provider, qty, at, unit = 'portions') {
  const l = await makeListing(provider, { quantity: 20, unit });
  const u = await makeUser('RECIPIENT');
  await prisma.reservation.create({ data: { listingId: l.id, requesterId: u.id, quantity: qty, status: 'COLLECTED', collectedAt: at } });
}

describe('heatmap', () => {
  it('adds up kg by the sector the food came from and by local hour', async () => {
    const g9 = await makeUser('PROVIDER', { area: 'G-9' });
    const f7 = await makeUser('PROVIDER', { area: 'F-7' });
    await collected(g9, 5, atLocalHour(21)); // 5 portions = 2 kg
    await collected(g9, 5, atLocalHour(21, 2)); // 2 kg
    await collected(f7, 10, atLocalHour(20)); // 4 kg
    await collected(f7, 10, atLocalHour(20, 40)); // too old for 30 days

    const res = await as(null).get('/analytics/heat?days=30');
    expect(res.status).toBe(200);
    expect(res.body.days).toBe(30);
    expect(res.body.sectors).toEqual([
      { area: 'F-7', ...AREA_CENTERS['F-7'], kg: 4 },
      { area: 'G-9', ...AREA_CENTERS['G-9'], kg: 4 },
    ]);
    expect(res.body.hours).toHaveLength(24);
    expect(res.body.hours[21]).toBe(4);
    expect(res.body.hours[20]).toBe(4);
    expect(res.body.hours.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it('also adds up food that expired unclaimed, by sector and the hour it expired', async () => {
    const i8 = await makeUser('PROVIDER', { area: 'I-8' });
    const g9 = await makeUser('PROVIDER', { area: 'G-9' });
    const expired = async (p, qty, at) => {
      const l = await makeListing(p, { quantity: qty });
      await prisma.foodListing.update({ where: { id: l.id }, data: { status: 'EXPIRED', quantityExpired: qty, quantityAvailable: 0, pickupStart: new Date(at.getTime() - 3_600_000), deadline: at } });
    };
    await expired(i8, 10, atLocalHour(23)); // 4 kg
    await expired(g9, 5, atLocalHour(22)); // 2 kg
    await expired(g9, 5, atLocalHour(22, 45)); // too old
    await collected(g9, 5, atLocalHour(21)); // rescued, not wasted

    const { wasted } = (await as(null).get('/analytics/heat?days=30')).body;
    expect(wasted.sectors).toEqual([
      { area: 'I-8', ...AREA_CENTERS['I-8'], kg: 4 },
      { area: 'G-9', ...AREA_CENTERS['G-9'], kg: 2 },
    ]);
    expect(wasted.hours[23]).toBe(4);
    expect(wasted.hours[22]).toBe(2);
    expect(wasted.hours[21]).toBe(0);
  });

  it('defaults to 30 days and keeps days between 1 and 365', async () => {
    expect((await as(null).get('/analytics/heat')).body.days).toBe(30);
    expect((await as(null).get('/analytics/heat?days=9999')).body.days).toBe(365);
    expect((await as(null).get('/analytics/heat?days=abc')).body.days).toBe(30);
  });
});
