// Volunteer pickups as functions, so the routes and the Live Night demo share them.
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { conflict, notFound } from '../../lib/errors.js';
import { announceTask, announceTaskEnded } from '../live/announce.js';

// Only one volunteer can win a task, even if two tap "Accept" together.
export async function acceptTask(user, id) {
  const now = clockNow();
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.collectionTask.updateMany({
      where: { id, status: 'OPEN', volunteerId: null },
      data: { status: 'ACCEPTED', volunteerId: user.volunteer.id, acceptedAt: now },
    });
    if (!count) throw conflict('TAKEN', 'Another volunteer accepted this pickup first.');
    const t = await tx.collectionTask.findUnique({ where: { id }, include: { reservation: { include: { listing: { include: { provider: true } } } } } });
    const r = t.reservation;
    await notify(tx, r.requesterId, 'task.accepted', `${user.name} will pick up "${r.listing.title}" for you.`, '/me/reservations');
    await notify(tx, r.listing.provider.userId, 'task.accepted',
      `Volunteer ${user.name} will collect ${r.quantity} ${r.listing.unit} of "${r.listing.title}".`, `/provider/listings/${r.listingId}`);
    await audit(tx, { actorId: user.id, action: 'TASK_ACCEPTED', entity: 'CollectionTask', entityId: id });
  });
  await announceTask('task.accepted', id);
}

// DELIVERED after the provider checked the code; RELEASED hands an untouched pickup back.
export async function setTaskStatus(user, id, next) {
  const now = clockNow();
  const t = await prisma.collectionTask.findUnique({ where: { id }, include: { reservation: { include: { listing: true } } } });
  if (!t || t.volunteerId !== user.volunteer.id) throw notFound('Task');

  if (next === 'RELEASED') {
    const { count } = await prisma.collectionTask.updateMany({
      where: { id, volunteerId: user.volunteer.id, status: 'ACCEPTED' },
      data: { status: 'OPEN', volunteerId: null, acceptedAt: null },
    });
    if (!count) throw conflict('BAD_TRANSITION', 'Only pickups that have not been collected can be handed back.');
    await audit(null, { actorId: user.id, action: 'TASK_RELEASED', entity: 'CollectionTask', entityId: id });
    announceTaskEnded(id);
    return;
  }
  if (t.status !== 'PICKED_UP') throw conflict('BAD_TRANSITION', 'The provider must check the collection code before you can deliver.');
  await prisma.$transaction(async (tx) => {
    await tx.collectionTask.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: now } });
    await notify(tx, t.reservation.requesterId, 'task.delivered', `${user.name} says your food was delivered. Tap "I received it" to finish.`, '/me/reservations');
    await audit(tx, { actorId: user.id, action: 'TASK_DELIVERED', entity: 'CollectionTask', entityId: id });
  });
  await announceTask('task.delivered', id);
}
