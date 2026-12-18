// Surplus food management (module M2) and listing-level safety rules (M5).
import { RULES } from '@foodloop/shared';
import { alertNewListingSafely } from '../alerts/alert.service.js';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { conflict, forbidden, invalid, notFound } from '../../lib/errors.js';
import { priorityEndsAt } from '../allocation/rules.js';
import { returnPortions, lockListing, tellNextWaiter } from '../allocation/reservation.service.js';
import { announceListing } from '../live/announce.js';

export function deadlineProblem(deadline, now) {
  if (deadline.getTime() <= now.getTime() + minutes(RULES.MIN_LISTING_MINUTES)) {
    return `The collection deadline must be at least ${RULES.MIN_LISTING_MINUTES} minutes from now.`;
  }
  if (deadline.getTime() > now.getTime() + minutes(60 * RULES.MAX_LISTING_HOURS)) {
    return `Surplus food should be collected within ${RULES.MAX_LISTING_HOURS} hours.`;
  }
  return null;
}

// Fields shared by new listings, reposts and template drafts.
export function listingData(provider, d, now, deadline) {
  const rescue = d.mode === 'RESCUE_DEAL';
  return {
    providerId: provider.id,
    title: d.title,
    description: d.description || null,
    category: d.category,
    mode: d.mode || 'DONATION',
    price: rescue ? d.price : 0,
    originalPrice: rescue ? d.originalPrice : null,
    unit: d.unit || 'portions',
    quantityTotal: d.quantityTotal,
    quantityAvailable: d.quantityTotal,
    listedAt: now,
    pickupStart: now,
    deadline,
    fairShareEndsAt: rescue ? null : priorityEndsAt(now, deadline),
    windowClosed: rescue, // rescue deals have no priority window
    address: d.address || provider.address,
    area: d.area || provider.area,
    timezone: provider.timezone,
    dietaryTags: d.dietary ?? [],
    allergens: d.allergens ?? [],
    handlingNotes: d.handlingNotes || null,
  };
}

async function announceDonation(tx, listing) {
  if (listing.mode !== 'DONATION') return;
  const orgs = await tx.organization.findMany({
    where: { verificationStatus: 'APPROVED', area: listing.area, user: { status: 'ACTIVE' } }, select: { userId: true },
  });
  await tx.notification.createMany({
    data: orgs.map((o) => ({
      userId: o.userId, type: 'listing.new',
      message: `New donation in ${listing.area}: ${listing.quantityTotal} ${listing.unit} of "${listing.title}". Organizations get first pick.`,
      link: `/listings/${listing.id}`,
    })),
  });
}

export async function createListing(user, d) {
  const [id] = await createListings(user, [d], (_i, field) => field);
  return id;
}

/**
 * Posts several listings in one transaction: all of them or none (#15). A bad
 * deadline names its row through fieldName(index, field).
 */
export async function createListings(user, rows, fieldName = (i, field) => `listings.${i}.${field}`) {
  const now = clockNow();
  const problems = {};
  rows.forEach((d, i) => {
    const problem = deadlineProblem(new Date(d.deadline), now);
    if (problem) problems[fieldName(i, 'deadline')] = problem;
  });
  if (Object.keys(problems).length) throw invalid(problems);
  const ids = await prisma.$transaction(async (tx) => {
    const created = [];
    for (const d of rows) {
      const listing = await tx.foodListing.create({ data: listingData(user.provider, d, now, new Date(d.deadline)) });
      await announceDonation(tx, listing);
      await audit(tx, { actorId: user.id, action: 'LISTING_CREATED', entity: 'FoodListing', entityId: listing.id, details: { mode: listing.mode, quantity: listing.quantityTotal } });
      created.push(listing.id);
    }
    return created;
  });
  for (const id of ids) {
    await announceListing('listing.posted', id);
    await alertNewListingSafely(id);
  }
  return ids;
}

export async function ownListing(user, id) {
  const listing = await prisma.foodListing.findUnique({ where: { id } });
  if (!listing || listing.status === 'REMOVED') throw notFound('Listing');
  if (listing.providerId !== user.provider?.id) throw forbidden('This listing belongs to another provider.');
  return listing;
}

// Edit text, deadline or quantity. Quantity can go down to what is already
// reserved or collected ("only 5 left"), or up if more turned up.
export async function updateListing(user, id, d) {
  const now = clockNow();
  await ownListing(user, id);
  await prisma.$transaction(async (tx) => {
    const l = await lockListing(tx, id);
    if (!['ACTIVE', 'DRAFT', 'PAUSED'].includes(l.status)) throw conflict('CLOSED', 'Closed listings cannot be edited.');
    const data = {};
    for (const [from, to] of [['title', 'title'], ['description', 'description'], ['category', 'category'], ['unit', 'unit'],
      ['dietary', 'dietaryTags'], ['allergens', 'allergens'], ['handlingNotes', 'handlingNotes']]) {
      if (d[from] !== undefined) data[to] = d[from];
    }
    if (d.deadline !== undefined) {
      const deadline = new Date(d.deadline);
      const problem = deadlineProblem(deadline, now);
      if (problem) throw invalid({ deadline: problem });
      data.deadline = deadline;
    }
    if (l.mode === 'RESCUE_DEAL' && (d.price !== undefined || d.originalPrice !== undefined)) {
      const price = d.price ?? l.price;
      const original = d.originalPrice ?? l.originalPrice;
      if (!(price > 0) || price > original * (1 - RULES.MIN_DISCOUNT)) throw invalid({ price: 'Rescue deals must be at least 50% off the normal price.' });
      data.price = price;
      data.originalPrice = original;
    }
    if (d.quantityTotal !== undefined) {
      const committed = l.quantityReserved + l.quantityCollected + l.quantityExpired;
      if (d.quantityTotal < committed) {
        throw invalid({ quantityTotal: `${committed} are already reserved or collected, so the total can't go below that.` });
      }
      data.quantityTotal = d.quantityTotal;
      data.quantityAvailable = d.quantityTotal - committed;
    }
    await tx.foodListing.update({ where: { id }, data });
    await audit(tx, { actorId: user.id, action: 'LISTING_UPDATED', entity: 'FoodListing', entityId: id, details: { fields: Object.keys(data).join(', ') } });
  });
  await announceListing('listing.updated', id);
  return id;
}

// A template's draft (or a repost) goes public. The priority window starts now.
export async function publishListing(user, id) {
  const now = clockNow();
  const l = await ownListing(user, id);
  if (l.status !== 'DRAFT') throw conflict('NOT_DRAFT', 'This listing is already published.');
  if (deadlineProblem(l.deadline, now)) throw invalid({ deadline: 'Move the deadline at least 15 minutes ahead before publishing.' }, 'Move the deadline at least 15 minutes ahead before publishing.');
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.foodListing.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        status: 'ACTIVE', listedAt: now, pickupStart: now,
        fairShareEndsAt: l.mode === 'DONATION' ? priorityEndsAt(now, l.deadline) : null,
        windowClosed: l.mode === 'RESCUE_DEAL',
      },
    });
    if (!count) throw conflict('NOT_DRAFT', 'This listing is already published.');
    const listing = await tx.foodListing.findUnique({ where: { id } });
    await announceDonation(tx, listing);
    await audit(tx, { actorId: user.id, action: 'LISTING_PUBLISHED', entity: 'FoodListing', entityId: id });
  });
  await announceListing('listing.posted', id);
  await alertNewListingSafely(id);
  return id;
}

// "Post again": copy an earlier listing as a draft with the same time span.
export async function repostListing(user, id) {
  const now = clockNow();
  const src = await ownListing(user, id);
  const span = Math.max(minutes(60), src.deadline - src.listedAt);
  const deadline = new Date(now.getTime() + Math.min(span, minutes(60 * RULES.MAX_LISTING_HOURS)));
  const copy = await prisma.foodListing.create({
    data: {
      ...listingData(user.provider, {
        title: src.title, description: src.description, category: src.category, mode: src.mode, price: src.price,
        originalPrice: src.originalPrice, unit: src.unit, quantityTotal: src.quantityTotal + 0, dietary: src.dietaryTags,
        allergens: src.allergens, handlingNotes: src.handlingNotes, area: src.area, address: src.address,
      }, now, deadline),
      status: 'DRAFT',
      windowClosed: false,
    },
  });
  await audit(null, { actorId: user.id, action: 'LISTING_REPOSTED', entity: 'FoodListing', entityId: copy.id, details: { from: id } });
  return copy.id;
}

// Removing a listing cancels its open reservations and tells the people affected.
export async function removeListing(actor, id, { reason = 'The provider removed this listing.', byAdmin = false } = {}) {
  const now = clockNow();
  await prisma.$transaction(async (tx) => {
    const listing = await lockListing(tx, id);
    if (listing.status === 'REMOVED') return;
    const active = await tx.reservation.findMany({ where: { listingId: id, status: { in: ['QUEUED', 'HELD', 'CONFIRMED'] } }, include: { task: true } });
    for (const r of active) {
      await tx.reservation.update({ where: { id: r.id }, data: { status: 'CANCELLED', reason } });
      if (r.status !== 'QUEUED') await returnPortions(tx, id, r.quantity, now);
      if (r.task && ['OPEN', 'ACCEPTED'].includes(r.task.status)) await tx.collectionTask.update({ where: { id: r.task.id }, data: { status: 'CANCELLED' } });
      await notify(tx, r.requesterId, 'reservation.cancelled',
        byAdmin ? `"${listing.title}" was removed after a safety report, so your reservation was cancelled.` : `"${listing.title}" was removed by the provider, so your reservation was cancelled.`,
        '/me/reservations');
    }
    const fresh = await tx.foodListing.findUnique({ where: { id } });
    // Food on a removed listing is withdrawn, not wasted, so it leaves the totals.
    await tx.foodListing.update({ where: { id }, data: { status: 'REMOVED', quantityTotal: { decrement: fresh.quantityAvailable }, quantityAvailable: 0 } });
    await audit(tx, { actorId: actor.id, action: byAdmin ? 'LISTING_REMOVED_BY_ADMIN' : 'LISTING_REMOVED', entity: 'FoodListing', entityId: id, details: { cancelled: active.length } });
  });
  await announceListing('listing.updated', id);
}

export async function resumeListing(user, id) {
  const now = clockNow();
  const l = await ownListing(user, id);
  if (l.status !== 'PAUSED') throw conflict('NOT_PAUSED', 'Only paused listings can be resumed.');
  if (l.deadline <= now) throw conflict('LISTING_CLOSED', 'The deadline has passed, so this listing cannot be resumed.');
  await prisma.$transaction(async (tx) => {
    await tx.foodListing.update({ where: { id }, data: { status: 'ACTIVE' } });
    // Portions returned while paused told nobody: tell the next waiter now.
    await tellNextWaiter(tx, id, now);
  });
  await audit(null, { actorId: user.id, action: 'LISTING_RESUMED', entity: 'FoodListing', entityId: id });
  await announceListing('listing.updated', id);
  return id;
}

export { notify };
