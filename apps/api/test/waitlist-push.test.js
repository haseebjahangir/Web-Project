// Waitlist alerts also reach the phone (after the notice is saved, by the jobs), and
// returned portions are never announced twice or lost while a listing is paused.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';
import { pushWaitlistNotices } from '../src/jobs/index.js';
import { tellNextWaiter } from '../src/modules/allocation/reservation.service.js';

const sent = [];
vi.mock('../src/lib/push.js', () => ({
  pushEnabled: () => true,
  publicKey: () => 'test-public-key',
  sendPush: vi.fn(async (sub, payload) => { sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) }); return 'sent'; }),
}));

beforeEach(async () => {
  resetClock();
  await resetDb();
  sent.length = 0;
});

const told = (u) => prisma.notification.count({ where: { userId: u.id, type: 'waitlist.available' } });

async function soldOutWithWaiter() {
  const p = await makeUser('PROVIDER');
  const l = await makeListing(p, { quantity: 1 });
  const holder = await makeUser('RECIPIENT');
  const r = await confirmed(holder, l.id, 1);
  const waiter = await makeUser('RECIPIENT');
  await as(waiter).post(`/listings/${l.id}/waitlist`);
  return { p, l, holder, r, waiter };
}

describe('waitlist phone alerts', () => {
  it('a waiter who allowed alerts gets one push, once', async () => {
    const { l, holder, r, waiter } = await soldOutWithWaiter();
    await as(waiter).post('/me/push', { endpoint: 'https://push.example/w', keys: { p256dh: 'BPkw', auth: 'auw' } });
    await as(holder).post(`/reservations/${r.id}/cancel`);
    expect(await pushWaitlistNotices()).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ endpoint: 'https://push.example/w', payload: { url: `/listings/${l.id}` } });
    expect(sent[0].payload.body).toMatch(/back on/);
    expect(await pushWaitlistNotices()).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('the same waiter is never claimed twice by two returns at once', async () => {
    const { l, waiter } = await soldOutWithWaiter();
    await prisma.foodListing.update({ where: { id: l.id }, data: { quantityAvailable: 1, quantityReserved: 0 } });
    await Promise.all([
      prisma.$transaction((tx) => tellNextWaiter(tx, l.id, now())),
      prisma.$transaction((tx) => tellNextWaiter(tx, l.id, now())),
    ]);
    expect(await told(waiter)).toBe(1);
  });

  it('portions returned while paused are announced when the provider resumes', async () => {
    const { p, l, holder, r, waiter } = await soldOutWithWaiter();
    await prisma.foodListing.update({ where: { id: l.id }, data: { status: 'PAUSED' } });
    await as(holder).post(`/reservations/${r.id}/cancel`);
    expect(await told(waiter)).toBe(0);
    expect((await as(p).post(`/listings/${l.id}/resume`)).status).toBe(200);
    expect(await told(waiter)).toBe(1);
  });
});
