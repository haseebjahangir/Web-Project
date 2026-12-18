// Scheduled jobs (FR8). They run every 30 seconds, so nobody has to watch the
// clock: holds are released, queues allocated, deadlines enforced and
// recurring drafts posted automatically.
import cron from 'node-cron';
import { RULES } from '@foodloop/shared';
import { prisma } from '../lib/prisma.js';
import { now as clockNow, minutes } from '../lib/clock.js';
import { audit } from '../lib/audit.js';
import { notify } from '../lib/notify.js';
import { allocateQueue, expireHold, returnPortions } from '../modules/allocation/reservation.service.js';
import { postDueDrafts } from '../modules/templates/template.service.js';
import { strikeCount } from '../modules/views.js';
import { announceListing, announceTaskEnded } from '../modules/live/announce.js';

// 1. Donation priority windows that have ended: allocate the queued organizations.
export async function closeFairShareWindows() {
  const now = clockNow();
  const listings = await prisma.foodListing.findMany({
    where: { mode: 'DONATION', windowClosed: false, status: { not: 'DRAFT' }, fairShareEndsAt: { lte: now } },
    select: { id: true },
  });
  for (const l of listings) await allocateQueue(l.id);
  return listings.length;
}

// 2. Release holds nobody confirmed in time.
export async function releaseExpiredHolds() {
  const now = clockNow();
  const holds = await prisma.reservation.findMany({ where: { status: 'HELD', holdExpiresAt: { lte: now } }, select: { id: true } });
  let released = 0;
  for (const h of holds) if (await expireHold(h.id)) released += 1;
  return released;
}

// 3. Expire listings whose deadline passed. Unclaimed food is recorded as expired.
export async function expireListings() {
  const now = clockNow();
  const due = await prisma.foodListing.findMany({
    where: { status: { in: ['ACTIVE', 'PAUSED'] }, deadline: { lte: now } },
    include: { provider: true },
  });
  for (const l of due) {
    const expired = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${l.id} FOR UPDATE`;
      const fresh = await tx.foodListing.findUnique({ where: { id: l.id } });
      if (!['ACTIVE', 'PAUSED'].includes(fresh.status)) return false;
      await tx.foodListing.update({
        where: { id: l.id },
        data: { status: 'EXPIRED', quantityExpired: { increment: fresh.quantityAvailable }, quantityAvailable: 0 },
      });
      // Queued requests can no longer be filled.
      const queued = await tx.reservation.findMany({ where: { listingId: l.id, status: 'QUEUED' } });
      await tx.reservation.updateMany({ where: { listingId: l.id, status: 'QUEUED' }, data: { status: 'REJECTED', reason: 'The listing expired.' } });
      for (const q of queued) await notify(tx, q.requesterId, 'reservation.rejected', `"${l.title}" expired before allocation.`, '/me/reservations');
      // Unconfirmed holds lapse; their portions count as expired.
      const held = await tx.reservation.findMany({ where: { listingId: l.id, status: 'HELD' } });
      for (const h of held) {
        await tx.reservation.update({ where: { id: h.id }, data: { status: 'EXPIRED', reason: 'The listing deadline passed before you confirmed.' } });
        await returnPortions(tx, l.id, h.quantity, now);
      }
      if (fresh.quantityAvailable > 0) {
        await notify(tx, l.provider.userId, 'listing.expired', `"${l.title}" closed with ${fresh.quantityAvailable} ${l.unit} unclaimed.`, `/provider/listings/${l.id}`);
      }
      await audit(tx, { action: 'LISTING_EXPIRED', entity: 'FoodListing', entityId: l.id, details: { unclaimed: fresh.quantityAvailable } });
      return true;
    });
    if (expired) await announceListing('listing.expired', l.id);
  }
  return due.length;
}

// 4. Confirmed pickups never collected become no-shows after a grace period.
export async function markNoShows() {
  const now = clockNow();
  const cutoff = new Date(now - minutes(RULES.NO_SHOW_GRACE_MINUTES));
  const late = await prisma.reservation.findMany({
    where: { status: 'CONFIRMED', listing: { deadline: { lte: cutoff } } },
    include: { listing: { include: { provider: true } }, requester: true, task: true },
  });
  for (const r of late) {
    const changed = await prisma.$transaction(async (tx) => {
      const { count } = await tx.reservation.updateMany({ where: { id: r.id, status: 'CONFIRMED' }, data: { status: 'NO_SHOW', reason: 'Not collected before the deadline.' } });
      if (!count) return false;
      await returnPortions(tx, r.listingId, r.quantity, now);
      await tx.collectionTask.updateMany({ where: { reservationId: r.id, status: { in: ['OPEN', 'ACCEPTED'] } }, data: { status: 'CANCELLED' } });
      // Three strikes in 30 days block reserving for 7 days.
      const strikes = await strikeCount(r.requester, tx, now);
      if (strikes >= RULES.STRIKES_TO_BLOCK) {
        await tx.user.update({ where: { id: r.requesterId }, data: { blockedUntil: new Date(now.getTime() + minutes(60 * 24 * RULES.BLOCK_DAYS)) } });
        await notify(tx, r.requesterId, 'user.blocked',
          `You missed ${strikes} pickups in 30 days, so you can't reserve for ${RULES.BLOCK_DAYS} days.`, '/me/reservations');
        await audit(tx, { action: 'USER_BLOCKED', entity: 'User', entityId: r.requesterId, details: { strikes } });
      } else {
        await notify(tx, r.requesterId, 'reservation.no_show',
          `You did not collect "${r.listing.title}". That is strike ${strikes} of ${RULES.STRIKES_TO_BLOCK}.`, '/me/reservations');
      }
      await audit(tx, { action: 'NO_SHOW', entity: 'Reservation', entityId: r.id });
      return true;
    });
    if (changed && r.task) announceTaskEnded(r.task.id);
  }
  return late.length;
}

// 5. Drafts nobody published lapse at their deadline and never go public.
export async function lapseDrafts() {
  const { count } = await prisma.foodListing.updateMany({
    where: { status: 'DRAFT', deadline: { lte: clockNow() } },
    data: { status: 'REMOVED', quantityTotal: 0, quantityAvailable: 0 },
  });
  return count;
}

let lastRun = { at: null, ok: null, error: null };
/** When the scheduled jobs last finished, and whether they succeeded (status page). */
export function lastJobRun() {
  return lastRun;
}

export async function runAllJobs() {
  try {
    const result = {
      draftsPosted: await postDueDrafts(),
      draftsLapsed: await lapseDrafts(),
      windowsClosed: await closeFairShareWindows(),
      holdsReleased: await releaseExpiredHolds(),
      listingsExpired: await expireListings(),
      noShows: await markNoShows(),
    };
    lastRun = { at: new Date(), ok: true, error: null };
    return result;
  } catch (err) {
    lastRun = { at: new Date(), ok: false, error: String(err?.message ?? err).slice(0, 200) };
    throw err;
  }
}

let running = false;
export function startJobs() {
  return cron.schedule('*/30 * * * * *', async () => {
    if (running) return; // never overlap two runs
    running = true;
    try {
      await runAllJobs();
    } catch (err) {
      console.error('[jobs]', err.message);
    } finally {
      running = false;
    }
  });
}
