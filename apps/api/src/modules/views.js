// Turns database rows into the JSON shapes the web app uses. Keeping this in
// one file means the database can change without breaking the pages.
import { RULES } from '@foodloop/shared';
import { explainAllocation } from '@foodloop/shared/reasons';
import { pointFor } from '@foodloop/shared/geo';
import { prisma } from '../lib/prisma.js';
import { now as clockNow, minutes } from '../lib/clock.js';
import { priorityEndsAt, capLiftsAt } from './allocation/rules.js';

// ---------------------------------------------------------------------------
// Prisma "include" blocks that fetch what each view needs
// ---------------------------------------------------------------------------

export const userInclude = { provider: true, organization: true, volunteer: true };

export const listingInclude = {
  provider: { select: { userId: true, businessName: true, area: true, address: true, lat: true, lng: true, ratingSum: true, ratingCount: true, ratingDescribed: true, ratingTimed: true, ratingOnTime: true } },
  _count: { select: { reservations: { where: { status: 'QUEUED' } } } },
};

export const reservationInclude = {
  listing: { include: listingInclude },
  requester: { include: userInclude },
  handover: true,
  rating: true,
  task: { include: { volunteer: { include: { user: { select: { id: true, name: true, phone: true } } } } } },
};

export const taskInclude = { volunteer: { include: { user: { select: { id: true, name: true } } } }, reservation: { include: reservationInclude } };

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export function displayName(u) {
  return u?.provider?.businessName || u?.organization?.name || u?.name;
}

export function isVerified(u) {
  if (u.role === 'PROVIDER') return u.provider?.verificationStatus === 'APPROVED';
  if (u.role === 'ORGANIZATION') return u.organization?.verificationStatus === 'APPROVED';
  return true;
}

export function isBlocked(u, now = clockNow()) {
  return Boolean(u.blockedUntil && u.blockedUntil > now);
}

function profileOf(u) {
  if (u.provider) {
    const p = u.provider;
    return {
      businessName: p.businessName, businessType: p.businessType, address: p.address, timezone: p.timezone,
      verificationStatus: p.verificationStatus, verifiedAt: p.verifiedAt, rejectionReason: p.rejectionReason,
      rating: providerRating(p),
    };
  }
  if (u.organization) {
    const o = u.organization;
    return {
      orgName: o.name, regNo: o.registrationNo, address: o.address, capacity: o.capacity,
      verificationStatus: o.verificationStatus, verifiedAt: o.verifiedAt, rejectionReason: o.rejectionReason,
    };
  }
  if (u.volunteer) return { capacity: u.volunteer.maxPortions, available: u.volunteer.available, showFirstName: u.volunteer.showFirstName };
  return {};
}

// Never includes the password hash.
export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone ?? '', area: u.area ?? '',
    status: u.status, createdAt: u.createdAt, blockedUntil: u.blockedUntil,
    profile: profileOf(u),
    displayName: displayName(u),
    // Where distances are measured from: the map point they set, else their sector centre.
    point: pointFor({ ...(u.provider ?? u.organization ?? u.volunteer ?? {}), area: u.area }),
    isVerified: isVerified(u),
    isBlocked: isBlocked(u),
    alertsNearby: Boolean(u.alertsNearby),
  };
}

// No-shows in the last 30 days that still count (not cleared by an admin).
export function strikeWhere(userId, now = clockNow()) {
  return {
    requesterId: userId,
    status: 'NO_SHOW',
    updatedAt: { gte: new Date(now.getTime() - minutes(60 * 24 * 30)) },
  };
}

export async function strikeCount(user, db = prisma, now = clockNow()) {
  const where = strikeWhere(user.id, now);
  if (user.strikesClearedAt) where.updatedAt.gt = user.strikesClearedAt;
  return db.reservation.count({ where });
}

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

export function listingView(l) {
  return {
    id: l.id,
    providerId: l.provider.userId,
    title: l.title,
    description: l.description ?? '',
    category: l.category,
    mode: l.mode,
    price: l.price,
    originalPrice: l.originalPrice,
    unit: l.unit,
    quantityTotal: l.quantityTotal,
    quantityAvailable: l.quantityAvailable,
    quantityReserved: l.quantityReserved,
    quantityCollected: l.quantityCollected,
    quantityExpired: l.quantityExpired,
    dietary: l.dietaryTags,
    allergens: l.allergens,
    handlingNotes: l.handlingNotes ?? '',
    area: l.area,
    address: l.address,
    timezone: l.timezone,
    listedAt: l.listedAt,
    pickupStart: l.pickupStart,
    deadline: l.deadline,
    status: l.status,
    windowClosed: l.windowClosed,
    templateId: l.scheduleId,
    photo: l.imageUrl,
    provider: { id: l.provider.userId, name: l.provider.businessName, area: l.provider.area, ...pointFor(l.provider), rating: providerRating(l.provider) },
    priorityEndsAt: l.mode === 'DONATION' ? priorityEndsAt(l.listedAt, l.deadline) : null,
    capLiftsAt: capLiftsAt(l.listedAt, l.deadline),
    queuedCount: l._count?.reservations ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Reservations and tasks
// ---------------------------------------------------------------------------

// showCode: only the requester and the volunteer who accepted the pickup see it.
/** { average (1 decimal), count, asDescribedPct } or null before the first rating. Never who rated. */
export function providerRating(p) {
  if (!p?.ratingCount) return null;
  return {
    average: Math.round((p.ratingSum / p.ratingCount) * 10) / 10,
    count: p.ratingCount,
    asDescribedPct: Math.round((p.ratingDescribed / p.ratingCount) * 100),
    // Only among those who answered "on time?"; left out until someone has.
    onTimePct: p.ratingTimed ? Math.round((p.ratingOnTime / p.ratingTimed) * 100) : undefined,
  };
}

export function reservationView(r, { showCode = false } = {}) {
  const h = r.handover;
  return {
    id: r.id,
    listingId: r.listingId,
    requesterId: r.requesterId,
    quantity: r.quantity,
    status: r.status,
    score: r.score,
    reasons: reasonsFor(r),
    needsVolunteer: r.needsVolunteer,
    code: showCode && h ? h.collectionCode : null,
    codeAttempts: h?.attempts ?? 0,
    providerConfirmed: h?.providerConfirmed ?? false,
    recipientConfirmed: h?.recipientConfirmed ?? false,
    rejectReason: r.reason,
    createdAt: r.createdAt,
    expiresAt: r.holdExpiresAt,
    confirmedAt: r.confirmedAt,
    collectedAt: r.collectedAt,
    rating: r.rating ? { stars: r.rating.stars, asDescribed: r.rating.asDescribed, note: r.rating.note } : null,
    listing: r.listing ? listingView(r.listing) : null,
    requester: r.requester
      ? { id: r.requester.id, name: displayName(r.requester), role: r.requester.role, area: r.requester.area, phone: r.requester.phone }
      : null,
    task: r.task ? taskSummary(r.task) : null,
  };
}

// Plain-language explanation of an allocation, for reservations that went through a priority window.
function reasonsFor(r) {
  const p = r.scoreParts;
  if (!p || !r.requester) return null;
  const granted = r.status === 'REJECTED' ? 0 : r.quantity;
  return explainAllocation({ name: displayName(r.requester), parts: p, strikes: p.strikes, requested: p.requested, granted, rank: p.rank, unit: r.listing?.unit });
}

function taskSummary(t) {
  return {
    id: t.id,
    reservationId: t.reservationId,
    volunteerId: t.volunteer?.userId ?? null,
    status: t.status,
    createdAt: t.createdAt,
    acceptedAt: t.acceptedAt,
    pickedUpAt: t.pickedUpAt,
    deliveredAt: t.deliveredAt,
    volunteer: t.volunteer ? { id: t.volunteer.userId, name: t.volunteer.user?.name, phone: t.volunteer.user?.phone } : null,
  };
}

export function taskView(t, viewer) {
  const mine = viewer && t.volunteer?.userId === viewer.id;
  return { ...taskSummary(t), reservation: reservationView(t.reservation, { showCode: mine }) };
}

export function templateView(s, providerUserId) {
  return {
    id: s.id, providerId: providerUserId, title: s.title, category: s.category, mode: s.mode,
    unit: s.unit, quantity: s.quantity, dietary: s.dietaryTags, allergens: s.allergens,
    price: s.price, originalPrice: s.originalPrice, handlingNotes: s.handlingNotes ?? '',
    postAt: s.publishTime, pickupMinutes: s.pickupMinutes, days: s.daysOfWeek, active: s.active,
    lastPostedOn: s.lastPublishedOn,
  };
}

export const HOLD_MINUTES = RULES.HOLD_MINUTES;
