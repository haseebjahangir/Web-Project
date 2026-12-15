// The demo history should look like a platform that mostly works (#14).
import { it, expect } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { seed } from '../prisma/seed.js';
import { platformStats } from '../src/modules/analytics/analytics.service.js';

it('seed history has a rescue rate between 0.85 and 0.95', async () => {
  await seed(prisma);
  const { totals } = await platformStats();
  expect(totals.rescueRate).toBeGreaterThanOrEqual(0.85);
  expect(totals.rescueRate).toBeLessThanOrEqual(0.95);
}, 30000);
