// Live Night (#5): a scripted evening that drives the real services.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { as, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { resetClock } from '../src/lib/clock.js';
import { subscribe } from '../src/lib/events.js';
import { seed } from '../prisma/seed.js';
import { startLiveNight, stopLiveNight, liveNightStatus, waitForLiveNight } from '../src/modules/demo/liveNight.js';

const FAST = 1000; // every wait divided by 1000

beforeEach(async () => {
  resetClock();
  await resetDb();
});
afterEach(async () => {
  stopLiveNight();
  await waitForLiveNight();
});

const listingByTitle = (title) => prisma.foodListing.findFirst({ where: { title }, orderBy: { id: 'desc' } });

describe('seed for Live Night', () => {
  it('seed({ tonight: false }) leaves no active listings but keeps history', async () => {
    await seed(prisma, { tonight: false });
    expect(await prisma.foodListing.count({ where: { status: 'ACTIVE' } })).toBe(0);
    expect(await prisma.reservation.count({ where: { status: 'COLLECTED' } })).toBeGreaterThan(0);
  });
});

describe('Live Night', () => {
  it('plays a whole evening through the real services', async () => {
    const steps = [];
    const off = subscribe((e) => { if (e.type === 'livenight.step') steps.push(e.data); });
    await startLiveNight({ speed: FAST });
    await waitForLiveNight();
    off();

    expect(liveNightStatus().running).toBe(false);
    // Maps empty first, so the old pins don't sit there while it re-seeds.
    expect(steps[0]).toMatchObject({ index: 0, clearing: true });
    expect(steps.at(-1)).toMatchObject({ label: "That's one night in Islamabad.", index: steps.at(-1).total });

    const biryani = await listingByTitle('Chicken biryani');
    const shares = await prisma.reservation.findMany({ where: { listingId: biryani.id }, include: { requester: true } });
    expect(shares).toHaveLength(2);
    expect(shares.every((r) => r.scoreParts)).toBe(true);
    expect(shares.every((r) => r.status === 'COLLECTED')).toBe(true);

    const task = await prisma.collectionTask.findFirst({ where: { reservation: { listingId: biryani.id } } });
    expect(task.status).toBe('DELIVERED');
    expect((await listingByTitle('Daal chawal')).status).toBe('EXPIRED');

    const impact = await as(null).get('/impact');
    expect(impact.body.tonight.meals).toBeGreaterThan(0);
  });

  it('refuses a second start while one is playing', async () => {
    await startLiveNight({ speed: FAST });
    await expect(startLiveNight({ speed: FAST })).rejects.toMatchObject({ status: 409, code: 'LIVE_NIGHT_RUNNING' });
  });

  it('stop ends the run before the last beat', async () => {
    const steps = [];
    const off = subscribe((e) => { if (e.type === 'livenight.step') steps.push(e.data); });
    await startLiveNight({ speed: 10 });
    stopLiveNight();
    await waitForLiveNight();
    off();
    expect(liveNightStatus().running).toBe(false);
    expect(steps.some((s) => s.label === "That's one night in Islamabad.")).toBe(false);
  });

  it('the map snapshot says whether Live Night is playing, so a reloaded map can drop a stale caption', async () => {
    await seed(prisma);
    expect((await as(null).get('/map')).body.liveNightRunning).toBe(false);
    await startLiveNight({ speed: 10 });
    expect((await as(null).get('/map')).body.liveNightRunning).toBe(true);
    stopLiveNight();
    await waitForLiveNight();
    expect((await as(null).get('/map')).body.liveNightRunning).toBe(false);
  });

  it('stop tells every map it has stopped, and the stop route answers once it has', async () => {
    const steps = [];
    const off = subscribe((e) => { if (e.type === 'livenight.step') steps.push(e.data); });
    await as(null).post('/demo/live-night/start', { speed: 10 });
    const res = await as(null).post('/demo/live-night/stop');
    off();
    expect(res.body.running).toBe(false);
    expect(steps.at(-1)).toMatchObject({ stopped: true });
  });

  it('captions never name an individual person, only organizations and businesses', async () => {
    const labels = [];
    const off = subscribe((e) => { if (e.type === 'livenight.step') labels.push(e.data.label); });
    await startLiveNight({ speed: FAST });
    await waitForLiveNight();
    off();
    expect(labels.length).toBeGreaterThan(10);
    for (const l of labels) expect(l).not.toMatch(/Ayesha|Ahmad|\bhis\b|\bher\b|\bshe\b|\bhe\b/i);
  });

  it('is controlled through the demo routes', async () => {
    const start = await as(null).post('/demo/live-night/start', { speed: FAST });
    expect(start.status).toBe(202);
    const again = await as(null).post('/demo/live-night/start', { speed: FAST });
    expect(again.status).toBe(409);
    expect((await as(null).get('/demo/live-night')).body).toMatchObject({ running: true, total: expect.any(Number) });
    expect((await as(null).post('/demo/live-night/stop')).status).toBe(200);
  });
});
