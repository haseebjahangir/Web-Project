// Leaderboard and badges (#14). Businesses and organizations are ranked by meals;
// volunteers by deliveries, shown as "Volunteer #n" unless they choose to show their
// first name; people collecting for themselves are never ranked.
import { describe, it, expect, beforeEach } from 'vitest';
import { badgesFor } from '@foodloop/shared/badges';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

const earned = (list) => list.filter((b) => b.earned).map((b) => b.id);

describe('badge rules', () => {
  it('nothing yet earns nothing, and each badge says what it takes', () => {
    const list = badgesFor({ role: 'RECIPIENT', meals: 0, count: 0, days: 0 });
    expect(earned(list)).toEqual([]);
    expect(list.every((b) => b.label && b.description)).toBe(true);
  });

  it('meal milestones at 1 rescue, 10, 100 and 1000 meals, and a 7-day streak', () => {
    expect(earned(badgesFor({ role: 'RECIPIENT', meals: 1, count: 1, days: 1 }))).toEqual(['FIRST_RESCUE']);
    expect(earned(badgesFor({ role: 'ORGANIZATION', meals: 120, count: 9, days: 7 }))).toEqual(['FIRST_RESCUE', 'MEALS_10', 'MEALS_100', 'DAYS_7']);
    expect(earned(badgesFor({ role: 'PROVIDER', meals: 1000, count: 50, days: 3 }))).toEqual(['FIRST_RESCUE', 'MEALS_10', 'MEALS_100', 'MEALS_1000']);
  });

  it('volunteers count deliveries; businesses earn Top rated at 4.5+ from 5+ ratings', () => {
    expect(earned(badgesFor({ role: 'VOLUNTEER', meals: 12, count: 10, days: 2 }))).toEqual(['FIRST_DELIVERY', 'MEALS_10', 'DELIVERIES_10']);
    expect(earned(badgesFor({ role: 'PROVIDER', meals: 5, count: 5, days: 1, rating: { average: 4.6, count: 5 } }))).toContain('TOP_RATED');
    expect(earned(badgesFor({ role: 'PROVIDER', meals: 5, count: 5, days: 1, rating: { average: 4.6, count: 4 } }))).not.toContain('TOP_RATED');
  });
});

describe('leaderboard', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });

  async function collected(user, listing, qty, volunteer) {
    const r = await confirmed(user, listing.id, qty, Boolean(volunteer));
    if (volunteer) {
      const task = await prisma.collectionTask.findFirst({ where: { reservationId: r.id } });
      await prisma.collectionTask.update({ where: { id: task.id }, data: { volunteerId: volunteer.volunteer.id, status: 'DELIVERED' } });
    }
    await prisma.reservation.update({ where: { id: r.id }, data: { status: 'COLLECTED', collectedAt: now() } });
  }

  it('ranks businesses and organizations by meals, never individual recipients', async () => {
    const [p1, p2] = [await makeUser('PROVIDER'), await makeUser('PROVIDER')];
    const [l1, l2] = [await makeListing(p1, { quantity: 30 }), await makeListing(p2, { quantity: 30 })];
    const org = await makeUser('ORGANIZATION');
    const person = await makeUser('RECIPIENT');
    await collected(org, l1, 6);
    await collected(person, l2, 2);
    await collected(await makeUser('ORGANIZATION'), l2, 1);

    const res = await as(null).get('/leaderboard?period=month');
    expect(res.status).toBe(200);
    expect(res.body.providers.map((r) => [r.rank, r.name, r.meals])).toEqual([[1, p1.provider.businessName, 6], [2, p2.provider.businessName, 3]]);
    expect(res.body.organizations[0]).toMatchObject({ rank: 1, name: org.organization.name, meals: 6 });
    expect(JSON.stringify(res.body)).not.toContain(person.name);
    expect(JSON.stringify(res.body)).not.toContain(person.email);
  });

  it('a sector board ranks only those based in that sector, and says who tops it', async () => {
    const g9 = await makeUser('PROVIDER', { area: 'G-9' });
    const f7 = await makeUser('PROVIDER', { area: 'F-7' });
    const [l1, l2] = [await makeListing(g9, { quantity: 30 }), await makeListing(f7, { quantity: 30 })];
    const orgG9 = await makeUser('ORGANIZATION', { area: 'G-9' });
    const orgF7 = await makeUser('ORGANIZATION', { area: 'F-7' });
    const v = await makeUser('VOLUNTEER', { area: 'G-9' });
    await collected(orgF7, l1, 6, v); // F-7 organization collects from a G-9 business
    await collected(orgG9, l2, 4);

    const res = await as(null).get('/leaderboard?area=G-9');
    expect(res.status).toBe(200);
    expect(res.body.area).toBe('G-9');
    expect(res.body.providers.map((r) => r.name)).toEqual([g9.provider.businessName]);
    expect(res.body.organizations.map((r) => r.name)).toEqual([orgG9.organization.name]);
    expect(res.body.volunteers).toHaveLength(1);
    expect(res.body.areas).toEqual(expect.arrayContaining(['G-9', 'F-7']));
    expect((await as(null).get('/leaderboard?area=Nowhere')).status).toBe(422);
    expect((await as(null).get('/leaderboard')).body.area).toBeNull();
  });

  it('volunteers are anonymous unless they opt in to show their first name', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 30 });
    const org = await makeUser('ORGANIZATION');
    const v = await makeUser('VOLUNTEER');
    await prisma.user.update({ where: { id: v.id }, data: { name: 'Bilal Ahmed' } });
    await collected(org, l, 3, v);

    let res = await as(null).get('/leaderboard');
    expect(res.body.volunteers[0]).toMatchObject({ rank: 1, name: `Volunteer #${v.volunteer.id}`, deliveries: 1 });
    expect(JSON.stringify(res.body)).not.toContain('Bilal');

    expect((await as(v).patch('/me/leaderboard', { showFirstName: true })).status).toBe(200);
    res = await as(null).get('/leaderboard');
    expect(res.body.volunteers[0].name).toBe('Bilal');
    expect(JSON.stringify(res.body)).not.toContain('Ahmed');
    expect((await as(org).patch('/me/leaderboard', { showFirstName: true })).status).toBe(403);
  });

  it('/me/badges shows your badges from your own rescues', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 30 });
    const org = await makeUser('ORGANIZATION');
    await collected(org, l, 12);
    const res = await as(org).get('/me/badges');
    expect(res.status).toBe(200);
    expect(earned(res.body.badges)).toEqual(['FIRST_RESCUE', 'MEALS_10']);
    expect((await as(await makeUser('ADMIN')).get('/me/badges')).status).toBe(403);
  });
});
