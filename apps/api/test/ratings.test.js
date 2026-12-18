// After collecting, the person who reserved rates the pickup; providers show an average.
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock } from '../src/lib/clock.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

async function collected(p, u, l, qty = 2) {
  const r = await confirmed(u, l.id, qty);
  await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code });
  await as(u).post(`/reservations/${r.id}/received`);
  return r;
}

describe('rating a pickup', () => {
  it('the requester rates a collected pickup once, and sees it on the reservation', async () => {
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    const l = await makeListing(p);
    const r = await collected(p, u, l);
    const res = await as(u).post(`/reservations/${r.id}/rating`, { stars: 5, asDescribed: true, note: 'Still warm, thank you!' });
    expect(res.status).toBe(201);
    expect(res.body.rating).toMatchObject({ stars: 5, asDescribed: true });
    const again = await as(u).post(`/reservations/${r.id}/rating`, { stars: 1, asDescribed: false });
    expect(again.status).toBe(409);
    const mine = await as(u).get('/me/reservations');
    const row = mine.body.items.find((x) => x.id === r.id);
    expect(row.rating).toMatchObject({ stars: 5 });
  });

  it('only the requester, only after collection, and only 1 to 5 stars', async () => {
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    const stranger = await makeUser('RECIPIENT');
    const l = await makeListing(p);
    const other = await makeListing(p);
    const pending = await confirmed(u, other.id, 1);
    expect((await as(u).post(`/reservations/${pending.id}/rating`, { stars: 4, asDescribed: true })).status).toBe(409);
    const r = await collected(p, u, l);
    expect((await as(stranger).post(`/reservations/${r.id}/rating`, { stars: 4, asDescribed: true })).status).toBe(403);
    expect((await as(p).post(`/reservations/${r.id}/rating`, { stars: 4, asDescribed: true })).status).toBe(403);
    expect((await as(u).post(`/reservations/${r.id}/rating`, { stars: 6, asDescribed: true })).status).toBe(422);
    expect((await as(u).post(`/reservations/${r.id}/rating`, { stars: 0, asDescribed: true })).status).toBe(422);
    expect((await as(u).post(`/reservations/${r.id}/rating`, { stars: 4 })).status).toBe(422);
  });

  it("listings show the provider's average and count, without naming who rated", async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 20 });
    for (const stars of [5, 4, 4]) {
      const u = await makeUser('RECIPIENT');
      const r = await collected(p, u, l, 1);
      await as(u).post(`/reservations/${r.id}/rating`, { stars, asDescribed: stars > 4 });
    }
    const view = (await as(null).get(`/listings/${l.id}`)).body.listing;
    expect(view.provider.rating).toEqual({ average: 4.3, count: 3, asDescribedPct: 33 });
    expect(JSON.stringify(view)).not.toMatch(/recipient \d/);
  });

  it('records whether the pickup was on time, and shows the share who said yes', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 20 });
    for (const onTime of [true, true, false, undefined]) {
      const u = await makeUser('RECIPIENT');
      const r = await collected(p, u, l, 1);
      const res = await as(u).post(`/reservations/${r.id}/rating`, { stars: 4, asDescribed: true, ...(onTime === undefined ? {} : { onTime }) });
      expect(res.status).toBe(201);
      if (onTime !== undefined) expect(res.body.rating.onTime).toBe(onTime);
    }
    const view = (await as(null).get(`/listings/${l.id}`)).body.listing;
    // 2 of the 3 who answered said on time; the one who skipped the question is not counted.
    expect(view.provider.rating).toMatchObject({ count: 4, onTimePct: 67 });
    const u = await makeUser('RECIPIENT');
    const r = await collected(p, u, l, 1);
    expect((await as(u).post(`/reservations/${r.id}/rating`, { stars: 4, asDescribed: true, onTime: 'yes' })).status).toBe(422);
  });

  it('a provider with no ratings shows none', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p);
    expect((await as(null).get(`/listings/${l.id}`)).body.listing.provider.rating).toBeNull();
  });
});
