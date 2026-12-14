import express from 'express';
import { confirmReservationSchema, verifyCodeSchema } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { notFound } from '../../lib/errors.js';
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
