import { Router } from 'express';
import { z } from 'zod';
import { rejectSchema, resolveReportSchema, updateUserSchema } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { conflict, notFound } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { publicUser, userInclude, listingInclude, listingView, strikeCount, displayName } from '../views.js';
import { removeListing } from '../listings/listing.service.js';
import { platformStats } from '../analytics/analytics.service.js';

export const adminRouter = Router();
adminRouter.use('/admin', requireAuth, requireRole('ADMIN'));
const idParam = z.object({ id: z.coerce.number().int().positive() });

// --- Verification queue (FR2) ----------------------------------------------

adminRouter.get('/admin/verifications', validate({ query: z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING') }) }), async (req, res) => {
  const { status } = req.valid.query;
  const users = await prisma.user.findMany({
    where: { OR: [{ provider: { verificationStatus: status } }, { organization: { verificationStatus: status } }] },
    include: userInclude, orderBy: { createdAt: 'asc' },
  });
  res.json({ items: users.map(publicUser) });
});

async function decide(req, res, decision, reason = null) {
  const id = req.valid.params.id;
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!user || !(user.provider || user.organization)) throw notFound('Account');
  const isProvider = Boolean(user.provider);
  await prisma.$transaction(async (tx) => {
    const data = { verificationStatus: decision, verifiedAt: clockNow(), rejectionReason: reason };
    if (isProvider) await tx.foodProvider.update({ where: { userId: id }, data });
    else await tx.organization.update({ where: { userId: id }, data });
    await notify(tx, id, `verification.${decision.toLowerCase()}`,
      decision === 'APPROVED'
        ? (isProvider ? 'Your business is verified. You can now post surplus food.' : 'Your organization is verified. You can now request donations.')
        : `Your verification was not approved: ${reason}`,
      decision === 'APPROVED' ? (isProvider ? '/provider' : '/browse') : null);
    await audit(tx, { actorId: req.user.id, action: `VERIFICATION_${decision}`, entity: 'User', entityId: id, details: reason ? { reason } : undefined });
  });
  res.json({ user: publicUser(await prisma.user.findUnique({ where: { id }, include: userInclude })) });
}

adminRouter.post('/admin/verifications/:id/approve', validate({ params: idParam }), (req, res) => decide(req, res, 'APPROVED'));
adminRouter.post('/admin/verifications/:id/reject', validate({ params: idParam, body: rejectSchema }), (req, res) => decide(req, res, 'REJECTED', req.valid.body.reason));

// --- Users -------------------------------------------------------------------

adminRouter.get('/admin/users', async (_req, res) => {
  const users = await prisma.user.findMany({ include: userInclude, orderBy: { createdAt: 'asc' }, take: 500 });
  const items = await Promise.all(users.map(async (u) => ({ ...publicUser(u), strikeCount: await strikeCount(u) })));
  res.json({ items });
});

adminRouter.patch('/admin/users/:id', validate({ params: idParam, body: updateUserSchema }), async (req, res) => {
  const id = req.valid.params.id;
  const { status, clearStrikes } = req.valid.body;
  if (id === req.user.id && status) throw conflict('SELF', 'You cannot suspend your own account.');
  const data = {};
  if (status) data.status = status;
  // Clearing keeps the history; strikes before this moment simply stop counting.
  if (clearStrikes) Object.assign(data, { blockedUntil: null, strikesClearedAt: clockNow() });
  const user = await prisma.user.update({ where: { id }, data, include: userInclude }).catch(() => { throw notFound('Account'); });
  await audit(null, { actorId: req.user.id, action: clearStrikes ? 'USER_STRIKES_CLEARED' : `USER_${status}`, entity: 'User', entityId: id });
  if (clearStrikes) await notify(null, id, 'user.unblocked', 'An admin cleared your missed pickups. You can reserve food again.', '/browse');
  res.json({ user: publicUser(user) });
});

// --- Reports (FR9) -----------------------------------------------------------

adminRouter.get('/admin/reports', async (_req, res) => {
  const rows = await prisma.feedbackReport.findMany({
    include: { reporter: { include: userInclude }, listing: { include: listingInclude } },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 200,
  });
  res.json({
    items: rows.map(({ reporter, listing, ...r }) => ({ ...r, listing: listingView(listing), reporter: publicUser(reporter) })),
  });
});

adminRouter.post('/admin/reports/:id/resolve', validate({ params: idParam, body: resolveReportSchema }), async (req, res) => {
  const report = await prisma.feedbackReport.findUnique({ where: { id: req.valid.params.id }, include: { listing: { include: { provider: true } } } });
  if (!report) throw notFound('Report');
  if (report.status !== 'OPEN') throw conflict('ALREADY_RESOLVED', 'This report was already handled.');
  const { action, note } = req.valid.body;
  const l = report.listing;

  if (action === 'LISTING_REMOVED') await removeListing(req.user, l.id, { reason: 'An admin removed this listing after a report.', byAdmin: true });
  await prisma.$transaction(async (tx) => {
    await tx.feedbackReport.update({
      where: { id: report.id },
      data: { status: action === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED', resolution: action, note: note ?? null, resolvedById: req.user.id, resolvedAt: clockNow() },
    });
    if (action !== 'DISMISSED') {
      await notify(tx, l.provider.userId, 'report.action',
        `An admin reviewed a report on "${l.title}": ${action === 'LISTING_REMOVED' ? 'the listing was removed' : 'please describe food accurately'}.`, '/provider');
    }
    await notify(tx, report.reporterId, 'report.resolved', `Thanks for your report on "${l.title}". An admin has reviewed it.`, null);
    await audit(tx, { actorId: req.user.id, action: `REPORT_${action}`, entity: 'FeedbackReport', entityId: report.id });
  });
  res.json({ report: await prisma.feedbackReport.findUnique({ where: { id: report.id } }) });
});

// --- Stats and audit log (FR10, NFR6) ------------------------------------------

adminRouter.get('/admin/stats', async (_req, res) => res.json(await platformStats()));

adminRouter.get('/admin/audit', async (_req, res) => {
  const rows = await prisma.auditLog.findMany({ include: { actor: { include: userInclude } }, orderBy: { id: 'desc' }, take: 100 });
  res.json({
    items: rows.map(({ actor, details, createdAt, ...a }) => ({ ...a, actor: actor ? displayName(actor) : 'System', at: createdAt, detail: details ?? {} })),
  });
});
