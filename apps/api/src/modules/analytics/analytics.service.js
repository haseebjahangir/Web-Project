// Analytics and impact dashboard (module M6, FR10).
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { startOfLocalDay } from '../allocation/rules.js';

const DAY = minutes(60 * 24);
const n = (v) => Number(v ?? 0);
const published = { status: { notIn: ['DRAFT', 'REMOVED'] } };
const sums = { quantityTotal: true, quantityCollected: true, quantityExpired: true, quantityReserved: true, quantityAvailable: true };

// A provider's public impact record: how much of what they listed reached people.
export async function providerImpact(providerId) {
  const where = { ...published, providerId };
  const [agg, recipients] = await Promise.all([
    prisma.foodListing.aggregate({ where, _sum: sums, _count: { _all: true } }),
    prisma.reservation.findMany({ where: { status: 'COLLECTED', listing: where }, distinct: ['requesterId'], select: { requesterId: true } }),
  ]);
  return {
    listed: n(agg._sum.quantityTotal), collected: n(agg._sum.quantityCollected), expired: n(agg._sum.quantityExpired),
    listings: agg._count._all, recipients: recipients.length,
  };
}

export async function platformStats() {
  const now = clockNow();
  const today = startOfLocalDay(now);
  const from = new Date(today - 13 * DAY);

  const [agg, active, recent, byProviderRaw, byModeRaw, providers, volunteerRows, counts] = await Promise.all([
    prisma.foodListing.aggregate({ where: published, _sum: sums }),
    prisma.foodListing.aggregate({ where: { status: 'ACTIVE' }, _sum: { quantityAvailable: true }, _count: { _all: true } }),
    prisma.foodListing.findMany({ where: { ...published, listedAt: { gte: from } }, select: { listedAt: true, quantityTotal: true, quantityCollected: true, quantityExpired: true } }),
    prisma.foodListing.groupBy({ by: ['providerId'], where: published, _sum: { quantityTotal: true, quantityCollected: true } }),
    prisma.foodListing.groupBy({ by: ['mode'], where: published, _sum: { quantityTotal: true, quantityCollected: true } }),
    prisma.foodProvider.findMany({ select: { id: true, userId: true, businessName: true } }),
    prisma.volunteer.findMany({ include: { user: { select: { id: true, name: true } }, tasks: { select: { status: true } } } }),
    Promise.all([
      prisma.foodProvider.count({ where: { verificationStatus: 'APPROVED' } }),
      prisma.organization.count({ where: { verificationStatus: 'APPROVED' } }),
      prisma.user.count({ where: { role: 'RECIPIENT' } }),
      prisma.user.count({ where: { role: 'VOLUNTEER' } }),
      prisma.foodProvider.count({ where: { verificationStatus: 'PENDING' } }),
      prisma.organization.count({ where: { verificationStatus: 'PENDING' } }),
      prisma.feedbackReport.count({ where: { status: 'OPEN' } }),
      prisma.collectionTask.count({ where: { status: 'OPEN' } }),
      prisma.reservation.count({ where: { status: 'NO_SHOW', updatedAt: { gte: new Date(now - 30 * DAY) } } }),
    ]),
  ]);

  const s = agg._sum;
  const totals = {
    listed: n(s.quantityTotal), collected: n(s.quantityCollected), expired: n(s.quantityExpired),
    reserved: n(s.quantityReserved), available: n(active._sum.quantityAvailable),
  };
  // Of the food whose fate is known, how much was collected.
  totals.rescueRate = totals.collected + totals.expired ? totals.collected / (totals.collected + totals.expired) : 0;

  const days = [];
  for (let i = 13; i >= 0; i -= 1) {
    const start = today - i * DAY;
    const inDay = recent.filter((l) => l.listedAt >= start && l.listedAt < start + DAY);
    const sum = (k) => inDay.reduce((acc, l) => acc + l[k], 0);
    days.push({ day: new Date(start).toISOString(), collected: sum('quantityCollected'), expired: sum('quantityExpired'), listed: sum('quantityTotal') });
  }

  const providerById = Object.fromEntries(providers.map((p) => [p.id, p]));
  const byProvider = byProviderRaw
    .map((p) => ({ id: providerById[p.providerId].userId, name: providerById[p.providerId].businessName, listed: n(p._sum.quantityTotal), collected: n(p._sum.quantityCollected) }))
    .filter((p) => p.listed > 0)
    .sort((a, b) => b.collected - a.collected);

  const volunteers = volunteerRows.map((v) => ({
    id: v.user.id, name: v.user.name,
    delivered: v.tasks.filter((t) => t.status === 'DELIVERED').length,
    active: v.tasks.filter((t) => ['ACCEPTED', 'PICKED_UP'].includes(t.status)).length,
  })).sort((a, b) => b.delivered - a.delivered);

  const byMode = ['DONATION', 'RESCUE_DEAL'].map((mode) => {
    const m = byModeRaw.find((x) => x.mode === mode);
    return { mode, listed: n(m?._sum.quantityTotal), collected: n(m?._sum.quantityCollected) };
  });

  const [prov, orgs, individuals, vols, pendP, pendO, openReports, openTasks, noShows30d] = counts;
  return {
    totals, days, byProvider, volunteers, byMode,
    counts: {
      activeListings: active._count._all, providers: prov, organizations: orgs, individuals, volunteers: vols,
      pendingVerifications: pendP + pendO, openReports, openTasks, noShows30d,
    },
  };
}
