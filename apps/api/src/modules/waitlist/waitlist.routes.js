// Waitlist for sold-out food. Joining is open only while nothing is left; the
// reservation engine tells the next waiter when portions come back (tellNextWaiter).
import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { conflict, notFound } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';

export const waitlistRouter = Router();
const requester = [requireAuth, requireRole('RECIPIENT', 'ORGANIZATION')];

/** { position, notified } for this user on this listing, or null. Position counts from 1. */
export async function waitlistPlace(user, listingId) {
  if (!user) return null;
  const mine = await prisma.waitlistEntry.findUnique({ where: { listingId_userId: { listingId, userId: user.id } } });
  if (!mine) return null;
  const position = await prisma.waitlistEntry.count({ where: { listingId, id: { lte: mine.id } } });
  return { position, notified: Boolean(mine.notifiedAt) };
}

const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw notFound('Listing');
  return id;
};

waitlistRouter.post('/listings/:id/waitlist', ...requester, async (req, res) => {
  const id = idParam(req);
  const l = await prisma.foodListing.findUnique({ where: { id } });
  if (!l || ['REMOVED', 'DRAFT'].includes(l.status)) throw notFound('Listing');
  if (l.status !== 'ACTIVE' || l.deadline <= clockNow()) throw conflict('LISTING_CLOSED', 'This listing has closed.');
  if (l.quantityAvailable > 0) throw conflict('NOT_SOLD_OUT', 'There is still food left. Reserve it instead.');
  const mine = await prisma.reservation.findFirst({ where: { listingId: id, requesterId: req.user.id, status: { in: ['QUEUED', 'HELD', 'CONFIRMED'] } } });
  if (mine) throw conflict('ALREADY_RESERVED', 'You already have a reservation for this listing.');
  try {
    await prisma.waitlistEntry.create({ data: { listingId: id, userId: req.user.id } });
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ALREADY_WAITING', "You're already on the waitlist.");
    throw err;
  }
  res.status(201).json({ waitlist: await waitlistPlace(req.user, id) });
});

waitlistRouter.delete('/listings/:id/waitlist', ...requester, async (req, res) => {
  await prisma.waitlistEntry.deleteMany({ where: { listingId: idParam(req), userId: req.user.id } });
  res.status(204).end();
});
