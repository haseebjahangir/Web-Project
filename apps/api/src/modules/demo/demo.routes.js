// Demo controls for the viva: move the server clock forward so expiry,
// no-shows and the priority window can be shown live. Development only.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, advanceClock, clockOffsetMinutes } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { forbidden } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { optionalAuth } from '../../middleware/auth.js';
import { config } from '../../config.js';
import { runAllJobs } from '../../jobs/index.js';
import { startLiveNight, stopLiveNight, waitForLiveNight, liveNightStatus } from './liveNight.js';

export const demoRouter = Router();

demoRouter.use('/demo', (_req, _res, next) => {
  if (!config.demoMode) throw forbidden('Demo controls are turned off on this site.');
  next();
});

demoRouter.post('/demo/skip', optionalAuth, validate({ body: z.object({ minutes: z.coerce.number().int().min(1).max(60 * 48) }) }), async (req, res) => {
  advanceClock(req.valid.body.minutes);
  const jobs = await runAllJobs();
  await audit(null, { actorId: req.user?.id ?? null, action: 'DEMO_CLOCK_MOVED', entity: 'System', entityId: 0, details: { offsetMinutes: clockOffsetMinutes() } });
  res.json({ now: clockNow().toISOString(), jobs });
});

// Re-seeding takes a few seconds and resets the clock, so the demo can start over.
demoRouter.post('/demo/reset', async (_req, res) => {
  const { seed } = await import('../../../prisma/seed.js');
  await seed(prisma);
  res.json({ ok: true });
});

// Live Night: a scripted evening played through the real services (#5).
demoRouter.get('/demo/live-night', (_req, res) => res.json(liveNightStatus()));

demoRouter.post('/demo/live-night/start', validate({ body: z.object({ speed: z.coerce.number().min(1).max(1000).default(1) }) }), async (req, res) => {
  await startLiveNight({ speed: req.valid.body.speed });
  res.status(202).json(liveNightStatus());
});

demoRouter.post('/demo/live-night/stop', async (_req, res) => {
  stopLiveNight();
  await waitForLiveNight(); // answer once it has really stopped, so the Demo panel shows it
  res.json(liveNightStatus());
});
