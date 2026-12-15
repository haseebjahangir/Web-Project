// Demo data is relative to when it was loaded, so after a few hours every
// listing has expired and the site looks empty. On start-up in demo mode the
// API reloads it when nothing is live any more.
import { prisma } from './prisma.js';
import { now } from './clock.js';

export async function ensureFreshDemo(db = prisma) {
  const live = await db.foodListing.count({ where: { status: 'ACTIVE', deadline: { gt: now() } } });
  if (live > 0) return false;
  const { seed } = await import('../../prisma/seed.js');
  await seed(db);
  return true;
}
