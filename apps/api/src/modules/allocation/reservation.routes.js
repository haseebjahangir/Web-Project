import express from 'express';
import { confirmReservationSchema, ratingSchema, verifyCodeSchema } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { reservationInclude, reservationView, strikeCount } from '../views.js';
import {
  confirmPickup, cancelReservation, confirmReceived, verifyCollectionCode, donationPortionsToday,
} from './reservation.service.js';

export const reservationRouter = express.Router();
const requester = [requireAuth, requireRole('RECIPIENT', 'ORGANIZATION')];
const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw notFound('Reservation');
  return id;
};
const send = (res, r) => res.json({ reservation: reservationView(r, { showCode: true }) });

reservationRouter.get('/me/reservations', ...requester, async (req, res) => {
  const rows = await prisma.reservation.findMany({
    where: { requesterId: req.user.id }, include: reservationInclude, orderBy: { createdAt: 'desc' }, take: 100,
  });
  res.json({
    items: rows.map((r) => reservationView(r, { showCode: true })),
    donationPortionsToday: await donationPortionsToday(req.user.id),
    strikes: await strikeCount(req.user),
  });
});

reservationRouter.post('/reservations/:id/confirm', ...requester, validate({ body: confirmReservationSchema }), async (req, res) => {
  send(res, await confirmPickup(req.user, idParam(req), req.valid.body.needsVolunteer));
});

reservationRouter.post('/reservations/:id/cancel', ...requester, async (req, res) => {
  send(res, await cancelReservation(req.user, idParam(req)));
});

reservationRouter.post('/reservations/:id/received', ...requester, async (req, res) => {
  send(res, await confirmReceived(req.user, idParam(req)));
});

// Provider checks the code the recipient (or volunteer) reads out.
reservationRouter.post('/reservations/:id/verify-code', requireAuth, requireRole('PROVIDER'), validate({ body: verifyCodeSchema }), async (req, res) => {
  const r = await verifyCollectionCode(req.user, idParam(req), req.valid.body.code);
  res.json({ reservation: reservationView(r) });
});

// Rate a collected pickup (once). The provider's running totals update in the same
// transaction, so listings show the new average straight away.
reservationRouter.post('/reservations/:id/rating', requireAuth, validate({ body: ratingSchema }), async (req, res) => {
  const id = idParam(req);
  const r = await prisma.reservation.findUnique({ where: { id }, include: { listing: true, rating: true } });
  if (!r) throw notFound('Reservation');
  if (r.requesterId !== req.user.id) throw forbidden('Only the person who collected this food can rate it.');
  if (r.status !== 'COLLECTED') throw conflict('NOT_COLLECTED', 'You can rate a pickup once you have collected it.');
  if (r.rating) throw conflict('ALREADY_RATED', 'You have already rated this pickup.');
  const { stars, asDescribed, onTime, note } = req.valid.body;
  const rating = await prisma.$transaction(async (tx) => {
    const created = await tx.rating.create({ data: { reservationId: id, stars, asDescribed, onTime: onTime ?? null, note } });
    await tx.foodProvider.update({
      where: { id: r.listing.providerId },
      data: { ratingSum: { increment: stars }, ratingCount: { increment: 1 }, ratingDescribed: { increment: asDescribed ? 1 : 0 },
        ratingTimed: { increment: onTime === undefined ? 0 : 1 }, ratingOnTime: { increment: onTime ? 1 : 0 } },
    });
    await audit(tx, { actorId: req.user.id, action: 'PICKUP_RATED', entity: 'Reservation', entityId: id, details: { stars, asDescribed, onTime } });
    return created;
  }).catch((err) => {
    if (err?.code === 'P2002') throw conflict('ALREADY_RATED', 'You have already rated this pickup.');
    throw err;
  });
  res.status(201).json({ rating: { stars: rating.stars, asDescribed: rating.asDescribed, onTime: rating.onTime, note: rating.note } });
});
