// Demo data for the Islamabad pilot. Every person and business is fictional.
// Every account uses the password below. Times are relative to "now", so the
// demo always looks fresh.
//
// Demo cases built in:
//  - "Chicken biryani" is a donation inside its organizations-only priority
//    window, with two food banks queued          → weighted allocation
//  - "Whole-wheat loaves" is a rescue deal Ayesha is holding → hold timer
//  - "Daal chawal" expires 12 minutes after seeding → expiry
//  - "Butter croissants" has 2 left               → conflicting requests
//  - Crust & Crumb's nightly template posted a draft → the 3 a.m. problem
//  - Omar has 2 no-shows, Zainab is blocked       → strikes
//  - One provider and one organization wait for approval → verification
//  - 14 days of history                            → dashboard charts
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resetClock, now as clockNow } from '../src/lib/clock.js';
import { priorityEndsAt } from '../src/modules/allocation/rules.js';
import { zonedParts } from '../src/lib/time.js';
import { AREA_CENTERS } from '@foodloop/shared/geo';

// A generic map point a few hundred metres from the sector centre (not a real address).
const near = (area, dLat, dLng) => ({ lat: +(AREA_CENTERS[area].lat + dLat).toFixed(5), lng: +(AREA_CENTERS[area].lng + dLng).toFixed(5) });

export const DEMO_PASSWORD = 'foodloop123';

// Photos (#7): the team drops pictures into prisma/seed-photos/, named after the
// listing title ("Chicken biryani" → chicken-biryani.jpg). Seeding copies each one
// into uploads/ and attaches it. Listings without a photo show their category art.
const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO_DIR = path.join(here, 'seed-photos');
const UPLOAD_DIR = path.join(here, '..', 'uploads');
export const slugFor = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function seedPhoto(title) {
  const slug = slugFor(title);
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const from = path.join(PHOTO_DIR, `${slug}.${ext}`);
    if (!fs.existsSync(from)) continue;
    const name = `seed-${slug}.${ext}`;
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.copyFileSync(from, path.join(UPLOAD_DIR, name));
    return `/uploads/${name}`;
  }
  return null;
}
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

// tonight: false starts an empty evening (history, people and the template, but no
// listings tonight) for Live Night to fill in front of the audience.
export async function seed(prisma, { tonight = true } = {}) {
  resetClock();
  const now = clockNow();
  const at = (mins) => new Date(now.getTime() + mins * MIN);

  await prisma.$executeRawUnsafe(`TRUNCATE "AuditLog", "Notification", "FeedbackReport", "HandoverRecord",
    "CollectionTask", "Reservation", "FoodListing", "SurplusSchedule", "Volunteer", "Organization",
    "FoodProvider", "User" RESTART IDENTITY CASCADE`);

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const user = (data) => prisma.user.create({ data: { passwordHash, phone: '0300-0000000', createdAt: at(-40 * 24 * 60), ...data } });

  // --- People -----------------------------------------------------------------
  await user({ name: 'Sana Malik', email: 'admin@foodloop.test', role: 'ADMIN', area: 'F-7' });

  const provider = async (name, email, businessName, businessType, address, area, pin, status = 'APPROVED') => {
    const u = await user({ name, email, role: 'PROVIDER', area });
    return prisma.foodProvider.create({
      data: { userId: u.id, businessName, businessType, address, area, ...pin, verificationStatus: status, verifiedAt: status === 'APPROVED' ? at(-40 * 24 * 60) : null },
    });
  };
  const grill = await provider('Bilal Ahmed', 'karachigrill@foodloop.test', 'Karachi Grill', 'Restaurant', 'Karachi Company Markaz', 'G-9', near('G-9', 0.002, 0.003));
  const bakery = await provider('Hina Qureshi', 'crust@foodloop.test', 'Crust & Crumb Bakery', 'Bakery', 'Shop 12, Jinnah Super', 'F-7', near('F-7', -0.002, 0.001));
  const mart = await provider('Usman Tariq', 'freshmart@foodloop.test', 'FreshMart Supermarket', 'Supermarket', 'Main Boulevard', 'I-8', near('I-8', 0.003, -0.002));
  await provider('Faisal Raza', 'pending.hotel@foodloop.test', 'Capital Grand Hotel', 'Hotel', 'Jinnah Avenue', 'Blue Area', near('Blue Area', 0.001, 0.002), 'PENDING');

  const organization = async (name, email, orgName, regNo, address, area, capacity, pin, status = 'APPROVED') => {
    const u = await user({ name, email, role: 'ORGANIZATION', area });
    await prisma.organization.create({
      data: { userId: u.id, name: orgName, registrationNo: regNo, address, area, capacity, ...pin, verificationStatus: status, verifiedAt: status === 'APPROVED' ? at(-35 * 24 * 60) : null },
    });
    return u;
  };
  const rizq = await organization('Imran Siddiqui', 'rizq@foodloop.test', 'Rizq Community Kitchen', 'ICT-WEL-3310', 'Street 40, G-9/2', 'G-9', 40, near('G-9', -0.004, -0.003));
  const hope = await organization('Saima Khan', 'hope@foodloop.test', 'Hope Community Food Bank', 'ICT-WEL-2291', 'Street 7, I-8/3', 'I-8', 80, near('I-8', -0.003, 0.004));
  await organization('Nadia Hussain', 'pending.ngo@foodloop.test', 'Roshan Raah Foundation', 'ICT-WEL-4102', 'Street 21, F-10/2', 'F-10', 60, near('F-10', 0.002, -0.002), 'PENDING');

  const ayesha = await user({ name: 'Ayesha Noor', email: 'ayesha@foodloop.test', role: 'RECIPIENT', area: 'G-9' });
  const hamza = await user({ name: 'Hamza Ali', email: 'hamza@foodloop.test', role: 'RECIPIENT', area: 'F-7' });
  const zainab = await user({ name: 'Zainab Akhtar', email: 'zainab@foodloop.test', role: 'RECIPIENT', area: 'I-8', blockedUntil: at(5 * 24 * 60) });
  const omar = await user({ name: 'Omar Farooq', email: 'omar@foodloop.test', role: 'RECIPIENT', area: 'G-9' });

  const volunteer = async (name, email, area, maxPortions, pin) => {
    const u = await user({ name, email, role: 'VOLUNTEER', area });
    return prisma.volunteer.create({ data: { userId: u.id, area, maxPortions, ...pin } });
  };
  const ahmad = await volunteer('Ahmad Khan', 'volunteer@foodloop.test', 'G-9', 40, near('G-9', 0.004, -0.004));
  const maryam = await volunteer('Maryam Javed', 'maryam@foodloop.test', 'F-7', 25, near('F-7', 0.003, 0.004));

  // --- Listing helper -----------------------------------------------------------
  const listing = (prov, d) => {
    const listedAt = d.listedAt ?? at(-20);
    const reserved = d.quantityReserved ?? 0;
    const collected = d.quantityCollected ?? 0;
    const expired = d.quantityExpired ?? 0;
    const mode = d.mode ?? 'DONATION';
    return prisma.foodListing.create({
      data: {
        providerId: prov.id, address: prov.address, area: prov.area, unit: 'portions', dietaryTags: ['Halal'],
        imageUrl: seedPhoto(d.title),
        pickupStart: listedAt, createdAt: listedAt,
        fairShareEndsAt: mode === 'DONATION' ? priorityEndsAt(listedAt, d.deadline) : null,
        windowClosed: mode === 'RESCUE_DEAL' || now >= priorityEndsAt(listedAt, d.deadline),
        quantityAvailable: d.quantityTotal - reserved - collected - expired,
        ...d, listedAt, mode,
      },
    });
  };
  const handover = (reservationId, code, extra = {}) => prisma.handoverRecord.create({ data: { reservationId, collectionCode: code, ...extra } });

  // --- 14 days of history ------------------------------------------------------
  const menu = [
    [grill, 'Chicken karahi', 'Cooked meals', []],
    [grill, 'Vegetable pulao', 'Cooked meals', []],
    [grill, 'Chapli kebab rolls', 'Cooked meals', ['Gluten']],
    [bakery, 'Dinner rolls', 'Bakery', ['Gluten']],
    [bakery, 'Chocolate muffins', 'Desserts', ['Gluten', 'Eggs', 'Dairy']],
    [mart, 'Bananas and apples', 'Fruit & vegetables', []],
    [mart, 'Yogurt cups', 'Dairy', ['Dairy']],
  ];
  const takers = [rizq, hope, ayesha, hamza, omar];
  let seedN = 42;
  const rand = () => { seedN = (seedN * 1664525 + 1013904223) % 4294967296; return seedN / 4294967296; };

  for (let day = 14; day >= 1; day -= 1) {
    const perDay = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < perDay; i += 1) {
      const [prov, title, category, allergens] = menu[Math.floor(rand() * menu.length)];
      const listedAt = new Date(now.getTime() - day * DAY - (6 + i * 3) * 60 * MIN);
      const mode = rand() < 0.65 ? 'DONATION' : 'RESCUE_DEAL';
      const total = 10 + Math.floor(rand() * 25);
      // 82–98% collected: a platform that mostly works, with some waste left to show (#14).
      const collected = Math.round(total * (0.82 + rand() * 0.16));
      const l = await listing(prov, {
        title, category, mode, allergens, listedAt, deadline: new Date(listedAt.getTime() + 3 * 60 * MIN),
        price: mode === 'DONATION' ? 0 : 80, originalPrice: mode === 'DONATION' ? null : 200,
        quantityTotal: total, quantityCollected: collected, quantityExpired: total - collected,
        status: collected === total ? 'CLOSED' : 'EXPIRED', windowClosed: true,
      });
      let left = collected;
      while (left > 0) {
        const who = takers[Math.floor(rand() * takers.length)];
        const isOrg = who.role === 'ORGANIZATION';
        const qty = isOrg ? left : Math.min(left, 3);
        left -= qty;
        const collectedAt = new Date(listedAt.getTime() + (40 + Math.floor(rand() * 90)) * MIN);
        const r = await prisma.reservation.create({
          data: {
            listingId: l.id, requesterId: who.id, quantity: qty, status: 'COLLECTED', needsVolunteer: isOrg && rand() < 0.6,
            createdAt: new Date(listedAt.getTime() + 20 * MIN), confirmedAt: new Date(listedAt.getTime() + 25 * MIN), collectedAt,
          },
        });
        await handover(r.id, '000000', { providerConfirmed: true, providerConfirmedAt: collectedAt, recipientConfirmed: true, recipientConfirmedAt: collectedAt });
        if (r.needsVolunteer) {
          await prisma.collectionTask.create({
            data: { reservationId: r.id, volunteerId: (rand() < 0.5 ? ahmad : maryam).id, status: 'DELIVERED', createdAt: r.confirmedAt, acceptedAt: r.confirmedAt,
              // Picked up, carried over, then the organization confirms it arrived (collectedAt).
              pickedUpAt: new Date(Math.max(r.confirmedAt.getTime() + 5 * MIN, collectedAt.getTime() - 25 * MIN)),
              deliveredAt: new Date(Math.max(r.confirmedAt.getTime() + 6 * MIN, collectedAt.getTime() - 3 * MIN)) },
          });
        }
      }
    }
  }

  // Missed pickups: Omar has 2 strikes; Zainab reached 3 and is blocked.
  for (const [who, daysAgo] of [[omar, 3], [omar, 9], [zainab, 2], [zainab, 6], [zainab, 11]]) {
    const listedAt = new Date(now.getTime() - daysAgo * DAY);
    const l = await listing(grill, {
      title: 'Daal chawal', category: 'Cooked meals', listedAt, deadline: new Date(listedAt.getTime() + 2 * 60 * MIN),
      quantityTotal: 10, quantityCollected: 8, quantityExpired: 2, status: 'EXPIRED', windowClosed: true,
    });
    await prisma.reservation.create({
      data: { listingId: l.id, requesterId: who.id, quantity: 2, status: 'NO_SHOW', reason: 'Not collected before the deadline.', createdAt: listedAt, updatedAt: new Date(listedAt.getTime() + 150 * MIN) },
    });
  }

  // Ratings for past pickups (older than two days, so recent ones are left to rate in the
  // demo), on a fixed pattern: most 4-5 stars, a few lower, about 1 in 10 "not as described".
  const history = await prisma.reservation.findMany({
    where: { status: 'COLLECTED', collectedAt: { lt: new Date(now.getTime() - 2 * 24 * 60 * MIN) } },
    include: { listing: true }, orderBy: { id: 'asc' },
  });
  const STARS = [5, 4, 5, 5, 3, 4, 5, 4, 5, 2, 5, 4];
  const totals = new Map();
  for (const [i, r] of history.entries()) {
    if (i % 4 === 3) continue; // not everyone rates
    const stars = STARS[i % STARS.length];
    const asDescribed = stars >= 3 && i % 10 !== 7;
    const onTime = i % 7 !== 4;
    await prisma.rating.create({ data: { reservationId: r.id, stars, asDescribed, onTime, createdAt: r.collectedAt } });
    const t = totals.get(r.listing.providerId) ?? { sum: 0, count: 0, described: 0, onTime: 0 };
    totals.set(r.listing.providerId, { sum: t.sum + stars, count: t.count + 1, described: t.described + (asDescribed ? 1 : 0), onTime: t.onTime + (onTime ? 1 : 0) });
  }
  for (const [id, t] of totals) {
    await prisma.foodProvider.update({ where: { id }, data: { ratingSum: t.sum, ratingCount: t.count, ratingDescribed: t.described, ratingTimed: t.count, ratingOnTime: t.onTime } });
  }

  // Nightly template. With tonight's data it has already posted today's draft (below).
  const tpl = await prisma.surplusSchedule.create({
    data: {
      providerId: bakery.id, title: 'End-of-day bread', category: 'Bakery', unit: 'items', quantity: 20,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], publishTime: '22:00', pickupMinutes: 90,
      dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten'], handlingNotes: 'Bring a bag.',
      // The draft below is today's, so the job must not post another one tonight.
      lastPublishedOn: zonedParts(now, 'Asia/Karachi').date,
    },
  });

  if (!tonight) return;

  // --- Live listings -------------------------------------------------------------
  // Donation inside its priority window: two food banks queued (allocation demo).
  const biryani = await listing(grill, {
    title: 'Chicken biryani', category: 'Cooked meals', quantityTotal: 40, listedAt: at(-20), deadline: at(180),
    description: 'Lunch buffet surplus, cooked at 1 pm. Packed in foil trays of 1 portion each.',
    handlingNotes: 'Keep hot or refrigerate within 2 hours. Reheat fully before eating.',
  });
  await prisma.reservation.create({ data: { listingId: biryani.id, requesterId: hope.id, quantity: 25, status: 'QUEUED', createdAt: at(-15) } });
  await prisma.reservation.create({ data: { listingId: biryani.id, requesterId: rizq.id, quantity: 20, status: 'QUEUED', createdAt: at(-12) } });

  // Rescue deal Ayesha is holding (hold timer demo).
  const bread = await listing(bakery, {
    title: 'Whole-wheat bread loaves', category: 'Bakery', mode: 'RESCUE_DEAL', price: 60, originalPrice: 150, unit: 'items',
    description: 'Baked this morning. Still soft, best toasted tomorrow.', dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten'],
    quantityTotal: 20, quantityReserved: 2, quantityCollected: 4, listedAt: at(-120), deadline: at(100),
  });
  await prisma.reservation.create({ data: { listingId: bread.id, requesterId: ayesha.id, quantity: 2, status: 'HELD', holdExpiresAt: at(9), createdAt: at(-6) } });

  // Nearly gone: 2 left, Rizq has 10 with a volunteer on the way.
  const croissants = await listing(bakery, {
    title: 'Butter croissants', category: 'Bakery', unit: 'items', dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten', 'Dairy', 'Eggs'],
    quantityTotal: 12, quantityReserved: 10, listedAt: at(-180), deadline: at(50),
  });
  const croRes = await prisma.reservation.create({
    data: { listingId: croissants.id, requesterId: rizq.id, quantity: 10, status: 'CONFIRMED', needsVolunteer: true, createdAt: at(-150), confirmedAt: at(-120) },
  });
  await handover(croRes.id, '715304');
  await prisma.collectionTask.create({ data: { reservationId: croRes.id, volunteerId: ahmad.id, status: 'ACCEPTED', createdAt: at(-120), acceptedAt: at(-100) } });

  // Expires 12 minutes after seeding (expiry demo).
  await listing(grill, {
    title: 'Daal chawal', category: 'Cooked meals', dietaryTags: ['Halal', 'Vegetarian', 'Vegan'],
    description: 'Yellow daal with plain rice, packed separately.', handlingNotes: 'Collect in your own container if possible.',
    quantityTotal: 30, listedAt: at(-240), deadline: at(12),
  });

  await listing(mart, {
    title: 'Seasonal fruit boxes', category: 'Fruit & vegetables', mode: 'RESCUE_DEAL', price: 200, originalPrice: 500, unit: 'boxes',
    description: 'Oranges, guavas and bananas. A few bruised pieces, all edible.', dietaryTags: ['Halal', 'Vegetarian', 'Vegan'],
    quantityTotal: 8, listedAt: at(-30), deadline: at(300),
  });

  // Ayesha confirmed 2 sandwiches; she shows code 482913 at pickup.
  const sandwiches = await listing(grill, {
    title: 'Mixed chicken sandwiches', category: 'Cooked meals', allergens: ['Gluten', 'Eggs'],
    handlingNotes: 'Contains mayonnaise. Keep refrigerated.', quantityTotal: 15, quantityReserved: 2, listedAt: at(-120), deadline: at(150),
  });
  const sandRes = await prisma.reservation.create({
    data: { listingId: sandwiches.id, requesterId: ayesha.id, quantity: 2, status: 'CONFIRMED', createdAt: at(-40), confirmedAt: at(-30) },
  });
  await handover(sandRes.id, '482913');

  await listing(grill, {
    title: 'Kheer cups', category: 'Desserts', mode: 'RESCUE_DEAL', price: 50, originalPrice: 120, unit: 'items',
    dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Dairy', 'Nuts'], quantityTotal: 24, listedAt: at(-10), deadline: at(360),
  });

  // Hope's pulao pickup is waiting for a volunteer.
  const pulao = await listing(mart, {
    title: 'Chicken pulao (large trays)', category: 'Cooked meals', quantityTotal: 20, quantityReserved: 12, listedAt: at(-90), deadline: at(110),
  });
  const pulRes = await prisma.reservation.create({
    data: { listingId: pulao.id, requesterId: hope.id, quantity: 12, status: 'CONFIRMED', needsVolunteer: true, createdAt: at(-60), confirmedAt: at(-55) },
  });
  await handover(pulRes.id, '275064');
  await prisma.collectionTask.create({ data: { reservationId: pulRes.id, createdAt: at(-55) } });

  await listing(bakery, {
    title: 'End-of-day bread', category: 'Bakery', unit: 'items', dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten'],
    handlingNotes: 'Bring a bag.', quantityTotal: 20, status: 'DRAFT', scheduleId: tpl.id, listedAt: at(-5), deadline: at(95), windowClosed: false,
  });

  // A report waiting for the admin.
  await prisma.feedbackReport.create({
    data: { reporterId: hamza.id, listingId: sandwiches.id, type: 'MISDESCRIBED', description: 'Listed as halal chicken but the label on the tray says turkey.' },
  });

  await prisma.notification.createMany({
    data: [
      { userId: hope.id, type: 'task.open', message: 'Your pulao pickup is waiting for a volunteer.', link: '/me/reservations' },
      { userId: bakery.userId, type: 'listing.draft', message: 'Tonight\'s "End-of-day bread" is ready as a draft (20 items). Check the quantity and publish it.', link: '/provider' },
    ],
  });
}

// Run directly: `npm run db:seed`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const prisma = new PrismaClient();
  seed(prisma)
    .then(() => {
      console.log(`Seeded demo data. Every account uses the password "${DEMO_PASSWORD}".`);
      console.log('Try admin@, karachigrill@, crust@, rizq@, hope@, ayesha@ or volunteer@foodloop.test');
    })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
