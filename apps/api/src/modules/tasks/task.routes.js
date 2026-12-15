// Volunteer and collection management (module M4, FR6).
import { Router } from 'express';
import { z } from 'zod';
import { taskStatusSchema, latField, lngField } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { conflict, notFound } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { taskInclude, taskView } from '../views.js';
import { announceTask } from '../live/announce.js';

export const taskRouter = Router();
const idParam = z.object({ id: z.coerce.number().int().positive() });
const volunteer = [requireAuth, requireRole('VOLUNTEER')];
const loadTask = (id) => prisma.collectionTask.findUnique({ where: { id }, include: taskInclude });

// Open pickups, soonest deadline first.
taskRouter.get('/tasks', ...volunteer, async (req, res) => {
  const rows = await prisma.collectionTask.findMany({
    where: { status: 'OPEN', reservation: { status: 'CONFIRMED', listing: { deadline: { gt: clockNow() } } } },
    include: taskInclude,
    orderBy: { reservation: { listing: { deadline: 'asc' } } },
    take: 100,
  });
  res.json({ items: rows.map((t) => taskView(t, req.user)) });
});

taskRouter.get('/me/tasks', ...volunteer, async (req, res) => {
  const rows = await prisma.collectionTask.findMany({
    where: { volunteerId: req.user.volunteer.id }, include: taskInclude, orderBy: { createdAt: 'desc' }, take: 50,
  });
  res.json({ items: rows.map((t) => taskView(t, req.user)) });
});

taskRouter.post('/tasks/:id/accept', ...volunteer, validate({ params: idParam }), async (req, res) => {
  const now = clockNow();
  const id = req.valid.params.id;
  await prisma.$transaction(async (tx) => {
    // Only one volunteer can win a task, even if two tap "Accept" together.
    const { count } = await tx.collectionTask.updateMany({
      where: { id, status: 'OPEN', volunteerId: null },
      data: { status: 'ACCEPTED', volunteerId: req.user.volunteer.id, acceptedAt: now },
    });
    if (!count) throw conflict('TAKEN', 'Another volunteer accepted this pickup first.');
    const t = await tx.collectionTask.findUnique({ where: { id }, include: { reservation: { include: { listing: { include: { provider: true } } } } } });
    const r = t.reservation;
    await notify(tx, r.requesterId, 'task.accepted', `${req.user.name} will pick up "${r.listing.title}" for you.`, '/me/reservations');
    await notify(tx, r.listing.provider.userId, 'task.accepted',
      `Volunteer ${req.user.name} will collect ${r.quantity} ${r.listing.unit} of "${r.listing.title}".`, `/provider/listings/${r.listingId}`);
    await audit(tx, { actorId: req.user.id, action: 'TASK_ACCEPTED', entity: 'CollectionTask', entityId: id });
  });
  await announceTask('task.accepted', id);
  res.json({ task: taskView(await loadTask(id), req.user) });
});

// DELIVERED after the provider checked the code; RELEASED hands an untouched pickup back.
taskRouter.post('/tasks/:id/status', ...volunteer, validate({ params: idParam, body: taskStatusSchema }), async (req, res) => {
  const now = clockNow();
  const id = req.valid.params.id;
  const next = req.valid.body.status;
  const t = await prisma.collectionTask.findUnique({ where: { id }, include: { reservation: { include: { listing: true } } } });
  if (!t || t.volunteerId !== req.user.volunteer.id) throw notFound('Task');

  if (next === 'RELEASED') {
    const { count } = await prisma.collectionTask.updateMany({
      where: { id, volunteerId: req.user.volunteer.id, status: 'ACCEPTED' },
      data: { status: 'OPEN', volunteerId: null, acceptedAt: null },
    });
    if (!count) throw conflict('BAD_TRANSITION', 'Only pickups that have not been collected can be handed back.');
    await audit(null, { actorId: req.user.id, action: 'TASK_RELEASED', entity: 'CollectionTask', entityId: id });
  } else {
    if (t.status !== 'PICKED_UP') throw conflict('BAD_TRANSITION', 'The provider must check the collection code before you can deliver.');
    await prisma.$transaction(async (tx) => {
      await tx.collectionTask.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: now } });
      await notify(tx, t.reservation.requesterId, 'task.delivered', `${req.user.name} says your food was delivered. Tap "I received it" to finish.`, '/me/reservations');
      await audit(tx, { actorId: req.user.id, action: 'TASK_DELIVERED', entity: 'CollectionTask', entityId: id });
    });
    await announceTask('task.delivered', id);
  }
  res.json({ task: taskView(await loadTask(id), req.user) });
});

taskRouter.patch('/me/volunteer', ...volunteer, validate({
  body: z.object({ available: z.boolean().optional(), area: z.string().trim().min(1).max(60).optional(), maxPortions: z.coerce.number().int().min(1).max(500).optional(), lat: latField, lng: lngField }),
}), async (req, res) => {
  const v = await prisma.volunteer.update({ where: { id: req.user.volunteer.id }, data: req.valid.body });
  res.json({ volunteer: v });
});
