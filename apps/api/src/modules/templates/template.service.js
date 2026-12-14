// Recurring surplus templates: the answer to "nobody updates inventory at 3 a.m."
// At the provider's usual time the server posts a DRAFT listing from the
// template; the provider only checks the quantity and taps Publish.
// Drafts are never public, and lapse unseen if nobody confirms them.
import { RULES } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { now as clockNow, minutes } from '../../lib/clock.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { zonedParts, zonedTimeToUtc } from '../../lib/time.js';
import { listingData } from '../listings/listing.service.js';

// Is a template due right now? Returns the post time and deadline, or null.
export function dueOccurrence(tpl, timeZone, now) {
  if (!tpl.active) return null;
  const local = zonedParts(now, timeZone);
  if (!tpl.daysOfWeek.includes(local.weekday) || tpl.lastPublishedOn === local.date) return null;
  const postAt = zonedTimeToUtc(local.date, tpl.publishTime, timeZone);
  const deadline = new Date(postAt.getTime() + minutes(tpl.pickupMinutes));
  // Not yet time, or so late that there would be under 15 minutes to collect.
  if (now < postAt || deadline - now < minutes(RULES.MIN_LISTING_MINUTES)) return null;
  return { localDate: local.date, deadline };
}

export async function createDraft(tpl, provider, now, deadline, localDate) {
  return prisma.$transaction(async (tx) => {
    // Claiming the day first means two job runs can never post the same draft twice.
    if (localDate) {
      const { count } = await tx.surplusSchedule.updateMany({
        where: { id: tpl.id, OR: [{ lastPublishedOn: null }, { lastPublishedOn: { not: localDate } }] },
        data: { lastPublishedOn: localDate },
      });
      if (!count) return null;
    }
    const listing = await tx.foodListing.create({
      data: {
        ...listingData(provider, {
          title: tpl.title, description: tpl.description, category: tpl.category, mode: tpl.mode, price: tpl.price,
          originalPrice: tpl.originalPrice, unit: tpl.unit, quantityTotal: tpl.quantity, dietary: tpl.dietaryTags,
          allergens: tpl.allergens, handlingNotes: tpl.handlingNotes,
        }, now, deadline),
        status: 'DRAFT',
        windowClosed: false,
        scheduleId: tpl.id,
      },
    });
    await notify(tx, provider.userId, 'listing.draft',
      `Tonight's "${tpl.title}" is ready as a draft (${tpl.quantity} ${tpl.unit}). Check the quantity and publish it.`, `/provider/listings/${listing.id}`);
    await audit(tx, { action: 'DRAFT_POSTED', entity: 'FoodListing', entityId: listing.id, details: { templateId: tpl.id } });
    return listing;
  });
}

export async function postDueDrafts() {
  const now = clockNow();
  const templates = await prisma.surplusSchedule.findMany({ where: { active: true }, include: { provider: true } });
  let posted = 0;
  for (const tpl of templates) {
    if (tpl.provider.verificationStatus !== 'APPROVED') continue;
    const due = dueOccurrence(tpl, tpl.provider.timezone, now);
    if (due && (await createDraft(tpl, tpl.provider, now, due.deadline, due.localDate))) posted += 1;
  }
  return posted;
}

// "Post a draft now" from the Schedules page, for testing a template.
export function runNow(tpl, provider) {
  const now = clockNow();
  return createDraft(tpl, provider, now, new Date(now.getTime() + minutes(tpl.pickupMinutes)), null);
}
