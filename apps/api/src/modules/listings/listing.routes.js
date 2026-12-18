import express from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bulkListingSchema, createListingSchema, updateListingSchema, listingQuerySchema, reserveSchema, reportSchema, RULES } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notifyAdmins, notify } from '../../lib/notify.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { optionalAuth, requireAuth, requireRole, requireVerified } from '../../middleware/auth.js';
import { listingInclude, listingView, reservationInclude, reservationView } from '../views.js';
import { viewerLimits, requestPortions } from '../allocation/reservation.service.js';
import { waitlistPlace } from '../waitlist/waitlist.routes.js';
import {
  createListing, createListings, updateListing, publishListing, repostListing, removeListing, resumeListing, ownListing,
} from './listing.service.js';
import { announceListing } from '../live/announce.js';

export const listingRouter = express.Router();
const provider = [requireAuth, requireRole('PROVIDER'), requireVerified];
const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw notFound('Listing');
  return id;
};
const fullListing = async (id) => listingView(await prisma.foodListing.findUnique({ where: { id }, include: listingInclude }));

// ---------------------------------------------------------------------------
// Public browse (FR3)
// ---------------------------------------------------------------------------

listingRouter.get('/listings', optionalAuth, validate({ query: listingQuerySchema }), async (req, res) => {
  const q = req.valid.query;
  const where = { status: 'ACTIVE', deadline: { gt: clockNow() } };
  if (q.available !== 'all') where.quantityAvailable = { gt: 0 };
  if (q.area) where.area = q.area;
  if (q.category) where.category = q.category;
  if (q.mode) where.mode = q.mode;
  if (q.dietary) where.dietaryTags = { hasEvery: q.dietary.split(',').filter(Boolean) };
  if (q.q) {
    where.OR = [
      { title: { contains: q.q, mode: 'insensitive' } },
      { description: { contains: q.q, mode: 'insensitive' } },
      { provider: { businessName: { contains: q.q, mode: 'insensitive' } } },
    ];
  }
  const rows = await prisma.foodListing.findMany({
    where, include: listingInclude, take: 200,
    orderBy: q.sort === 'newest' ? { listedAt: 'desc' } : { deadline: 'asc' },
  });
  res.json({ items: rows.map(listingView) });
});

listingRouter.get('/listings/:id', optionalAuth, async (req, res) => {
  const l = await prisma.foodListing.findUnique({ where: { id: idParam(req) }, include: listingInclude });
  // Drafts are visible only to their own provider.
  if (!l || l.status === 'REMOVED' || (l.status === 'DRAFT' && l.provider.userId !== req.user?.id)) throw notFound('Listing');
  res.json({ listing: listingView(l), viewer: { ...(await viewerLimits(req.user, l)), waitlist: await waitlistPlace(req.user, l.id) } });
});

// ---------------------------------------------------------------------------
// Reserve (FR4) and report (FR9)
// ---------------------------------------------------------------------------

listingRouter.post('/listings/:id/reservations', requireAuth, requireRole('RECIPIENT', 'ORGANIZATION'), validate({ body: reserveSchema }), async (req, res) => {
  const r = await requestPortions(req.user, idParam(req), req.valid.body.quantity);
  await prisma.waitlistEntry.deleteMany({ where: { listingId: r.listingId, userId: req.user.id } });
  res.status(r.status === 'QUEUED' ? 202 : 201).json({ reservation: reservationView(r, { showCode: true }) });
});

listingRouter.post('/listings/:id/reports', requireAuth, validate({ body: reportSchema }), async (req, res) => {
  const id = idParam(req);
  const listing = await prisma.foodListing.findUnique({ where: { id } });
  if (!listing || listing.status === 'DRAFT') throw notFound('Listing');
  const { type, description } = req.valid.body;
  let paused = false;
  const report = await prisma.$transaction(async (tx) => {
    const rep = await tx.feedbackReport.create({ data: { listingId: id, reporterId: req.user.id, type, description } });
    await notifyAdmins(tx, 'report.new', `New report on "${listing.title}".`, '/admin/reports');
    await audit(tx, { actorId: req.user.id, action: 'REPORT_CREATED', entity: 'FeedbackReport', entityId: rep.id, details: { type } });

    // Ghost listings: food that isn't there. Reports from people who actually
    // had a reservation count; enough of them pause the listing automatically.
    if (type === 'NOT_AVAILABLE' && listing.status === 'ACTIVE') {
      const credible = await tx.feedbackReport.count({
        where: { listingId: id, type: 'NOT_AVAILABLE', reporter: { reservations: { some: { listingId: id } } } },
      });
      if (credible >= RULES.GHOST_REPORT_THRESHOLD) {
        await tx.foodListing.update({ where: { id }, data: { status: 'PAUSED' } });
        paused = true;
        const p = await tx.foodProvider.findUnique({ where: { id: listing.providerId } });
        await notify(tx, p.userId, 'listing.paused', `"${listing.title}" was paused: ${credible} people said the food was not there. Check and resume it.`, `/provider/listings/${id}`);
        await audit(tx, { action: 'LISTING_AUTO_PAUSED', entity: 'FoodListing', entityId: id, details: { reports: credible } });
      }
    }
    return rep;
  }).catch((err) => {
    if (err?.code === 'P2002') throw conflict('DUPLICATE', 'You have already reported this listing.');
    throw err;
  });
  if (paused) await announceListing('listing.updated', id); // maps and lists stop offering it
  res.status(201).json({ report });
});

// ---------------------------------------------------------------------------
// Provider (FR3, FR10)
// ---------------------------------------------------------------------------

listingRouter.get('/provider/listings', requireAuth, requireRole('PROVIDER'), async (req, res) => {
  if (!req.user.provider) return res.json({ items: [] });
  const rows = await prisma.foodListing.findMany({
    where: { providerId: req.user.provider.id, status: { not: 'REMOVED' } },
    include: { ...listingInclude, reservations: { where: { status: { in: ['QUEUED', 'HELD', 'CONFIRMED'] } }, select: { id: true } } },
    orderBy: { listedAt: 'desc' },
    take: 200,
  });
  res.json({ items: rows.map((l) => ({ ...listingView(l), activeReservations: l.reservations.length })) });
});

listingRouter.get('/provider/listings/:id/reservations', requireAuth, requireRole('PROVIDER'), async (req, res) => {
  const id = idParam(req);
  await ownListing(req.user, id);
  const rows = await prisma.reservation.findMany({ where: { listingId: id }, include: reservationInclude, orderBy: { createdAt: 'desc' } });
  // Providers never see the collection code: the recipient reads it out.
  res.json({ listing: await fullListing(id), items: rows.map((r) => reservationView(r)) });
});

listingRouter.post('/listings/bulk', ...provider, validate({ body: bulkListingSchema }), async (req, res) => {
  const ids = await createListings(req.user, req.valid.body.listings);
  res.status(201).json({ listings: await Promise.all(ids.map(fullListing)) });
});

listingRouter.post('/listings', ...provider, validate({ body: createListingSchema }), async (req, res) => {
  const id = await createListing(req.user, req.valid.body);
  res.status(201).json({ listing: await fullListing(id) });
});

listingRouter.patch('/listings/:id', ...provider, validate({ body: updateListingSchema }), async (req, res) => {
  res.json({ listing: await fullListing(await updateListing(req.user, idParam(req), req.valid.body)) });
});

listingRouter.post('/listings/:id/publish', ...provider, async (req, res) => {
  res.json({ listing: await fullListing(await publishListing(req.user, idParam(req))) });
});

listingRouter.post('/listings/:id/repost', ...provider, async (req, res) => {
  res.status(201).json({ listing: await fullListing(await repostListing(req.user, idParam(req))) });
});

listingRouter.post('/listings/:id/resume', ...provider, async (req, res) => {
  res.json({ listing: await fullListing(await resumeListing(req.user, idParam(req))) });
});

listingRouter.delete('/listings/:id', ...provider, async (req, res) => {
  const id = idParam(req);
  await ownListing(req.user, id);
  await removeListing(req.user, id);
  res.json({ ok: true });
});

// Optional photo (2 MB, JPEG/PNG/WebP). Files get random names, never the user's.
const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'uploads');
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${{ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

listingRouter.post('/listings/:id/image', ...provider, upload.single('image'), async (req, res) => {
  const id = idParam(req);
  await ownListing(req.user, id);
  if (!req.file) throw badRequest('BAD_IMAGE', 'Choose a JPEG, PNG or WebP image under 2 MB.');
  await prisma.foodListing.update({ where: { id }, data: { imageUrl: `/uploads/${req.file.filename}` } });
  await announceListing('listing.updated', id); // other screens show the photo straight away
  res.json({ listing: await fullListing(id) });
});
