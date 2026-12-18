import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { providerImpact } from './analytics.service.js';
import { platformImpact, personalImpact, impactReport } from './impact.service.js';

export const analyticsRouter = Router();

analyticsRouter.get('/provider/impact', requireAuth, requireRole('PROVIDER'), async (req, res) => {
  res.json(req.user.provider ? await providerImpact(req.user.provider.id) : { listed: 0, collected: 0, expired: 0, listings: 0, recipients: 0 });
});

// Public impact counter: tonight and all time.
analyticsRouter.get('/impact', async (_req, res) => {
  res.json(await platformImpact());
});

// Your own rescues (#11): this month in Islamabad, and all time.
analyticsRouter.get('/me/impact', requireAuth, async (req, res) => {
  res.json(await personalImpact(req.user));
});

// Printable impact report (#13): providers and organizations.
analyticsRouter.get('/me/report', requireAuth, async (req, res) => {
  res.json(await impactReport(req.user));
});
