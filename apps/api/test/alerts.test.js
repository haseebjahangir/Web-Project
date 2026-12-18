// Follow a provider or a category, or opt in to food nearby: a new listing alerts you
// in the app and, if you allowed it, on your phone (Web Push).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { app, resetDb, makeUser, makeListing, as } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

const sent = [];
vi.mock('../src/lib/push.js', () => ({
  pushEnabled: () => true,
  publicKey: () => 'test-public-key',
  sendPush: vi.fn(async (sub, payload) => { sent.push({ endpoint: sub.endpoint, payload }); return 'sent'; }),
}));

beforeEach(async () => {
  resetClock();
  await resetDb();
  sent.length = 0;
});

const alertsFor = (userId) => prisma.notification.findMany({ where: { userId, type: 'listing.alert' } });
const sub = (n) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: 'BPk' + n, auth: 'au' + n } });

describe('follows', () => {
  it('a recipient follows a provider and a category, and lists them', async () => {
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    expect((await as(u).post('/me/follows', { providerId: p.id })).status).toBe(201);
    expect((await as(u).post('/me/follows', { category: 'Bakery' })).status).toBe(201);
    expect((await as(u).post('/me/follows', { providerId: p.id })).status).toBe(201); // twice is fine
    const res = await as(u).get('/me/follows');
    expect(res.body.providers).toEqual([{ id: p.id, name: p.provider.businessName }]);
    expect(res.body.categories).toEqual(['Bakery']);
    expect((await as(u).del(`/me/follows?category=Bakery`)).status).toBe(204);
    expect((await as(u).get('/me/follows')).body.categories).toEqual([]);
  });

  it('refuses a follow of someone who is not a provider, and providers cannot follow', async () => {
    const other = await makeUser('RECIPIENT');
    const u = await makeUser('RECIPIENT');
    expect((await as(u).post('/me/follows', { providerId: other.id })).status).toBe(404);
    expect((await as(u).post('/me/follows', {})).status).toBe(422);
    const p = await makeUser('PROVIDER');
    expect((await as(p).post('/me/follows', { category: 'Bakery' })).status).toBe(403);
  });
});

describe('alerts when food is posted', () => {
  it('alerts followers of the provider and of the category, in the app and by push', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const fan = await makeUser('RECIPIENT', { area: 'F-7' });
    const bread = await makeUser('RECIPIENT', { area: 'F-7' });
    await as(fan).post('/me/follows', { providerId: p.id });
    await as(fan).post('/me/push', sub(1));
    await as(bread).post('/me/follows', { category: 'Bakery' });
    const l = await makeListing(p, { title: 'Fresh naan', category: 'Bakery' });
    expect(await alertsFor(fan.id)).toHaveLength(1);
    expect((await alertsFor(fan.id))[0]).toMatchObject({ link: `/listings/${l.id}` });
    expect(await alertsFor(bread.id)).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].endpoint).toBe('https://push.example/1');
    expect(JSON.parse(sent[0].payload)).toMatchObject({ title: expect.stringContaining('Fresh naan'), url: `/listings/${l.id}` });
  });

  it('alerts people within 3 km who opted in, not those further away or not opted in', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const near = await makeUser('RECIPIENT', { area: 'G-9' });
    const far = await makeUser('RECIPIENT', { area: 'F-7' }); // ~4 km
    const quiet = await makeUser('RECIPIENT', { area: 'G-9' });
    for (const u of [near, far]) expect((await as(u).patch('/me/alerts', { nearby: true })).status).toBe(200);
    await makeListing(p);
    expect(await alertsFor(near.id)).toHaveLength(1);
    expect((await alertsFor(near.id))[0].message).toMatch(/km away|nearby/);
    expect(await alertsFor(far.id)).toHaveLength(0);
    expect(await alertsFor(quiet.id)).toHaveLength(0);
  });

  it('one alert per person even when they match twice, and never to blocked or suspended users', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const both = await makeUser('RECIPIENT', { area: 'G-9' });
    await as(both).post('/me/follows', { providerId: p.id });
    await as(both).patch('/me/alerts', { nearby: true });
    const blocked = await makeUser('RECIPIENT');
    await as(blocked).post('/me/follows', { providerId: p.id });
    await as(blocked).post('/me/push', sub(2));
    await prisma.user.update({ where: { id: blocked.id }, data: { blockedUntil: new Date(now().getTime() + 86_400_000) } });
    const suspended = await makeUser('RECIPIENT');
    await as(suspended).post('/me/follows', { providerId: p.id });
    await prisma.user.update({ where: { id: suspended.id }, data: { status: 'SUSPENDED' } });
    await makeListing(p);
    expect(await alertsFor(both.id)).toHaveLength(1);
    expect(await alertsFor(blocked.id)).toHaveLength(0);
    expect(await alertsFor(suspended.id)).toHaveLength(0);
    expect(sent.map((s) => s.endpoint)).not.toContain('https://push.example/2');
  });

  it('organizations already told about a donation get no second alert for it', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const org = await makeUser('ORGANIZATION', { area: 'G-9' });
    await as(org).post('/me/follows', { providerId: p.id });
    await makeListing(p, { mode: 'DONATION' });
    expect(await alertsFor(org.id)).toHaveLength(0);
    expect(await prisma.notification.count({ where: { userId: org.id, type: 'listing.new' } })).toBe(1);
  });
});

describe('push subscriptions', () => {
  it('serves the public key, and a subscription moves to whoever signs in on that browser', async () => {
    expect((await as(null).get('/push/key')).body).toEqual({ publicKey: 'test-public-key' });
    const a = await makeUser('RECIPIENT');
    const b = await makeUser('RECIPIENT');
    expect((await as(a).post('/me/push', sub(3))).status).toBe(201);
    expect((await as(b).post('/me/push', sub(3))).status).toBe(201);
    const rows = await prisma.pushSubscription.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(b.id);
  });

  it('unsubscribing (as on log out) stops pushes to that browser', async () => {
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    await as(u).post('/me/follows', { providerId: p.id });
    await as(u).post('/me/push', sub(4));
    expect((await as(u).del(`/me/push?endpoint=${encodeURIComponent('https://push.example/4')}`)).status).toBe(204);
    await makeListing(p);
    expect(sent).toHaveLength(0);
    expect(await alertsFor(u.id)).toHaveLength(1); // the in-app alert still arrives
  });

  it('a subscription the push service says is gone is deleted', async () => {
    const { sendPush } = await import('../src/lib/push.js');
    sendPush.mockImplementationOnce(async () => 'gone');
    const p = await makeUser('PROVIDER');
    const u = await makeUser('RECIPIENT');
    await as(u).post('/me/follows', { providerId: p.id });
    await as(u).post('/me/push', sub(5));
    await makeListing(p);
    await new Promise((r) => setTimeout(r, 50));
    expect(await prisma.pushSubscription.count()).toBe(0);
  });
});
