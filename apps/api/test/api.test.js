// End-to-end API tests against a real PostgreSQL test database.
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app, as, resetDb, makeUser, makeListing, listingRow, balanced } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { advanceClock, resetClock, now, minutes } from '../src/lib/clock.js';
import { runAllJobs } from '../src/jobs/index.js';
import { zonedParts } from '../src/lib/time.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

const reserve = (u, id, quantity) => as(u).post(`/listings/${id}/reservations`, { quantity });

// Reserve, confirm, and return the reservation with its code.
async function confirmed(u, listingId, quantity, needsVolunteer = false) {
  const r = await reserve(u, listingId, quantity);
  expect(r.status).toBe(201);
  const c = await as(u).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer });
  expect(c.status).toBe(200);
  return c.body.reservation;
}

describe('authentication and roles (FR1, FR2, NFR3)', () => {
  it('registers a recipient and sets an httpOnly session cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Ali Raza', email: 'ali@test.pk', password: 'password123', role: 'RECIPIENT', area: 'G-9' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'RECIPIENT', displayName: 'Ali Raza', isVerified: true });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/fl_token=.*HttpOnly/);
  });

  it('register stores a pin inside Islamabad and rejects one outside', async () => {
    const base = { name: 'Sara Volunteer', password: 'password123', role: 'VOLUNTEER', area: 'F-7' };
    const ok = await request(app).post('/api/v1/auth/register').send({ ...base, email: 'v1@test.pk', lat: 33.721, lng: 73.057 });
    expect(ok.status).toBe(201);
    const v = await prisma.volunteer.findFirst({ where: { user: { email: 'v1@test.pk' } } });
    expect(v).toMatchObject({ lat: 33.721, lng: 73.057 });

    const bad = await request(app).post('/api/v1/auth/register').send({ ...base, email: 'v2@test.pk', lat: 40, lng: 73.05 });
    expect(bad.status).toBe(422);
    expect(bad.body.error.details).toHaveProperty('lat');
  });

  it('returns field messages for a provider without business details', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Ali', email: 'p@test.pk', password: 'password123', role: 'PROVIDER', area: 'G-9' });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toMatchObject({ businessName: expect.any(String), address: expect.any(String) });
  });

  it('does not let anyone register as admin', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Eve', email: 'e@test.pk', password: 'password123', role: 'ADMIN', area: 'G-9' });
    expect(res.status).toBe(422);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const u = await makeUser('RECIPIENT');
    const a = await request(app).post('/api/v1/auth/login').send({ email: u.email, password: 'wrong-password' });
    const b = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@test.pk', password: 'wrong-password' });
    expect(a.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('blocks a pending provider from posting until an admin approves', async () => {
    const p = await makeUser('PROVIDER', { verification: 'PENDING' });
    const admin = await makeUser('ADMIN');
    expect((await as(p).post('/listings', {})).status).toBe(403);
    const queue = await as(admin).get('/admin/verifications');
    expect(queue.body.items.map((u) => u.id)).toContain(p.id);
    expect((await as(admin).post(`/admin/verifications/${p.id}/approve`)).status).toBe(200);
    await makeListing(p);
  });

  it('enforces roles on the server', async () => {
    const r = await makeUser('RECIPIENT');
    expect((await as(r).get('/admin/stats')).status).toBe(403);
    expect((await as(r).post('/listings', {})).status).toBe(403);
    expect((await as(null).get('/me')).status).toBe(401);
  });
});

describe('overbooking prevention (Objective 2, NFR5)', () => {
  it('30 people racing for 10 portions: exactly 10 win', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10 });
    const people = await Promise.all(Array.from({ length: 30 }, () => makeUser('RECIPIENT')));
    const results = await Promise.all(people.map((u) => reserve(u, l.id, 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(20);
    const row = await listingRow(l.id);
    expect(row.quantityAvailable).toBe(0);
    expect(row.quantityReserved).toBe(10);
    expect(balanced(row)).toBe(true);
  });

  it('refuses a second active request from the same person', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 20 });
    const u = await makeUser('RECIPIENT');
    expect((await reserve(u, l.id, 1)).status).toBe(201);
    const again = await reserve(u, l.id, 1);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DUPLICATE');
  });

  it('caps one request to 30% of what is left and says the limit', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 20, deadlineMinutes: 120 });
    const u = await makeUser('RECIPIENT');
    const res = await reserve(u, l.id, 10);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'OVER_LIMIT', details: { max: 6 } });
  });

  it('rejects claims after the deadline using the server clock (FR8, NFR7)', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { deadlineMinutes: 20 });
    advanceClock(21);
    const res = await reserve(await makeUser('RECIPIENT'), l.id, 1);
    expect(res.status).toBe(410);
  });
});

describe('donations: organizations first, fair share after (DECISIONS D-1)', () => {
  it('keeps individuals out of the priority window and queues organizations', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { mode: 'DONATION', quantity: 20, deadlineMinutes: 240 });
    const person = await makeUser('RECIPIENT');
    const detail = await as(person).get(`/listings/${l.id}`);
    expect(detail.body.viewer).toMatchObject({ canReserve: false, phase: 'PRIORITY' });
    expect((await reserve(person, l.id, 1)).body.error.code).toBe('NOT_ALLOWED');

    const org = await makeUser('ORGANIZATION');
    const q = await reserve(org, l.id, 10);
    expect(q.status).toBe(202);
    expect(q.body.reservation.status).toBe('QUEUED');
    expect((await listingRow(l.id)).quantityAvailable).toBe(20); // nothing taken until allocation
  });

  it('allocates the queue by score, not by who was fastest', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const l = await makeListing(p, { mode: 'DONATION', quantity: 30, deadlineMinutes: 240 });
    // Asked first, but far away and already well served this week.
    const fast = await makeUser('ORGANIZATION', { area: 'I-8', capacity: 10 });
    const slow = await makeUser('ORGANIZATION', { area: 'G-9', capacity: 50 });
    expect((await reserve(fast, l.id, 18)).status).toBe(202);
    expect((await reserve(slow, l.id, 18)).status).toBe(202);

    advanceClock(61);
    await runAllJobs();
    const [a, b] = await Promise.all([fast, slow].map((u) => prisma.reservation.findFirst({ where: { requesterId: u.id } })));
    expect(b).toMatchObject({ status: 'HELD', quantity: 18 });
    expect(a).toMatchObject({ status: 'HELD', quantity: 12 }); // partly filled
    expect(b.score).toBeGreaterThan(a.score);
    const row = await listingRow(l.id);
    expect(row).toMatchObject({ quantityAvailable: 0, quantityReserved: 30, windowClosed: true });
  });

  it('limits individuals to 3 free portions a day across all donations', async () => {
    const p = await makeUser('PROVIDER');
    const a = await makeListing(p, { mode: 'DONATION', quantity: 20, deadlineMinutes: 200 });
    const b = await makeListing(p, { mode: 'DONATION', quantity: 20, deadlineMinutes: 200 });
    advanceClock(51); // past both priority windows
    const u = await makeUser('RECIPIENT');
    expect((await reserve(u, a.id, 2)).status).toBe(201);
    const over = await reserve(u, b.id, 2);
    expect(over.status).toBe(409);
    expect(over.body.error.details.max).toBe(1);
    expect((await reserve(u, b.id, 1)).status).toBe(201);
    const mine = await as(u).get('/me/reservations');
    expect(mine.body.donationPortionsToday).toBe(3);
  });
});

describe('holds, expiry and no-shows (FR5, FR8)', () => {
  it('releases an unconfirmed hold after 15 minutes', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 60 });
    const u = await makeUser('RECIPIENT');
    await reserve(u, l.id, 3);
    advanceClock(16);
    await runAllJobs();
    expect((await prisma.reservation.findFirst({ where: { requesterId: u.id } })).status).toBe('EXPIRED');
    expect((await listingRow(l.id)).quantityAvailable).toBe(10);
  });

  it('expires the listing and records unclaimed food as expired', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 20 });
    advanceClock(21);
    await runAllJobs();
    const row = await listingRow(l.id);
    expect(row).toMatchObject({ status: 'EXPIRED', quantityExpired: 10, quantityAvailable: 0 });
  });

  it('blocks reserving for 7 days after 3 no-shows, until an admin clears them', async () => {
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    for (let i = 0; i < 3; i += 1) {
      const l = await makeListing(p, { quantity: 10, deadlineMinutes: 20 });
      await confirmed(u, l.id, 1);
      advanceClock(51);
      await runAllJobs();
    }
    const me = await prisma.user.findUnique({ where: { id: u.id } });
    expect(me.blockedUntil.getTime()).toBeGreaterThan(now().getTime() + minutes(60 * 24 * 6));

    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 60 });
    const refused = await reserve(u, l.id, 1);
    expect(refused.body.error.code).toBe('NOT_ALLOWED');

    const admin = await makeUser('ADMIN');
    const users = await as(admin).get('/admin/users');
    expect(users.body.items.find((x) => x.id === u.id)).toMatchObject({ strikeCount: 3, isBlocked: true });
    await as(admin).patch(`/admin/users/${u.id}`, { clearStrikes: true });
    expect((await reserve(u, l.id, 1)).status).toBe(201);
  });
});

describe('collection and handover (FR6, FR7)', () => {
  it('runs the volunteer flow and completes only when both sides confirm', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const org = await makeUser('ORGANIZATION');
    const vol = await makeUser('VOLUNTEER');
    const r = await confirmed(org, l.id, 5, true);
    expect(r.code).toMatch(/^\d{6}$/);

    const open = await as(vol).get('/tasks');
    expect(open.body.items).toHaveLength(1);
    expect(open.body.items[0].reservation.code).toBeNull(); // hidden until accepted
    const task = open.body.items[0];
    const accepted = await as(vol).post(`/tasks/${task.id}/accept`);
    expect(accepted.body.task.reservation.code).toBe(r.code);
    const mine = await as(vol).get('/me/tasks');
    expect(mine.status).toBe(200);
    expect(mine.body.items.map((t) => t.id)).toEqual([task.id]);
    expect((await as(await makeUser('VOLUNTEER')).post(`/tasks/${task.id}/accept`)).status).toBe(409);

    // Delivering before the provider checks the code is refused.
    expect((await as(vol).post(`/tasks/${task.id}/status`, { status: 'DELIVERED' })).status).toBe(409);
    const wrong = await as(p).post(`/reservations/${r.id}/verify-code`, { code: '000000' });
    expect(wrong.status).toBe(422);
    expect((await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code })).body.reservation.providerConfirmed).toBe(true);
    expect((await as(vol).post(`/tasks/${task.id}/status`, { status: 'DELIVERED' })).status).toBe(200);

    expect((await prisma.reservation.findUnique({ where: { id: r.id } })).status).toBe('CONFIRMED');
    const done = await as(org).post(`/reservations/${r.id}/received`);
    expect(done.body.reservation.status).toBe('COLLECTED');
    const row = await listingRow(l.id);
    expect(row).toMatchObject({ quantityCollected: 5, quantityReserved: 0 });
    expect(balanced(row)).toBe(true);
  });

  it('locks the handover after 5 wrong codes and hides codes from providers', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const r = await confirmed(await makeUser('RECIPIENT'), l.id, 1);
    const list = await as(p).get(`/provider/listings/${l.id}/reservations`);
    expect(list.body.items[0].code).toBeNull();
    for (let i = 0; i < 5; i += 1) await as(p).post(`/reservations/${r.id}/verify-code`, { code: '111111' });
    expect((await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code })).status).toBe(423);
  });

  it('does not let another provider verify the code', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const r = await confirmed(await makeUser('RECIPIENT'), l.id, 1);
    expect((await as(await makeUser('PROVIDER')).post(`/reservations/${r.id}/verify-code`, { code: r.code })).status).toBe(403);
  });
});

describe('providers do not have to babysit inventory', () => {
  it('posts a draft from a template once a day; it is private until published', async () => {
    const p = await makeUser('PROVIDER');
    const local = zonedParts(now(), 'Asia/Karachi');
    const earlier = new Date(now().getTime() - minutes(1));
    const t = zonedParts(earlier, 'Asia/Karachi').time;
    const tpl = await as(p).post('/provider/templates', { title: 'Evening bread', category: 'Bakery', quantity: 15, postAt: t, pickupMinutes: 90, days: [local.weekday] });
    expect(tpl.status).toBe(201);

    await runAllJobs();
    await runAllJobs();
    const drafts = await prisma.foodListing.findMany({ where: { status: 'DRAFT' } });
    expect(drafts).toHaveLength(1);

    const stranger = await makeUser('RECIPIENT');
    expect((await as(stranger).get(`/listings/${drafts[0].id}`)).status).toBe(404);
    expect((await as(stranger).get('/listings')).body.items).toHaveLength(0);

    expect((await as(p).post(`/listings/${drafts[0].id}/publish`)).body.listing.status).toBe('ACTIVE');
    expect((await as(stranger).get('/listings')).body.items).toHaveLength(1);
  });

  it('lets unconfirmed drafts lapse at their deadline', async () => {
    const p = await makeUser('PROVIDER');
    const tpl = await as(p).post('/provider/templates', { title: 'Evening bread', quantity: 15, postAt: '22:00', pickupMinutes: 60, days: [1] });
    const draft = await as(p).post(`/provider/templates/${tpl.body.template.id}/run`);
    expect(draft.body.listing.status).toBe('DRAFT');
    advanceClock(61);
    await runAllJobs();
    expect((await listingRow(draft.body.listing.id)).status).toBe('REMOVED');
  });

  it('"Post again" copies a listing as a draft', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 12, title: 'Kheer cups' });
    const copy = await as(p).post(`/listings/${l.id}/repost`);
    expect(copy.status).toBe(201);
    expect(copy.body.listing).toMatchObject({ status: 'DRAFT', title: 'Kheer cups', quantityTotal: 12, mode: 'RESCUE_DEAL', price: 50 });
  });

  it('lowers quantity to "only N left" but never below what is reserved', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    await reserve(await makeUser('RECIPIENT'), l.id, 3);
    expect((await as(p).patch(`/listings/${l.id}`, { quantityTotal: 2 })).status).toBe(422);
    const ok = await as(p).patch(`/listings/${l.id}`, { quantityTotal: 5 });
    expect(ok.body.listing).toMatchObject({ quantityTotal: 5, quantityAvailable: 2, quantityReserved: 3 });
  });

  it('pauses a ghost listing after two people who tried to collect report it', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const report = { type: 'NOT_AVAILABLE', description: 'Nothing was at the counter when I arrived.' };
    // A report from someone without a reservation does not count.
    await as(await makeUser('RECIPIENT')).post(`/listings/${l.id}/reports`, report);
    for (let i = 0; i < 2; i += 1) {
      const u = await makeUser('RECIPIENT');
      await reserve(u, l.id, 1);
      expect((await as(u).post(`/listings/${l.id}/reports`, report)).status).toBe(201);
    }
    expect((await listingRow(l.id)).status).toBe('PAUSED');
  });
});

describe('admin (FR9, FR10)', () => {
  it('removing a reported listing cancels its reservations', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const u = await makeUser('RECIPIENT');
    await confirmed(u, l.id, 2);
    await as(u).post(`/listings/${l.id}/reports`, { type: 'SPOILED', description: 'The food smelled off at pickup.' });
    const admin = await makeUser('ADMIN');
    const reports = await as(admin).get('/admin/reports');
    expect(reports.body.items[0].listing.title).toBe('Fresh naan');
    await as(admin).post(`/admin/reports/${reports.body.items[0].id}/resolve`, { action: 'LISTING_REMOVED' });
    expect((await listingRow(l.id)).status).toBe('REMOVED');
    expect((await prisma.reservation.findFirst({ where: { requesterId: u.id } })).status).toBe('CANCELLED');
  });

  it('summarises listed, collected and expired food', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 30 });
    const u = await makeUser('RECIPIENT');
    const r = await confirmed(u, l.id, 3);
    await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code });
    await as(u).post(`/reservations/${r.id}/received`);
    advanceClock(31);
    await runAllJobs();
    const stats = await as(await makeUser('ADMIN')).get('/admin/stats');
    expect(stats.body.totals).toMatchObject({ listed: 10, collected: 3, expired: 7 });
    expect(stats.body.totals.rescueRate).toBeCloseTo(0.3);
    expect(stats.body.days).toHaveLength(14);
    const impact = await as(p).get('/provider/impact');
    expect(impact.body).toMatchObject({ listed: 10, collected: 3, recipients: 1 });
  });
});
