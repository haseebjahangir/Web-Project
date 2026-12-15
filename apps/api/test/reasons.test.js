// "Why this decision" (#6): allocation scores explained in plain words.
import { describe, it, expect, beforeEach } from 'vitest';
import { explainAllocation } from '@foodloop/shared/reasons';
import { as, resetDb, makeUser, makeListing } from './helpers.js';
import { advanceClock, minutes, resetClock } from '../src/lib/clock.js';
import { runAllJobs } from '../src/jobs/index.js';
import { prisma } from '../src/lib/prisma.js';
import { subscribe } from '../src/lib/events.js';

const top = { reach: 1, fairness: 1, capacityFit: 1, reliability: 1 };

describe('explainAllocation', () => {
  it('explains a first place that got everything', () => {
    expect(explainAllocation({ name: 'Rizq Food Bank', parts: top, strikes: 0, requested: 24, granted: 24, rank: 1 })).toEqual([
      'Rizq Food Bank was served first and got all 24 portions it asked for.',
      'Same sector as the pickup.',
      'Has received little food this week.',
      'No missed pickups.',
    ]);
  });

  it('explains a partial second place', () => {
    const parts = { reach: 0.6, fairness: 0.2, capacityFit: 0.5, reliability: 2 / 3 };
    expect(explainAllocation({ name: 'Hope Foundation', parts, strikes: 1, requested: 30, granted: 16, rank: 2 })).toEqual([
      'Hope Foundation was served second and got 16 of 30.',
      'A different sector from the pickup.',
      'Has already received a lot this week.',
      '1 missed pickup recently.',
      'Can carry less than it asked for.',
    ]);
  });

  it('explains getting nothing', () => {
    const r = explainAllocation({ name: 'Roshan Raah', parts: { ...top, fairness: 0.5, reliability: 1 / 3 }, strikes: 2, requested: 10, granted: 0, rank: 3, unit: 'items' });
    expect(r[0]).toBe('Roshan Raah got none: the food ran out before its turn.');
    expect(r).toContain('2 missed pickups recently.');
    expect(r.some((x) => /received/.test(x))).toBe(false);
  });
});

describe('reasons on reservations', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });

  it('after the priority window closes, each organization\'s reservation has reasons', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const near = await makeUser('ORGANIZATION', { area: 'G-9' });
    const far = await makeUser('ORGANIZATION', { area: 'I-8' });
    // 25 left: each organization may ask for up to 60% (15).
    const l = await makeListing(p, { mode: 'DONATION', quantity: 25, deadlineMinutes: 180 });
    await as(far).post(`/listings/${l.id}/reservations`, { quantity: 15 });
    await as(near).post(`/listings/${l.id}/reservations`, { quantity: 15 });
    const row = await prisma.foodListing.findUnique({ where: { id: l.id } });
    const decided = [];
    const off = subscribe((e) => { if (e.type === 'allocation.decided') decided.push(e); });
    advanceClock((row.fairShareEndsAt - Date.now()) / 60_000 + 1);
    await runAllJobs();
    off();

    const mine = async (u) => (await as(u).get('/me/reservations')).body.items.find((x) => x.listing?.id === l.id || x.listingId === l.id);
    const a = await mine(near);
    const b = await mine(far);
    expect(a.reasons[0]).toMatch(/served first/);
    expect(a.reasons).toContain('Same sector as the pickup.');
    expect(b.reasons[0]).toMatch(/served second and got 10 of 15/);

    expect(decided.at(-1).data).toMatchObject({ listingId: l.id, title: 'Fresh naan' });
    const stored = await prisma.reservation.findUnique({ where: { id: a.id } });
    expect(stored.scoreParts).toMatchObject({ reach: 1, strikes: 0, requested: 15, rank: 1 });
  });
});
