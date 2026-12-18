// Waitlist for sold-out food: join when nothing is left; when portions come back
// (cancel, hold expiry, no-show), the first waiter who could reserve right now hears first.
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock, advanceClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

const told = (u) => prisma.notification.count({ where: { userId: u.id, type: 'waitlist.available' } });

async function soldOut(quantity = 1) {
  const p = await makeUser('PROVIDER');
  const l = await makeListing(p, { quantity });
  const holders = [];
  for (let i = 0; i < quantity; i++) {
    const h = await makeUser('RECIPIENT');
    holders.push({ user: h, reservation: await confirmed(h, l.id, 1) });
  }
  return { p, l, holders };
}

describe('waitlist', () => {
  it('opens only when the listing is sold out, once per person, and shows your place', async () => {
    const p = await makeUser('PROVIDER');
    const inStock = await makeListing(p, { quantity: 5 });
    const u = await makeUser('RECIPIENT');
    expect((await as(u).post(`/listings/${inStock.id}/waitlist`)).status).toBe(409);

    const { l, holders } = await soldOut(1);
    const first = await as(u).post(`/listings/${l.id}/waitlist`);
    expect(first.status).toBe(201);
    expect(first.body.waitlist).toMatchObject({ position: 1 });
    expect((await as(u).post(`/listings/${l.id}/waitlist`)).status).toBe(409);
    expect((await as(holders[0].user).post(`/listings/${l.id}/waitlist`)).status).toBe(409); // already has some
    expect((await as(p).post(`/listings/${l.id}/waitlist`)).status).toBe(403);

    const v = await makeUser('RECIPIENT');
    await as(v).post(`/listings/${l.id}/waitlist`);
    expect((await as(v).get(`/listings/${l.id}`)).body.viewer.waitlist).toMatchObject({ position: 2 });

    expect((await as(u).del(`/listings/${l.id}/waitlist`)).status).toBe(204);
    expect((await as(u).get(`/listings/${l.id}`)).body.viewer.waitlist).toBeNull();
    expect((await as(v).get(`/listings/${l.id}`)).body.viewer.waitlist).toMatchObject({ position: 1 });
  });

  it('tells waiters in the order they joined, one per returned batch', async () => {
    const { l, holders } = await soldOut(2);
    const [a, b] = [await makeUser('RECIPIENT'), await makeUser('RECIPIENT')];
    await as(a).post(`/listings/${l.id}/waitlist`);
    await as(b).post(`/listings/${l.id}/waitlist`);

    await as(holders[0].user).post(`/reservations/${holders[0].reservation.id}/cancel`);
    expect([await told(a), await told(b)]).toEqual([1, 0]);
    await as(holders[1].user).post(`/reservations/${holders[1].reservation.id}/cancel`);
    expect([await told(a), await told(b)]).toEqual([1, 1]);
  });

  it('a hold that runs out also tells the next waiter', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 1 });
    const h = await makeUser('RECIPIENT');
    expect((await as(h).post(`/listings/${l.id}/reservations`, { quantity: 1 })).status).toBe(201); // held, not confirmed
    const w = await makeUser('RECIPIENT');
    expect((await as(w).post(`/listings/${l.id}/waitlist`)).status).toBe(201);
    advanceClock(20);
    const { releaseExpiredHolds } = await import('../src/jobs/index.js');
    expect(await releaseExpiredHolds()).toBe(1);
    expect(await told(w)).toBe(1);
  });

  it('skips waiters who could not reserve right now: blocked, or at the daily free limit', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 1, mode: 'DONATION', deadlineMinutes: 240 });
    advanceClock(150); // past the organizations-only window
    const holder = await makeUser('RECIPIENT');
    const r = await confirmed(holder, l.id, 1);
    const [blocked, capped, ok] = [await makeUser('RECIPIENT'), await makeUser('RECIPIENT'), await makeUser('RECIPIENT')];
    for (const u of [blocked, capped, ok]) expect((await as(u).post(`/listings/${l.id}/waitlist`)).status).toBe(201);

    await prisma.user.update({ where: { id: blocked.id }, data: { blockedUntil: new Date(now().getTime() + 86_400_000) } });
    const other = await makeListing(p, { mode: 'DONATION', quantity: 5 });
    await prisma.reservation.create({ data: { listingId: other.id, requesterId: capped.id, quantity: 3, status: 'COLLECTED', createdAt: now() } });

    expect((await as(holder).post(`/reservations/${r.id}/cancel`)).status).toBe(200);
    expect([await told(blocked), await told(capped), await told(ok)]).toEqual([0, 0, 1]);
  });

  it('reserving takes you off the waitlist', async () => {
    const { l, holders } = await soldOut(1);
    const w = await makeUser('RECIPIENT');
    await as(w).post(`/listings/${l.id}/waitlist`);
    await as(holders[0].user).post(`/reservations/${holders[0].reservation.id}/cancel`);
    expect((await as(w).post(`/listings/${l.id}/reservations`, { quantity: 1 })).status).toBe(201);
    expect(await prisma.waitlistEntry.count()).toBe(0);
  });
});
