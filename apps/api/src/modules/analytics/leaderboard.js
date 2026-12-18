// Leaderboard and badges (#14). Public ranking of businesses and welfare organizations
// by meals, and volunteers by deliveries. Individuals collecting for themselves are
// never ranked. Volunteers appear as "Volunteer #n" unless they choose to show their
// first name.
import { Router } from 'express';
import { z } from 'zod';
import { impactOf } from '@foodloop/shared/impact';
import { badgesFor } from '@foodloop/shared/badges';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { forbidden } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { monthStart, personalWhere } from './impact.service.js';
import { providerRating } from '../views.js';

export const leaderboardRouter = Router();
const TOP = 10;

const rowOf = (r) => ({ quantity: r.quantity, unit: r.listing.unit, mode: r.listing.mode, price: r.listing.price, originalPrice: r.listing.originalPrice });

function rank(groups, sortKey) {
  return [...groups.values()]
    .sort((a, b) => b[sortKey] - a[sortKey] || b.meals - a.meals || a.name.localeCompare(b.name))
    .slice(0, TOP)
    .map((g, i) => ({ rank: i + 1, ...g }));
}

function add(groups, key, base, r) {
  const g = groups.get(key) ?? { ...base, rows: [] };
  g.rows.push(rowOf(r));
  groups.set(key, g);
}

const finish = (groups, extra = () => ({})) => new Map([...groups].map(([k, { rows, ...g }]) => {
  const { meals, kg } = impactOf(rows);
  return [k, { ...g, meals, kg, ...extra(rows) }];
}));

export async function leaderboard(period = 'month') {
  const since = period === 'all' ? null : monthStart(clockNow());
  const rs = await prisma.reservation.findMany({
    where: { status: 'COLLECTED', ...(since && { collectedAt: { gte: since } }) },
    select: {
      quantity: true,
      listing: { select: { unit: true, mode: true, price: true, originalPrice: true, provider: { select: { id: true, businessName: true, area: true } } } },
      requester: { select: { id: true, role: true, organization: { select: { name: true, area: true } } } },
      task: { select: { status: true, volunteer: { select: { id: true, showFirstName: true, user: { select: { name: true } } } } } },
    },
  });
  const providers = new Map();
  const orgs = new Map();
  const volunteers = new Map();
  for (const r of rs) {
    const p = r.listing.provider;
    add(providers, p.id, { name: p.businessName, area: p.area }, r);
    if (r.requester.role === 'ORGANIZATION' && r.requester.organization) {
      add(orgs, r.requester.id, { name: r.requester.organization.name, area: r.requester.organization.area }, r);
    }
    const v = r.task?.status === 'DELIVERED' ? r.task.volunteer : null;
    if (v) {
      const name = v.showFirstName ? v.user.name.trim().split(/\s+/)[0] : `Volunteer #${v.id}`;
      add(volunteers, v.id, { name }, r);
    }
  }
  return {
    period: since ? 'month' : 'all',
    since: since?.toISOString() ?? null,
    providers: rank(finish(providers), 'meals'),
    organizations: rank(finish(orgs), 'meals'),
    volunteers: rank(finish(volunteers, (rows) => ({ deliveries: rows.length })), 'deliveries'),
  };
}

export async function myBadges(user) {
  const where = personalWhere(user);
  if (!where) throw forbidden('Badges are for people who give, collect or deliver food.');
  const rs = await prisma.reservation.findMany({
    where: { ...where, status: 'COLLECTED' },
    select: { quantity: true, collectedAt: true, listing: { select: { unit: true, mode: true, price: true, originalPrice: true } } },
  });
  const days = new Set(rs.map((r) => new Date(r.collectedAt.getTime() + minutes(300)).toISOString().slice(0, 10))).size;
  const { meals } = impactOf(rs.map(rowOf));
  return badgesFor({ role: user.role, meals, count: rs.length, days, rating: user.provider ? providerRating(user.provider) : null });
}

leaderboardRouter.get('/leaderboard', async (req, res) => {
  res.json(await leaderboard(req.query.period === 'all' ? 'all' : 'month'));
});

leaderboardRouter.get('/me/badges', requireAuth, async (req, res) => {
  res.json({ badges: await myBadges(req.user) });
});

leaderboardRouter.patch('/me/leaderboard', requireAuth, requireRole('VOLUNTEER'),
  validate({ body: z.object({ showFirstName: z.boolean() }) }), async (req, res) => {
    const v = await prisma.volunteer.update({ where: { userId: req.user.id }, data: { showFirstName: req.valid.body.showFirstName } });
    res.json({ showFirstName: v.showFirstName });
  });
