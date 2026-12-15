import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, makeUser, makeListing } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { now, resetClock } from '../src/lib/clock.js';
import { ensureFreshDemo } from '../src/lib/demoFresh.js';

const liveCount = () => prisma.foodListing.count({ where: { status: 'ACTIVE', deadline: { gt: now() } } });

describe('fresh demo on start (#13)', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });

  it('reseeds when no active listing has a future deadline', async () => {
    expect(await ensureFreshDemo()).toBe(true);
    expect(await liveCount()).toBeGreaterThan(0);
  });

  it('leaves data alone when a live listing exists', async () => {
    const p = await makeUser('PROVIDER');
    await makeListing(p, { deadlineMinutes: 60 });
    expect(await ensureFreshDemo()).toBe(false);
    expect(await prisma.foodListing.count()).toBe(1);
  });
});
