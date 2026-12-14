import { Router } from 'express';
import { z } from 'zod';
import { templateSchema, updateTemplateSchema } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { audit } from '../../lib/audit.js';
import { notFound } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole, requireVerified } from '../../middleware/auth.js';
import { templateView, listingInclude, listingView } from '../views.js';
import { runNow } from './template.service.js';

export const templateRouter = Router();
templateRouter.use('/provider/templates', requireAuth, requireRole('PROVIDER'), requireVerified);
const idParam = z.object({ id: z.coerce.number().int().positive() });

async function ownTemplate(req) {
  const tpl = await prisma.surplusSchedule.findUnique({ where: { id: req.valid.params.id } });
  if (!tpl || tpl.providerId !== req.user.provider.id) throw notFound('Schedule');
  return tpl;
}

const toRow = (d) => {
  const row = {};
  const map = { title: 'title', category: 'category', mode: 'mode', unit: 'unit', quantity: 'quantity', dietary: 'dietaryTags',
    allergens: 'allergens', handlingNotes: 'handlingNotes', postAt: 'publishTime', pickupMinutes: 'pickupMinutes', days: 'daysOfWeek', active: 'active' };
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) row[col] = d[k];
  if (d.mode) {
    row.price = d.mode === 'RESCUE_DEAL' ? d.price : 0;
    row.originalPrice = d.mode === 'RESCUE_DEAL' ? d.originalPrice : null;
  }
  return row;
};

templateRouter.get('/provider/templates', async (req, res) => {
  const rows = await prisma.surplusSchedule.findMany({ where: { providerId: req.user.provider.id }, orderBy: { id: 'asc' } });
  res.json({ items: rows.map((t) => templateView(t, req.user.id)) });
});

templateRouter.post('/provider/templates', validate({ body: templateSchema }), async (req, res) => {
  const tpl = await prisma.surplusSchedule.create({ data: { ...toRow(req.valid.body), providerId: req.user.provider.id } });
  await audit(null, { actorId: req.user.id, action: 'TEMPLATE_CREATED', entity: 'SurplusSchedule', entityId: tpl.id });
  res.status(201).json({ template: templateView(tpl, req.user.id) });
});

templateRouter.patch('/provider/templates/:id', validate({ params: idParam, body: updateTemplateSchema }), async (req, res) => {
  await ownTemplate(req);
  const tpl = await prisma.surplusSchedule.update({ where: { id: req.valid.params.id }, data: toRow(req.valid.body) });
  res.json({ template: templateView(tpl, req.user.id) });
});

templateRouter.delete('/provider/templates/:id', validate({ params: idParam }), async (req, res) => {
  await ownTemplate(req);
  // Drafts already posted from it stay; they just lose the link.
  await prisma.foodListing.updateMany({ where: { scheduleId: req.valid.params.id }, data: { scheduleId: null } });
  await prisma.surplusSchedule.delete({ where: { id: req.valid.params.id } });
  await audit(null, { actorId: req.user.id, action: 'TEMPLATE_DELETED', entity: 'SurplusSchedule', entityId: req.valid.params.id });
  res.json({ ok: true });
});

templateRouter.post('/provider/templates/:id/run', validate({ params: idParam }), async (req, res) => {
  const tpl = await ownTemplate(req);
  const draft = await runNow(tpl, req.user.provider);
  res.status(201).json({ listing: listingView(await prisma.foodListing.findUnique({ where: { id: draft.id }, include: listingInclude })) });
});
