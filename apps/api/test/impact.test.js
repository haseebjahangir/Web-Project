// Impact counter (#2): every figure comes from collected reservations through shared formulas.
import { describe, it, expect, beforeEach } from 'vitest';
import { impactOf, KG_PER_UNIT, KG_PER_MEAL, CO2E_PER_KG } from '@foodloop/shared/impact';
import { as, resetDb, makeUser, makeListing } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { now, resetClock } from '../src/lib/clock.js';
import { eveningStart } from '../src/modules/analytics/impact.service.js';

describe('impact formulas', () => {
  it('turns 10 donated portions into 10 meals, 4 kg and 10 kg CO2e', () => {
    expect(impactOf([{ unit: 'portions', quantity: 10, mode: 'DONATION' }])).toEqual({ meals: 10, kg: 4, co2eKg: 10, rupeesSaved: 0 });
  });

  it('counts what families saved on rescue deals', () => {
    expect(impactOf([{ unit: 'items', quantity: 2, mode: 'RESCUE_DEAL', price: 60, originalPrice: 150 }]).rupeesSaved).toBe(180);
  });

  it('treats an unknown unit like a portion', () => {
    expect(impactOf([{ unit: 'trays', quantity: 1, mode: 'DONATION' }]).kg).toBe(0.4);
  });

  it('exposes the factors it uses', () => {
    expect(KG_PER_UNIT).toEqual({ portions: 0.4, items: 0.15, boxes: 2, kg: 1 });
    expect(KG_PER_MEAL).toBe(0.4);
    expect(CO2E_PER_KG).toBe(2.5);
  });
});

describe('evening start (Asia/Karachi, UTC+5)', () => {
  it('is yesterday at 16:00 before 4 pm', () => {
    // 15:00 PKT on 15 Dec = 10:00 UTC
    expect(eveningStart(new Date('2026-12-15T10:00:00Z')).toISOString()).toBe('2026-12-14T11:00:00.000Z');
  });
  it('is today at 16:00 after 4 pm', () => {
    // 20:00 PKT on 15 Dec = 15:00 UTC
    expect(eveningStart(new Date('2026-12-15T15:00:00Z')).toISOString()).toBe('2026-12-15T11:00:00.000Z');
  });
});

describe('GET /impact', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });

  async function collected(p, who, qty) {
    const l = await makeListing(p, { quantity: 10 });
    const r = await as(who).post(`/listings/${l.id}/reservations`, { quantity: qty });
    const c = await as(who).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer: false });
    await as(p).post(`/reservations/${c.body.reservation.id}/verify-code`, { code: c.body.reservation.code });
    const done = await as(who).post(`/reservations/${c.body.reservation.id}/received`);
    expect(done.status).toBe(200);
    return c.body.reservation.id;
  }

  it('counts tonight\'s collection in both totals and yesterday\'s only in all time', async () => {
    const p = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    const org2 = await makeUser('ORGANIZATION');
    await collected(p, org, 4);
    const old = await collected(p, org2, 2);
    await prisma.reservation.update({ where: { id: old }, data: { collectedAt: new Date(eveningStart(now()).getTime() - 3_600_000) } });

    const res = await as(null).get('/impact');
    expect(res.status).toBe(200);
    // makeListing creates rescue deals in portions at Rs 50, normally 100.
    expect(res.body.tonight).toEqual({ meals: 4, kg: 1.6, co2eKg: 4, rupeesSaved: 200 });
    expect(res.body.allTime).toEqual({ meals: 6, kg: 2.4, co2eKg: 6, rupeesSaved: 300 });
    expect(res.body.since).toBe(eveningStart(now()).toISOString());
  });
});

describe('GET /me/impact', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });

  // Reserve, collect and confirm; with a volunteer when one is given.
  async function rescue(p, who, qty, volunteer = null) {
    const l = await makeListing(p, { quantity: 10 });
    const r = await as(who).post(`/listings/${l.id}/reservations`, { quantity: qty });
    const c = await as(who).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer: !!volunteer });
    const res = c.body.reservation;
    if (volunteer) {
      const task = await prisma.collectionTask.findUnique({ where: { reservationId: res.id } });
      expect((await as(volunteer).post(`/tasks/${task.id}/accept`)).status).toBe(200);
      await as(p).post(`/reservations/${res.id}/verify-code`, { code: res.code });
      expect((await as(volunteer).post(`/tasks/${task.id}/status`, { status: 'DELIVERED' })).status).toBe(200);
    } else {
      await as(p).post(`/reservations/${res.id}/verify-code`, { code: res.code });
    }
    expect((await as(who).post(`/reservations/${res.id}/received`)).status).toBe(200);
    return res.id;
  }

  it('a recipient sees only their own collected portions, split into this month and all time', async () => {
    const p = await makeUser('PROVIDER');
    const me = await makeUser('ORGANIZATION');
    const other = await makeUser('ORGANIZATION');
    const old = await rescue(p, me, 5);
    await rescue(p, me, 3);
    await rescue(p, other, 6);
    // The first one happened two months ago.
    await prisma.reservation.update({ where: { id: old }, data: { collectedAt: new Date(now().getTime() - 62 * 24 * 3600e3) } });
    const res = await as(me).get('/me/impact');
    expect(res.status).toBe(200);
    expect(res.body.thisMonth.meals).toBe(3);
    expect(res.body.allTime.meals).toBe(8);
  });

  it('a provider sees portions collected from their listings', async () => {
    const p = await makeUser('PROVIDER');
    const p2 = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    await rescue(p, org, 4);
    await rescue(p2, org, 2);
    expect((await as(p).get('/me/impact')).body.allTime.meals).toBe(4);
  });

  it('a volunteer sees the deliveries they made', async () => {
    const p = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    const v = await makeUser('VOLUNTEER');
    const v2 = await makeUser('VOLUNTEER');
    await rescue(p, org, 5, v);
    await rescue(p, org, 2, v2);
    await rescue(p, org, 3);
    expect((await as(v).get('/me/impact')).body.allTime.meals).toBe(5);
  });

  it('an admin gets 403', async () => {
    const admin = await makeUser('ADMIN');
    expect((await as(admin).get('/me/impact')).status).toBe(403);
  });
});
