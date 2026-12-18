// Chat about a pickup ("I'm 5 minutes away"). Participants: the requester, the listing's
// provider and the volunteer carrying it. Admins can read a chat (reports), not write in it.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { displayName } from '../views.js';

export const chatRouter = Router();

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Write a message first.').max(500, 'Keep messages under 500 characters.'),
});

async function loadChat(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw notFound('Reservation');
  const r = await prisma.reservation.findUnique({
    where: { id },
    include: { listing: { include: { provider: true } }, task: { include: { volunteer: true } } },
  });
  if (!r) throw notFound('Reservation');
  const participants = [r.requesterId, r.listing.provider.userId, r.task?.volunteer?.userId].filter(Boolean);
  return { r, participants, isParticipant: participants.includes(req.user.id) };
}

const senderInclude = { sender: { include: { provider: true, organization: true } } };
const view = (m, me) => ({
  id: m.id, body: m.body, createdAt: m.createdAt, mine: m.senderId === me,
  from: { id: m.senderId, name: displayName(m.sender), role: m.sender.role },
});

chatRouter.get('/reservations/:id/messages', requireAuth, async (req, res) => {
  const { r, isParticipant } = await loadChat(req);
  if (!isParticipant && req.user.role !== 'ADMIN') throw forbidden('This chat is only for the people on this pickup.');
  const rows = await prisma.message.findMany({ where: { reservationId: r.id }, include: senderInclude, orderBy: { id: 'asc' }, take: 200 });
  res.json({ messages: rows.map((m) => view(m, req.user.id)), canWrite: isParticipant });
});

chatRouter.post('/reservations/:id/messages', requireAuth, validate({ body: messageSchema }), async (req, res) => {
  const { r, participants, isParticipant } = await loadChat(req);
  if (!isParticipant) throw forbidden('This chat is only for the people on this pickup.');
  const others = participants.filter((id) => id !== req.user.id);
  const m = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({ data: { reservationId: r.id, senderId: req.user.id, body: req.valid.body.body }, include: senderInclude });
    // One unread "new message" notice per chat is enough: don't stack them.
    for (const userId of others) {
      const link = userId === r.listing.provider.userId ? `/provider/listings/${r.listingId}` : userId === r.requesterId ? '/me/reservations' : '/volunteer';
      const waiting = await tx.notification.findFirst({ where: { userId, type: 'message.new', read: false, link } });
      if (!waiting) await tx.notification.create({ data: { userId, type: 'message.new', message: `New message about "${r.listing.title}" from ${displayName(created.sender)}.`, link } });
    }
    return created;
  });
  // Private: only the participants' screens hear about it, and only that something arrived.
  publish('message.new', { reservationId: r.id }, { to: participants });
  res.status(201).json({ message: view(m, req.user.id) });
});
