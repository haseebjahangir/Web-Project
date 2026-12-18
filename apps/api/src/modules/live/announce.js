// Called by services *after* a transaction commits: loads the committed rows
// and publishes public-safe events. A failure here is logged and never breaks
// the request that caused it.
import { prisma } from '../../lib/prisma.js';
import { publish } from '../../lib/events.js';
import { publicListing, publicOrg, actorLabel, publicTask, taskJourneyInclude } from './payloads.js';

async function safely(fn) {
  try {
    await fn();
  } catch (err) {
    console.error('[live] could not announce:', err.message);
  }
}

const loadListing = (id) => prisma.foodListing.findUnique({ where: { id }, include: { provider: true } });

/** type: 'listing.posted' | 'listing.updated' | 'listing.expired' */
export function announceListing(type, listingId) {
  return safely(async () => {
    const l = await loadListing(listingId);
    if (l && l.status !== 'DRAFT') publish(type, { listing: publicListing(l) });
  });
}

/** A new reservation: an organization queueing in a priority window, or anyone taking portions now. */
export function announceReservation(reservationId) {
  return safely(async () => {
    const r = await prisma.reservation.findUnique({ where: { id: reservationId }, include: { requester: { include: { organization: true } } } });
    if (!r) return;
    const l = await loadListing(r.listingId);
    if (r.status === 'QUEUED' && r.requester.organization) {
      publish('queue.joined', { listingId: r.listingId, organization: publicOrg(r.requester.organization), quantity: r.quantity });
    } else {
      publish('reservation.made', { listingId: r.listingId, title: l.title, unit: l.unit, who: actorLabel(r.requester), quantity: r.quantity });
    }
    publish('listing.updated', { listing: publicListing(l) });
  });
}

/** results: [{ reservationId, requested, granted, reasons }] */
export function announceAllocation(listingId, results) {
  return safely(async () => {
    if (!results.length) return;
    const rows = await prisma.reservation.findMany({
      where: { id: { in: results.map((x) => x.reservationId) } },
      include: { requester: { include: { organization: true } } },
    });
    const l = await loadListing(listingId);
    publish('allocation.decided', {
      listingId,
      title: l.title,
      results: results.map((x) => {
        const org = rows.find((r) => r.id === x.reservationId)?.requester.organization;
        return { organization: org ? publicOrg(org) : null, requested: x.requested, granted: x.granted, reasons: x.reasons ?? [] };
      }),
    });
    publish('listing.updated', { listing: publicListing(l) });
  });
}

/** type: 'task.accepted' | 'task.picked_up' | 'task.delivered' */
export function announceTask(type, taskId) {
  return safely(async () => {
    const t = await prisma.collectionTask.findUnique({ where: { id: taskId }, include: taskJourneyInclude });
    if (t) publish(type, { task: publicTask(t) });
  });
}

/** A pickup that will no longer happen (handed back, cancelled, no-show): maps remove its dot. */
export function announceTaskEnded(taskId) {
  publish('task.ended', { taskId });
}

/** Both sides confirmed: the food counts as collected. */
export function announceCollected(reservationId, { taskWasDelivered } = {}) {
  return safely(async () => {
    const r = await prisma.reservation.findUnique({ where: { id: reservationId }, include: { requester: { include: { organization: true } }, task: true } });
    if (!r) return;
    // Only a pickup a volunteer actually carried shows a delivery on the map.
    if (r.task?.volunteerId && !taskWasDelivered) await announceTask('task.delivered', r.task.id);
    const l = await loadListing(r.listingId);
    publish('handover.confirmed', { reservationId: r.id, listingId: r.listingId, title: l.title, unit: l.unit, quantity: r.quantity, who: actorLabel(r.requester) });
    publish('listing.updated', { listing: publicListing(l) });
    publish('impact.changed', {});
  });
}
