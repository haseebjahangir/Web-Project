// Status (#20): is FoodLoop healthy? Public and cheap, so Render's health check and
// the /status page can poll it. Reveals counts and timings only.
import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { liveConnectionCount } from '../live/live.routes.js';
import { lastJobRun } from '../../jobs/index.js';

export const statusRouter = Router();
const startedAt = new Date();

statusRouter.get('/status', async (_req, res) => {
  const t0 = performance.now();
  let database = { ok: true, latencyMs: null };
  let errors24h = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
    database.latencyMs = Math.round((performance.now() - t0) * 10) / 10;
    errors24h = await prisma.errorLog.count({ where: { at: { gte: new Date(Date.now() - 86_400_000) } } });
  } catch {
    database = { ok: false, latencyMs: null };
  }
  const jobs = lastJobRun();
  res.status(database.ok ? 200 : 503).json({
    ok: database.ok,
    time: new Date().toISOString(),
    api: { up: true, startedAt: startedAt.toISOString(), uptimeSeconds: Math.round(process.uptime()) },
    database,
    live: { connections: liveConnectionCount() },
    jobs: { lastRunAt: jobs.at?.toISOString() ?? null, ok: jobs.ok },
    errors24h,
  });
});

statusRouter.get('/admin/errors', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  const errors = await prisma.errorLog.findMany({ orderBy: { id: 'desc' }, take: 50 });
  res.json({ errors });
});
