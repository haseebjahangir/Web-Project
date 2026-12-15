// Volunteer and collection management (module M4, FR6).
import { Router } from 'express';
import { z } from 'zod';
import { taskStatusSchema, latField, lngField } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { taskInclude, taskView } from '../views.js';
import { acceptTask, setTaskStatus } from './task.service.js';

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
  await acceptTask(req.user, req.valid.params.id);
  res.json({ task: taskView(await loadTask(req.valid.params.id), req.user) });
});

// DELIVERED after the provider checked the code; RELEASED hands an untouched pickup back.
taskRouter.post('/tasks/:id/status', ...volunteer, validate({ params: idParam, body: taskStatusSchema }), async (req, res) => {
  await setTaskStatus(req.user, req.valid.params.id, req.valid.body.status);
  res.json({ task: taskView(await loadTask(req.valid.params.id), req.user) });
});

taskRouter.patch('/me/volunteer', ...volunteer, validate({
  body: z.object({ available: z.boolean().optional(), area: z.string().trim().min(1).max(60).optional(), maxPortions: z.coerce.number().int().min(1).max(500).optional(), lat: latField, lng: lngField }),
}), async (req, res) => {
  const v = await prisma.volunteer.update({ where: { id: req.user.volunteer.id }, data: req.valid.body });
  res.json({ volunteer: v });
});
