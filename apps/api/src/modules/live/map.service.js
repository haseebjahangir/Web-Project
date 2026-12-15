// Snapshot of the live map: who has food, which organizations are waiting,
// and which pickups are on the road. Live events update it from here on.
import { prisma } from '../../lib/prisma.js';
import { now } from '../../lib/clock.js';
import { liveNightStatus } from '../demo/liveNight.js';
import { publicListing, publicOrg, publicProvider, publicTask, taskJourneyInclude } from './payloads.js';

export async function mapSnapshot() {
  const [providers, orgs, queued, tasks] = await Promise.all([
    prisma.foodProvider.findMany({
      where: { verificationStatus: 'APPROVED' },
      include: { listings: { where: { status: 'ACTIVE' }, orderBy: { deadline: 'asc' } } },
    }),
    prisma.organization.findMany({ where: { verificationStatus: 'APPROVED' } }),
    prisma.reservation.groupBy({ by: ['requesterId'], where: { status: 'QUEUED' }, _count: { _all: true } }),
    prisma.collectionTask.findMany({ where: { status: { in: ['ACCEPTED', 'PICKED_UP'] }, reservation: { status: 'CONFIRMED' } }, include: taskJourneyInclude }),
  ]);

  const queuedBy = new Map(queued.map((q) => [q.requesterId, q._count._all]));
  return {
    now: now().toISOString(),
    // Lets a reconnecting map drop a Live Night caption left over from a run that ended (or an API restart).
    liveNightRunning: liveNightStatus().running,
    providers: providers
      .map((p) => ({ ...publicProvider(p), listings: p.listings.map((l) => publicListing({ ...l, provider: undefined })) }))
      .filter((p) => p.lat !== null),
    organizations: orgs
      .map((o) => ({ ...publicOrg(o), queued: queuedBy.get(o.userId) ?? 0 }))
      .filter((o) => o.lat !== null),
    tasks: tasks.map(publicTask),
  };
}
