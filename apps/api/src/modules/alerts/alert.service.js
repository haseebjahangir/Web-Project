// Who hears about a new listing: people following its provider or its category, and
// people within NEARBY_KM who opted in. In-app notification for each, plus Web Push
// to each of their browsers that allowed it.
import { distanceKm, pointFor } from '@foodloop/shared/geo';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow } from '../../lib/clock.js';
import { sendPush } from '../../lib/push.js';

export const NEARBY_KM = 3;
const CAN_RESERVE = ['RECIPIENT', 'ORGANIZATION'];
const fmtKm = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`);

const eligible = (now) => ({
  role: { in: CAN_RESERVE },
  status: 'ACTIVE',
  OR: [{ blockedUntil: null }, { blockedUntil: { lte: now } }],
});

export async function alertNewListing(listingId) {
  const now = clockNow();
  const l = await prisma.foodListing.findUnique({ where: { id: listingId }, include: { provider: true } });
  if (!l || l.status !== 'ACTIVE') return [];
  const at = pointFor(l.provider);
  const base = eligible(now);

  const [followers, neighbours] = await Promise.all([
    prisma.user.findMany({
      where: { ...base, follows: { some: { OR: [{ providerUserId: l.provider.userId }, { category: l.category }] } } },
      include: { organization: true, volunteer: true },
    }),
    prisma.user.findMany({ where: { ...base, alertsNearby: true }, include: { organization: true, volunteer: true } }),
  ]);

  const reasons = new Map(); // userId -> text explaining why they hear about it
  for (const u of followers) reasons.set(u.id, `from ${l.provider.businessName}, which you follow`);
  for (const u of neighbours) {
    if (reasons.has(u.id)) continue;
    const km = distanceKm(at, pointFor({ ...(u.organization ?? {}), area: u.organization?.area ?? u.area }));
    // Same sector: distances between sector centres say 0, which reads oddly; say where instead.
    if (km <= NEARBY_KM) reasons.set(u.id, km < 0.5 ? `nearby, in ${l.area}` : `${fmtKm(km)} away`);
  }
  reasons.delete(l.provider.userId);
  // Organizations already got the donation notice for their sector (listing.service): one alert is enough.
  if (l.mode === 'DONATION') {
    for (const u of [...followers, ...neighbours]) if (u.role === 'ORGANIZATION' && u.organization?.area === l.area) reasons.delete(u.id);
  }
  if (!reasons.size) return [];

  const what = `${l.quantityTotal} ${l.unit} of ${l.title}`;
  const deal = l.mode === 'DONATION' ? 'free' : `Rs ${l.price}`;
  const link = `/listings/${l.id}`;
  await prisma.notification.createMany({
    data: [...reasons].map(([userId, why]) => ({ userId, type: 'listing.alert', message: `New: ${what} (${deal}), ${why}.`, link })),
  });

  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: [...reasons.keys()] } } });
  const results = await Promise.all(subs.map(async (s) => {
    const payload = JSON.stringify({ title: `${l.title}: ${deal}`, body: `${what} at ${l.provider.businessName}, ${reasons.get(s.userId)}.`, url: link, tag: `listing-${l.id}` });
    return [s.id, await sendPush(s, payload)];
  }));
  const gone = results.filter(([, r]) => r === 'gone').map(([id]) => id);
  if (gone.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
  return [...reasons.keys()];
}

/** Runs after the response path: a failed alert never fails posting the food. */
export function alertNewListingSafely(listingId) {
  return alertNewListing(listingId).catch((e) => console.error('[alerts] failed:', e.message));
}
