import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { publicKey } from '../../lib/push.js';

export const alertRouter = Router();
const canFollow = [requireAuth, requireRole('RECIPIENT', 'ORGANIZATION')];

const followSchema = z.object({
  providerId: z.coerce.number().int().positive().optional(),
  category: z.string().trim().min(1).max(60).optional(),
}).refine((f) => Boolean(f.providerId) !== Boolean(f.category), { message: 'Follow either a provider or a category.' });

// Only recipients and organizations reserve food, so only they follow (403 for others).
alertRouter.use('/me/follows', requireAuth, (req, _res, next) => {
  if (!['RECIPIENT', 'ORGANIZATION'].includes(req.user.role)) throw forbidden('Only people collecting food can follow providers.');
  next();
});

alertRouter.get('/me/follows', ...canFollow, async (req, res) => {
  const rows = await prisma.follow.findMany({ where: { userId: req.user.id }, include: { provider: { include: { provider: true } } }, orderBy: { createdAt: 'asc' } });
  res.json({
    providers: rows.filter((r) => r.providerUserId).map((r) => ({ id: r.providerUserId, name: r.provider.provider?.businessName ?? r.provider.name })),
    categories: rows.filter((r) => r.category).map((r) => r.category),
  });
});

alertRouter.post('/me/follows', ...canFollow, validate({ body: followSchema }), async (req, res) => {
  const { providerId, category } = req.valid.body;
  if (providerId) {
    const p = await prisma.foodProvider.findUnique({ where: { userId: providerId } });
    if (!p) throw notFound('Provider');
    await prisma.follow.upsert({ where: { userId_providerUserId: { userId: req.user.id, providerUserId: providerId } }, update: {}, create: { userId: req.user.id, providerUserId: providerId } });
  } else {
    await prisma.follow.upsert({ where: { userId_category: { userId: req.user.id, category } }, update: {}, create: { userId: req.user.id, category } });
  }
  res.status(201).json({ ok: true });
});

alertRouter.delete('/me/follows', ...canFollow, validate({ query: followSchema }), async (req, res) => {
  const { providerId, category } = req.valid.query;
  await prisma.follow.deleteMany({ where: { userId: req.user.id, ...(providerId ? { providerUserId: providerId } : { category }) } });
  res.status(204).end();
});

alertRouter.patch('/me/alerts', ...canFollow, validate({ body: z.object({ nearby: z.boolean() }) }), async (req, res) => {
  const u = await prisma.user.update({ where: { id: req.user.id }, data: { alertsNearby: req.valid.body.nearby } });
  res.json({ nearby: u.alertsNearby });
});

alertRouter.get('/push/key', (_req, res) => res.json({ publicKey: publicKey() }));

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

// Any signed-in user may receive pushes on their browser (providers hear about reservations too).
alertRouter.post('/me/push', requireAuth, validate({ body: subscriptionSchema }), async (req, res) => {
  const { endpoint, keys } = req.valid.body;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: req.user.id, p256dh: keys.p256dh, auth: keys.auth },
    create: { userId: req.user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth },
  });
  res.status(201).json({ ok: true });
});

alertRouter.delete('/me/push', requireAuth, validate({ query: z.object({ endpoint: z.string().url().max(1000) }) }), async (req, res) => {
  await prisma.pushSubscription.deleteMany({ where: { userId: req.user.id, endpoint: req.valid.query.endpoint } });
  res.status(204).end();
});
