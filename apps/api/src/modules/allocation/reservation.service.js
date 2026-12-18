// Allocation and reservation engine (module M3).
//
// No overbooking: every time portions are taken from a listing we run ONE
// conditional UPDATE that only succeeds if enough portions are left.
// PostgreSQL locks the row while it runs, so two simultaneous requests for the
// last portions are processed one after the other and only one can win.
// CHECK constraints in the migrations are a second safety net.
import crypto from 'node:crypto';
import { RULES } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify, notifyAdmins } from '../../lib/notify.js';
import { AppError, conflict, gone, notFound, forbidden, invalid } from '../../lib/errors.js';
import { priorityEndsAt, maxPerRequest, holdExpiry, startOfLocalDay } from './rules.js';
import { scoreRequest, allocate } from './scoring.js';
import { explainAllocation } from '@foodloop/shared/reasons';
import { announceReservation, announceAllocation, announceListing, announceTask, announceTaskEnded, announceCollected } from '../live/announce.js';
import {
  reservationInclude, reservationView, displayName, isVerified, isBlocked, strikeCount,
} from '../views.js';

const ACTIVE = ['QUEUED', 'HELD', 'CONFIRMED'];
const ts = (d) => d.toISOString();

// ---------------------------------------------------------------------------
// Quantity moves (always inside a transaction)
// ---------------------------------------------------------------------------

async function takePortions(tx, listingId, qty, now) {
  const count = await tx.$executeRaw`
    UPDATE "FoodListing"
    SET "quantityAvailable" = "quantityAvailable" - ${qty},
        "quantityReserved"  = "quantityReserved"  + ${qty},
        "updatedAt" = ${ts(now)}::timestamptz
    WHERE id = ${listingId}
      AND status = 'ACTIVE'
      AND deadline > ${ts(now)}::timestamptz
      AND "quantityAvailable" >= ${qty}`;
  return count === 1;
}

// Reserved portions go back on the shelf, or count as expired if the listing
// can no longer be claimed.
export async function returnPortions(tx, listingId, qty, now) {
  await tx.$executeRaw`
    UPDATE "FoodListing"
    SET "quantityReserved" = "quantityReserved" - ${qty},
        "quantityAvailable" = "quantityAvailable" + CASE
          WHEN status IN ('ACTIVE', 'PAUSED') AND deadline > ${ts(now)}::timestamptz THEN ${qty} ELSE 0 END,
        "quantityExpired" = "quantityExpired" + CASE
          WHEN status IN ('ACTIVE', 'PAUSED') AND deadline > ${ts(now)}::timestamptz THEN 0 ELSE ${qty} END,
        "updatedAt" = ${ts(now)}::timestamptz
    WHERE id = ${listingId}`;
  await tellNextWaiter(tx, listingId, now);
}

// Portions came back: tell the first person on the waitlist who could reserve right
// now (skipping anyone blocked, at their daily limit, or shut out by the priority
// window). One person per batch returned; each person is told once.
export async function tellNextWaiter(tx, listingId, now) {
  const listing = await tx.foodListing.findUnique({ where: { id: listingId } });
  if (!listing || listing.status !== 'ACTIVE' || listing.deadline <= now || listing.quantityAvailable <= 0) return;
  const waiting = await tx.waitlistEntry.findMany({
    where: { listingId, notifiedAt: null }, orderBy: { id: 'asc' },
    include: { user: { include: { provider: true, organization: true, volunteer: true } } },
  });
  for (const entry of waiting) {
    if (entry.user.status === 'SUSPENDED') continue;
    const limits = await viewerLimits(entry.user, listing, now, tx);
    if (!limits.canReserve) continue;
    // Claim the waiter: if another return claimed them at the same moment, try the next one.
    const claimed = await tx.waitlistEntry.updateMany({ where: { id: entry.id, notifiedAt: null }, data: { notifiedAt: now } });
    if (claimed.count === 0) continue;
    const left = listing.quantityAvailable === 1 ? '1 portion is' : `${listing.quantityAvailable} portions are`;
    await notify(tx, entry.userId, 'waitlist.available', `Good news: ${left} back on "${listing.title}". Reserve it before someone else does.`, `/listings/${listingId}`);
    return;
  }
}

async function markCollected(tx, listingId, qty, now) {
  await tx.$executeRaw`
    UPDATE "FoodListing"
    SET "quantityReserved"  = "quantityReserved"  - ${qty},
        "quantityCollected" = "quantityCollected" + ${qty},
        "updatedAt" = ${ts(now)}::timestamptz
    WHERE id = ${listingId}`;
}

export async function lockListing(tx, listingId) {
  const rows = await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${listingId} FOR UPDATE`;
  if (!rows.length) throw notFound('Listing');
  return tx.foodListing.findUnique({ where: { id: listingId } });
}

const isUniqueViolation = (err) => err?.code === 'P2002' || String(err?.message).includes('23505');

// ---------------------------------------------------------------------------
// Who may reserve what, right now (DECISIONS.md D-1)
// ---------------------------------------------------------------------------

export async function donationPortionsToday(userId, now = clockNow(), db = prisma) {
  const sum = await db.reservation.aggregate({
    _sum: { quantity: true },
    where: {
      requesterId: userId,
      status: { in: ['QUEUED', 'HELD', 'CONFIRMED', 'COLLECTED'] },
      createdAt: { gte: startOfLocalDay(now) },
      listing: { mode: 'DONATION' },
    },
  });
  return sum._sum.quantity ?? 0;
}

const blockedReason = (u) =>
  `You missed too many pickups. You can reserve again after ${u.blockedUntil.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' })}.`;

/** What `user` may do with `listing` now: { canReserve, reason, max, phase, existing }. */
export async function viewerLimits(user, listing, now = clockNow(), db = prisma) {
  const base = { canReserve: false, reason: null, max: 0, phase: 'OPEN', existing: null };
  const inWindow = listing.mode === 'DONATION' && !listing.windowClosed && now < priorityEndsAt(listing.listedAt, listing.deadline);
  base.phase = inWindow ? 'PRIORITY' : 'OPEN';

  if (listing.status !== 'ACTIVE' || listing.deadline <= now) return { ...base, reason: 'This listing has closed.' };
  if (!user) return { ...base, reason: 'LOGIN' };
  if (!['RECIPIENT', 'ORGANIZATION'].includes(user.role)) return { ...base, reason: 'Only individuals and welfare organizations can reserve food.' };
  if (!isVerified(user)) return { ...base, reason: 'Your organization is waiting for admin verification.' };
  if (isBlocked(user, now)) return { ...base, reason: blockedReason(user) };

  const existing = await db.reservation.findFirst({
    where: { listingId: listing.id, requesterId: user.id, status: { in: ACTIVE } },
    include: reservationInclude,
  });
  if (existing) return { ...base, existing: reservationView(existing, { showCode: true }), reason: 'You already have a reservation for this listing.' };

  if (inWindow) {
    if (user.role !== 'ORGANIZATION') {
      return { ...base, reason: 'Verified welfare organizations get this donation first. It opens to individuals when the priority window ends.' };
    }
    const max = Math.min(listing.quantityAvailable, Math.max(1, Math.ceil(listing.quantityAvailable * RULES.ORG_REQUEST_SHARE)));
    return { ...base, canReserve: listing.quantityAvailable > 0, max };
  }

  let max = maxPerRequest({ available: listing.quantityAvailable, role: user.role, listedAt: listing.listedAt, deadline: listing.deadline, now });
  if (listing.mode === 'DONATION' && user.role === 'RECIPIENT') {
    const left = RULES.INDIVIDUAL_DONATION_DAILY_CAP - (await donationPortionsToday(user.id, now, db));
    if (left <= 0) {
      return { ...base, reason: `You've reached today's limit of ${RULES.INDIVIDUAL_DONATION_DAILY_CAP} free portions. Rescue deals have no daily limit.` };
    }
    max = Math.min(max, left);
  }
  if (max <= 0) return { ...base, reason: 'Nothing is left on this listing.' };
  return { ...base, canReserve: true, max };
}

// ---------------------------------------------------------------------------
// Reserve (FR4, FR5)
// ---------------------------------------------------------------------------

export async function requestPortions(user, listingId, qty) {
  const now = clockNow();
  const listing = await prisma.foodListing.findUnique({ where: { id: listingId } });
  if (!listing || ['REMOVED', 'DRAFT'].includes(listing.status)) throw notFound('Listing');
  if (listing.status !== 'ACTIVE' || listing.deadline <= now) {
    throw gone('LISTING_CLOSED', 'This listing closed before your request arrived.');
  }

  // A window that should have closed is allocated first, so queued
  // organizations keep their priority over this later request.
  if (listing.mode === 'DONATION' && !listing.windowClosed && now >= priorityEndsAt(listing.listedAt, listing.deadline)) {
    await allocateQueue(listing.id);
    return requestPortions(user, listingId, qty);
  }

  const limits = await viewerLimits(user, listing, now);
  if (!limits.canReserve) throw conflict(limits.existing ? 'DUPLICATE' : 'NOT_ALLOWED', limits.reason);
  if (qty > limits.max) {
    throw conflict('OVER_LIMIT', qty > listing.quantityAvailable
      ? `Only ${listing.quantityAvailable} ${listing.unit} are left.`
      : `You can take up to ${limits.max} ${listing.unit} right now so others get a share.`, { max: limits.max });
  }

  try {
    const id = await prisma.$transaction(async (tx) => {
      // Individuals' daily donation cap is re-checked under a lock on the user,
      // so parallel requests to different listings cannot slip past it.
      if (listing.mode === 'DONATION' && user.role === 'RECIPIENT') {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        const used = await donationPortionsToday(user.id, now, tx);
        if (used + qty > RULES.INDIVIDUAL_DONATION_DAILY_CAP) {
          throw conflict('OVER_LIMIT', `You can take ${Math.max(0, RULES.INDIVIDUAL_DONATION_DAILY_CAP - used)} more free portions today.`, { max: Math.max(0, RULES.INDIVIDUAL_DONATION_DAILY_CAP - used) });
        }
      }

      if (limits.phase === 'PRIORITY') {
        const r = await tx.reservation.create({ data: { listingId, requesterId: user.id, quantity: qty, status: 'QUEUED', createdAt: now } });
        await audit(tx, { actorId: user.id, action: 'RESERVATION_QUEUED', entity: 'Reservation', entityId: r.id, details: { quantity: qty } });
        return r.id;
      }

      if (!(await takePortions(tx, listingId, qty, now))) {
        const fresh = await tx.foodListing.findUnique({ where: { id: listingId } });
        if (fresh.deadline <= now || fresh.status !== 'ACTIVE') throw gone('LISTING_CLOSED', 'This listing closed before your request arrived.');
        throw conflict('NOT_ENOUGH_LEFT', fresh.quantityAvailable === 0
          ? 'Someone reserved the last portions just before you.'
          : `Only ${fresh.quantityAvailable} ${fresh.unit} are left.`, { max: fresh.quantityAvailable });
      }
      const r = await tx.reservation.create({
        data: { listingId, requesterId: user.id, quantity: qty, status: 'HELD', holdExpiresAt: holdExpiry(now, listing.deadline), createdAt: now },
      });
      const provider = await tx.foodProvider.findUnique({ where: { id: listing.providerId } });
      await notify(tx, provider.userId, 'reservation.held', `${displayName(user)} is holding ${qty} ${listing.unit} of "${listing.title}".`, `/provider/listings/${listingId}`);
      await audit(tx, { actorId: user.id, action: 'RESERVATION_HELD', entity: 'Reservation', entityId: r.id, details: { quantity: qty } });
      return r.id;
    });
    await announceReservation(id);
    return prisma.reservation.findUnique({ where: { id }, include: reservationInclude });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('DUPLICATE', 'You already have a reservation for this listing.');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Priority window: score the queued organizations, serve the best first.
// ---------------------------------------------------------------------------

export async function allocateQueue(listingId) {
  const now = clockNow();
  const decided = [];
  const outcome = await prisma.$transaction(async (tx) => {
    decided.length = 0; // a retried transaction starts over
    const listing = await lockListing(tx, listingId);
    if (listing.windowClosed) return { allocated: 0, rejected: 0 };
    await tx.foodListing.update({ where: { id: listingId }, data: { windowClosed: true } });

    const queued = await tx.reservation.findMany({
      where: { listingId, status: 'QUEUED' },
      include: { requester: { include: { organization: true } } },
    });
    if (!queued.length) return { allocated: 0, rejected: 0 };

    const open = listing.status === 'ACTIVE' && listing.deadline > now;
    const scored = [];
    for (const r of queued) {
      const received = await tx.reservation.aggregate({
        _sum: { quantity: true },
        where: { requesterId: r.requesterId, status: 'COLLECTED', collectedAt: { gte: new Date(now - minutes(60 * 24 * 7)) } },
      });
      const strikes = await strikeCount(r.requester, tx, now);
      const { score, parts } = scoreRequest({
        requestedQty: r.quantity,
        sameArea: r.requester.area === listing.area,
        receivedLast7d: received._sum.quantity ?? 0,
        capacity: r.requester.organization?.capacity,
        strikes,
      });
      scored.push({ ...r, score, parts, strikes });
    }

    const results = allocate(open ? listing.quantityAvailable : 0, scored);
    let given = 0;
    let allocated = 0;
    for (const [i, { id, granted }] of results.entries()) {
      const r = scored.find((x) => x.id === id);
      const scoreParts = { ...r.parts, strikes: r.strikes, requested: r.quantity, rank: i + 1 };
      if (granted > 0) {
        given += granted;
        allocated += 1;
        await tx.reservation.update({
          where: { id }, data: { status: 'HELD', quantity: granted, score: r.score, scoreParts, holdExpiresAt: holdExpiry(now, listing.deadline) },
        });
        await notify(tx, r.requesterId, 'reservation.held',
          `You were allocated ${granted} ${listing.unit} of "${listing.title}"${granted < r.quantity ? ' (part of what you asked for)' : ''}. Confirm pickup within ${RULES.HOLD_MINUTES} minutes.`,
          '/me/reservations');
      } else {
        await tx.reservation.update({
          where: { id },
          data: {
            status: 'REJECTED', score: r.score, scoreParts,
            reason: open
              ? 'Other organizations ranked higher for this listing. It is now open to everyone, so you can still request what is left.'
              : 'The listing closed before allocation.',
          },
        });
        await notify(tx, r.requesterId, 'reservation.rejected', `"${listing.title}" was allocated to other organizations this time.`, '/me/reservations');
      }
      await audit(tx, { action: 'WINDOW_ALLOCATED', entity: 'Reservation', entityId: id, details: { score: r.score, granted } });
      decided.push({ reservationId: id, requested: r.quantity, granted, reasons: explainAllocation({ name: displayName(r.requester), parts: r.parts, strikes: r.strikes, requested: r.quantity, granted, rank: i + 1, unit: listing.unit }) });
    }
    if (given > 0) {
      await tx.foodListing.update({
        where: { id: listingId },
        data: { quantityAvailable: { decrement: given }, quantityReserved: { increment: given } },
      });
    }
    return { allocated, rejected: results.length - allocated };
  });
  await announceAllocation(listingId, decided);
  return outcome;
}

// ---------------------------------------------------------------------------
// Confirm, cancel, hold expiry
// ---------------------------------------------------------------------------

const newCode = () => String(crypto.randomInt(100000, 1_000_000));

async function ownReservation(user, id) {
  const r = await prisma.reservation.findUnique({ where: { id }, include: { listing: { include: { provider: true } }, handover: true, task: true } });
  if (!r) throw notFound('Reservation');
  if (r.requesterId !== user.id) throw forbidden('This reservation belongs to someone else.');
  return r;
}

export async function confirmPickup(user, reservationId, wantsVolunteer) {
  const now = clockNow();
  const r = await ownReservation(user, reservationId);
  if (r.status !== 'HELD') {
    throw conflict('NOT_HELD', r.status === 'EXPIRED' ? 'Your hold ran out before you confirmed.' : 'This reservation cannot be confirmed now.');
  }
  if (r.holdExpiresAt <= now) {
    await expireHold(r.id);
    throw conflict('NOT_HELD', 'Your hold ran out before you confirmed.');
  }
  const needsVolunteer = Boolean(wantsVolunteer) && user.role === 'ORGANIZATION';

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.reservation.updateMany({
      where: { id: r.id, status: 'HELD' },
      data: { status: 'CONFIRMED', needsVolunteer, confirmedAt: now, holdExpiresAt: null },
    });
    if (!count) throw conflict('NOT_HELD', 'This reservation changed. Refresh and try again.');
    await tx.handoverRecord.create({ data: { reservationId: r.id, collectionCode: newCode() } });
    if (needsVolunteer) {
      await tx.collectionTask.create({ data: { reservationId: r.id } });
      const volunteers = await tx.volunteer.findMany({ where: { available: true, area: r.listing.area, user: { status: 'ACTIVE' } }, select: { userId: true } });
      await tx.notification.createMany({
        data: volunteers.map((v) => ({ userId: v.userId, type: 'task.open', message: `New pickup in ${r.listing.area}: ${r.quantity} ${r.listing.unit} of "${r.listing.title}".`, link: '/volunteer' })),
      });
    }
    await notify(tx, r.listing.provider.userId, 'reservation.confirmed',
      `${displayName(user)} confirmed pickup of ${r.quantity} ${r.listing.unit} of "${r.listing.title}".`, `/provider/listings/${r.listingId}`);
    await audit(tx, { actorId: user.id, action: 'RESERVATION_CONFIRMED', entity: 'Reservation', entityId: r.id, details: { needsVolunteer } });
  });
  return prisma.reservation.findUnique({ where: { id: r.id }, include: reservationInclude });
}

export async function cancelReservation(user, reservationId) {
  const now = clockNow();
  const r = await ownReservation(user, reservationId);
  if (!ACTIVE.includes(r.status)) throw conflict('NOT_CANCELLABLE', 'This reservation is already finished.');
  if (r.handover?.providerConfirmed) throw conflict('NOT_CANCELLABLE', 'The provider has already handed this over.');

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.reservation.updateMany({ where: { id: r.id, status: r.status }, data: { status: 'CANCELLED', reason: 'You cancelled this reservation.' } });
    if (!count) throw conflict('NOT_CANCELLABLE', 'This reservation changed. Refresh and try again.');
    if (r.status !== 'QUEUED') await returnPortions(tx, r.listingId, r.quantity, now);
    if (r.task) {
      await tx.collectionTask.update({ where: { id: r.task.id }, data: { status: 'CANCELLED' } });
      if (r.task.volunteerId) {
        const v = await tx.volunteer.findUnique({ where: { id: r.task.volunteerId } });
        await notify(tx, v.userId, 'task.cancelled', 'A pickup you accepted was cancelled by the recipient.', '/volunteer');
      }
    }
    await notify(tx, r.listing.provider.userId, 'reservation.cancelled', `A reservation for "${r.listing.title}" was cancelled.`, `/provider/listings/${r.listingId}`);
    await audit(tx, { actorId: user.id, action: 'RESERVATION_CANCELLED', entity: 'Reservation', entityId: r.id });
  });
  await announceListing('listing.updated', r.listingId);
  if (r.task) announceTaskEnded(r.task.id);
  return prisma.reservation.findUnique({ where: { id: r.id }, include: reservationInclude });
}

export async function expireHold(reservationId) {
  const now = clockNow();
  let listingId = null;
  const expired = await prisma.$transaction(async (tx) => {
    const r = await tx.reservation.findUnique({ where: { id: reservationId }, include: { listing: true } });
    const { count } = await tx.reservation.updateMany({
      where: { id: reservationId, status: 'HELD', holdExpiresAt: { lte: now } },
      data: { status: 'EXPIRED', reason: 'Pickup was not confirmed in time.' },
    });
    if (!count) return false;
    await returnPortions(tx, r.listingId, r.quantity, now);
    await notify(tx, r.requesterId, 'reservation.expired', `Your hold on "${r.listing.title}" ran out, so the food went back to the pool.`, '/me/reservations');
    await audit(tx, { action: 'HOLD_EXPIRED', entity: 'Reservation', entityId: r.id });
    listingId = r.listingId;
    return true;
  });
  if (expired) await announceListing('listing.updated', listingId);
  return expired;
}

// ---------------------------------------------------------------------------
// Handover (FR7): the provider checks the code, the recipient confirms receipt.
// ---------------------------------------------------------------------------

export async function verifyCollectionCode(user, reservationId, code) {
  const now = clockNow();
  const r = await prisma.reservation.findUnique({ where: { id: reservationId }, include: { listing: { include: { provider: true } }, handover: true, task: true } });
  if (!r) throw notFound('Reservation');
  if (r.listing.provider.userId !== user.id) throw forbidden('This reservation is for another provider.');
  if (r.status !== 'CONFIRMED' || !r.handover) throw conflict('NOT_CONFIRMED', 'This reservation is not waiting for handover.');
  if (r.handover.providerConfirmed) return prisma.reservation.findUnique({ where: { id: r.id }, include: reservationInclude });
  if (r.handover.attempts >= RULES.MAX_CODE_ATTEMPTS) throw new AppError(423, 'LOCKED', 'Too many wrong codes. The admin has been notified.');

  if (code !== r.handover.collectionCode) {
    const attempts = r.handover.attempts + 1;
    const left = RULES.MAX_CODE_ATTEMPTS - attempts;
    await prisma.handoverRecord.update({ where: { id: r.handover.id }, data: { attempts } });
    await audit(null, { actorId: user.id, action: 'HANDOVER_WRONG_CODE', entity: 'Reservation', entityId: r.id, details: { attempts } });
    if (left === 0) await notifyAdmins(null, 'handover.locked', `Handover locked after ${RULES.MAX_CODE_ATTEMPTS} wrong codes on "${r.listing.title}".`, '/admin');
    throw invalid({ code: left > 0 ? `That code is wrong. ${left} attempts left.` : 'That code is wrong. Handover is now locked.' },
      left > 0 ? `That code is wrong. ${left} attempts left.` : 'That code is wrong. Handover is now locked.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.handoverRecord.update({ where: { id: r.handover.id }, data: { providerConfirmed: true, providerConfirmedAt: now } });
    if (r.task?.status === 'ACCEPTED') await tx.collectionTask.update({ where: { id: r.task.id }, data: { status: 'PICKED_UP', pickedUpAt: now } });
    await notify(tx, r.requesterId, 'handover.provider', `"${r.listing.title}" was handed over. Tap "I received it" once it reaches you.`, '/me/reservations');
    await audit(tx, { actorId: user.id, action: 'HANDOVER_PROVIDER_CONFIRMED', entity: 'Reservation', entityId: r.id });
  });
  if (r.task?.status === 'ACCEPTED') await announceTask('task.picked_up', r.task.id);
  return prisma.reservation.findUnique({ where: { id: r.id }, include: reservationInclude });
}

// Both sides confirmed: the food is collected.
export async function completeHandover(tx, r, now, actorId = null) {
  const { count } = await tx.reservation.updateMany({ where: { id: r.id, status: 'CONFIRMED' }, data: { status: 'COLLECTED', collectedAt: now } });
  if (!count) return false;
  await markCollected(tx, r.listingId, r.quantity, now);
  if (r.task && !['CANCELLED', 'DELIVERED'].includes(r.task.status)) {
    await tx.collectionTask.update({ where: { id: r.task.id }, data: { status: 'DELIVERED', deliveredAt: r.task.deliveredAt ?? now } });
  }
  // Close the listing once nothing is left or held.
  await tx.foodListing.updateMany({
    where: { id: r.listingId, status: 'ACTIVE', quantityAvailable: 0, quantityReserved: 0 },
    data: { status: 'CLOSED' },
  });
  await notify(tx, r.listing.provider.userId, 'handover.completed',
    `${r.quantity} ${r.listing.unit} of "${r.listing.title}" reached ${displayName(r.requester)}. Thank you!`, `/provider/listings/${r.listingId}`);
  await audit(tx, { actorId, action: 'HANDOVER_COMPLETED', entity: 'Reservation', entityId: r.id });
  return true;
}

export async function confirmReceived(user, reservationId) {
  const now = clockNow();
  const r = await ownReservation(user, reservationId);
  if (r.status !== 'CONFIRMED') throw conflict('NOT_CONFIRMED', 'This reservation is not waiting for handover.');
  if (!r.handover?.providerConfirmed) throw conflict('NOT_HANDED_OVER', 'The provider has not checked your collection code yet.');

  const completed = await prisma.$transaction(async (tx) => {
    await tx.handoverRecord.update({ where: { id: r.handover.id }, data: { recipientConfirmed: true, recipientConfirmedAt: now } });
    await audit(tx, { actorId: user.id, action: 'HANDOVER_RECIPIENT_CONFIRMED', entity: 'Reservation', entityId: r.id });
    return completeHandover(tx, { ...r, requester: user }, now, user.id);
  });
  // A double tap: only the request that completed the handover tells everyone.
  if (completed) await announceCollected(r.id, { taskWasDelivered: r.task?.status === 'DELIVERED' });
  return prisma.reservation.findUnique({ where: { id: r.id }, include: reservationInclude });
}
