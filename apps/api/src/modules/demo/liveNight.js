// Live Night (#5): a scripted evening for the viva. Every beat calls the same
// service functions the routes use, as the seeded users, so what the audience
// sees on the map is the real system working, not an animation.
import { prisma } from '../../lib/prisma.js';
import { advanceClock, now as clockNow } from '../../lib/clock.js';
import { conflict } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';
import { runAllJobs } from '../../jobs/index.js';
import { userInclude } from '../views.js';
import { createListing } from '../listings/listing.service.js';
import { requestPortions, confirmPickup, verifyCollectionCode, confirmReceived } from '../allocation/reservation.service.js';
import { acceptTask, setTaskStatus } from '../tasks/task.service.js';

const MIN = 60_000;
const at = (mins) => new Date(clockNow().getTime() + mins * MIN).toISOString();

const user = (prefix) => prisma.user.findUniqueOrThrow({ where: { email: `${prefix}@foodloop.test` }, include: userInclude });
const reservationOf = (listingId, prefix) =>
  prisma.reservation.findFirstOrThrow({ where: { listingId, requester: { email: `${prefix}@foodloop.test` } }, include: { handover: true, task: true } });

// Seconds from the start, a caption for the audience, and what happens.
const BEATS = [
  [0, 'Early evening. Karachi Grill posts 40 portions of biryani.', async (s) => {
    const { seed } = await import('../../../prisma/seed.js');
    await seed(prisma, { tonight: false });
    s.grill = await user('karachigrill');
    s.bakery = await user('crust');
    s.biryani = await createListing(s.grill, {
      title: 'Chicken biryani', category: 'Cooked meals', mode: 'DONATION', quantityTotal: 40, deadline: at(180),
      description: 'Lunch buffet surplus, packed in foil trays.', dietary: ['Halal'],
    });
  }],
  [6, 'Crust & Crumb puts croissants on a rescue deal.', async (s) => {
    s.croissants = await createListing(s.bakery, {
      title: 'Butter croissants', category: 'Bakery', mode: 'RESCUE_DEAL', price: 80, originalPrice: 200, unit: 'items', quantityTotal: 6,
      deadline: at(120), dietary: ['Halal', 'Vegetarian'], allergens: ['Gluten', 'Dairy', 'Eggs'],
    });
  }],
  [10, 'Karachi Grill also posts daal chawal. Nobody will claim it in time.', async (s) => {
    // Outlives the priority window jump below; the last clock beat closes it.
    s.daal = await createListing(s.grill, {
      title: 'Daal chawal', category: 'Cooked meals', mode: 'DONATION', quantityTotal: 30, deadline: at(60), dietary: ['Halal', 'Vegetarian', 'Vegan'],
    });
  }],
  [16, 'Rizq Community Kitchen joins the queue for the biryani.', async (s) => {
    s.rizq = await user('rizq');
    await requestPortions(s.rizq, s.biryani, 24);
  }],
  [20, 'Hope Community Food Bank joins the queue too.', async (s) => {
    s.hope = await user('hope');
    await requestPortions(s.hope, s.biryani, 24);
  }],
  [26, 'The priority hour ends. FoodLoop decides who gets what, and says why.', async (s) => {
    const l = await prisma.foodListing.findUniqueOrThrow({ where: { id: s.biryani } });
    advanceClock((l.fairShareEndsAt.getTime() - clockNow().getTime()) / MIN + 1);
    await runAllJobs();
  }],
  [34, 'Rizq will collect. Hope asks for a volunteer.', async (s) => {
    await confirmPickup(s.rizq, (await reservationOf(s.biryani, 'rizq')).id, false);
    await confirmPickup(s.hope, (await reservationOf(s.biryani, 'hope')).id, true);
  }],
  [40, 'A volunteer takes the pickup for Hope.', async (s) => {
    s.ahmad = await user('volunteer');
    await acceptTask(s.ahmad, (await reservationOf(s.biryani, 'hope')).task.id);
  }],
  [46, 'A neighbour reserves two croissants at 60% off.', async (s) => {
    s.ayesha = await user('ayesha');
    const r = await requestPortions(s.ayesha, s.croissants, 2);
    await confirmPickup(s.ayesha, r.id ?? (await reservationOf(s.croissants, 'ayesha')).id, false);
  }],
  [52, 'The volunteer shows the code at Karachi Grill and heads off.', async (s) => {
    const r = await reservationOf(s.biryani, 'hope');
    await verifyCollectionCode(s.grill, r.id, r.handover.collectionCode);
  }],
  [58, 'The neighbour collects the croissants.', async (s) => {
    const r = await reservationOf(s.croissants, 'ayesha');
    await verifyCollectionCode(s.bakery, r.id, r.handover.collectionCode);
  }],
  [62, 'The neighbour confirms receiving them. That food is saved.', async (s) => {
    await confirmReceived(s.ayesha, (await reservationOf(s.croissants, 'ayesha')).id);
  }],
  [70, 'The volunteer delivers to Hope, and Hope confirms.', async (s) => {
    const r = await reservationOf(s.biryani, 'hope');
    await setTaskStatus(s.ahmad, r.task.id, 'DELIVERED');
    await confirmReceived(s.hope, r.id);
  }],
  [78, 'Rizq collects its share of the biryani.', async (s) => {
    const r = await reservationOf(s.biryani, 'rizq');
    await verifyCollectionCode(s.grill, r.id, r.handover.collectionCode);
    await confirmReceived(s.rizq, r.id);
  }],
  [84, 'The daal chawal reaches its deadline unclaimed and closes.', async (s) => {
    const l = await prisma.foodListing.findUniqueOrThrow({ where: { id: s.daal } });
    advanceClock((l.deadline.getTime() - clockNow().getTime()) / MIN + 1);
    await runAllJobs();
  }],
  [90, "That's one night in Islamabad.", async () => {}],
];

let run = null; // { stopped, wake, done, index, label, error }

export function liveNightStatus() {
  return { running: Boolean(run && !run.finished), index: run?.index ?? 0, total: BEATS.length, label: run?.label ?? null, error: run?.error ?? null };
}

export async function startLiveNight({ speed = 1 } = {}) {
  if (run && !run.finished) throw conflict('LIVE_NIGHT_RUNNING', 'Live Night is already playing.');
  const me = { stopped: false, finished: false, index: 0, label: null, error: null, wake: null };
  run = me;
  me.done = play(me, speed);
}

export function stopLiveNight() {
  if (!run || run.finished) return;
  run.stopped = true;
  run.wake?.();
}

/** Resolves when the current run (if any) has finished. */
export function waitForLiveNight() {
  return run?.done ?? Promise.resolve();
}

function pause(me, ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    me.wake = () => { clearTimeout(t); resolve(); };
  });
}

async function play(me, speed) {
  const state = {};
  let elapsed = 0;
  try {
    publish('livenight.step', { index: 0, total: BEATS.length, label: 'Setting the stage…', clearing: true });
    for (const [i, [second, label, beat]] of BEATS.entries()) {
      await pause(me, ((second - elapsed) * 1000) / speed);
      elapsed = second;
      if (me.stopped) {
        // Tell every open map, so no screen keeps the caption of a run that is over.
        publish('livenight.step', { index: me.index, total: BEATS.length, label: 'Live Night stopped.', stopped: true });
        break;
      }
      await beat(state);
      me.index = i + 1;
      me.label = label;
      publish('livenight.step', { index: i + 1, total: BEATS.length, label, reset: i === 0 });
    }
  } catch (e) {
    me.error = e.message;
    console.error('[live-night] beat failed:', e);
    publish('livenight.step', { index: me.index, total: BEATS.length, label: 'Live Night stopped: something went wrong.', error: true });
  } finally {
    me.finished = true;
  }
}
