// Zod schemas: the server validates every request with these (NFR4).
import { z } from 'zod';
import { REPORT_ACTIONS, REPORT_TYPES, SELF_REGISTER_ROLES, MODES, RULES } from './constants.js';

const text = (min, max, msg) => z.string({ required_error: msg, invalid_type_error: msg }).trim().min(min, msg).max(max, `Use at most ${max} characters.`);
const optionalText = (max) => z.string().trim().max(max, `Use at most ${max} characters.`).optional().nullable()
  .transform((v) => (v ? v : undefined));
const isoDate = (msg) => z.string({ required_error: msg }).refine((v) => !Number.isNaN(Date.parse(v)), msg);
const wholeNumber = (min, max, msg) => z.coerce.number({ invalid_type_error: msg }).int(msg).min(min, msg).max(max, msg);
const tagList = z.array(z.string().trim().max(30)).max(15).default([]);

export const loginSchema = z.object({
  email: z.string({ required_error: 'Enter your email.' }).trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string({ required_error: 'Enter your password.' }).min(1, 'Enter your password.'),
});

// An exact map point, only accepted inside Islamabad (ISLAMABAD_BOUNDS in geo.js).
export const latField = z.coerce.number({ invalid_type_error: 'Pick a point on the map.' }).min(33.45, 'Pick a point inside Islamabad.').max(33.9, 'Pick a point inside Islamabad.').optional().nullable();
export const lngField = z.coerce.number({ invalid_type_error: 'Pick a point on the map.' }).min(72.8, 'Pick a point inside Islamabad.').max(73.3, 'Pick a point inside Islamabad.').optional().nullable();

export const registerSchema = z.object({
  name: text(2, 80, 'Enter your name.'),
  email: z.string({ required_error: 'Enter a valid email address.' }).trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string({ required_error: 'Use at least 8 characters.' }).min(8, 'Use at least 8 characters.').max(72, 'Use at most 72 characters.'),
  role: z.enum(SELF_REGISTER_ROLES, { errorMap: () => ({ message: 'Choose how you will use FoodLoop.' }) }),
  area: text(1, 60, 'Choose your area.'),
  phone: optionalText(30),
  businessName: optionalText(120),
  address: optionalText(200),
  orgName: optionalText(120),
  regNo: optionalText(60),
  capacity: z.coerce.number().int().min(1).max(5000).optional().nullable().catch(undefined),
  lat: latField,
  lng: lngField,
}).superRefine((d, ctx) => {
  const need = (field, message) => { if (!d[field]) ctx.addIssue({ code: 'custom', path: [field], message }); };
  if (d.role === 'PROVIDER') { need('businessName', 'Enter your business name.'); need('address', 'Enter the pickup address.'); }
  if (d.role === 'ORGANIZATION') { need('orgName', 'Enter the organization name.'); need('regNo', 'Enter the registration number.'); }
});

// Rescue deals need a price at least 50% below the normal price.
function checkPrice(d, ctx) {
  if (d.mode !== 'RESCUE_DEAL') return;
  if (!(d.price > 0)) ctx.addIssue({ code: 'custom', path: ['price'], message: 'Enter the rescue price in rupees.' });
  if (!(d.originalPrice > 0)) ctx.addIssue({ code: 'custom', path: ['originalPrice'], message: 'Enter the normal price so buyers can see the saving.' });
  else if (d.price > d.originalPrice * (1 - RULES.MIN_DISCOUNT)) ctx.addIssue({ code: 'custom', path: ['price'], message: 'Rescue deals must be at least 50% off the normal price.' });
}

const listingFields = {
  title: text(3, 100, 'Give the food a name of at least 3 characters.'),
  description: optionalText(1000),
  category: text(1, 40, 'Choose a category.'),
  mode: z.enum(MODES).default('DONATION'),
  price: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  originalPrice: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  unit: z.string().trim().min(1).max(20).default('portions'),
  quantityTotal: wholeNumber(1, 1000, 'Enter a whole number between 1 and 1000.'),
  deadline: isoDate('Choose a collection deadline.'),
  dietary: tagList,
  allergens: tagList,
  handlingNotes: optionalText(500),
  area: optionalText(60),
  address: optionalText(200),
};

export const createListingSchema = z.object(listingFields).superRefine(checkPrice);

// Several listings in one go (#15): 1 to 10 rows, each checked like a single listing.
export const bulkListingSchema = z.object({
  listings: z.array(createListingSchema).min(1, 'Add at least one row.').max(10, 'Post at most 10 listings at a time.'),
});

// Every field optional. Mode cannot change after posting.
export const updateListingSchema = z.object({
  ...Object.fromEntries(Object.entries(listingFields).map(([k, v]) => [k, v.optional()])),
  dietary: tagList.optional(),
  allergens: tagList.optional(),
}).omit({ mode: true });

export const listingQuerySchema = z.object({
  area: z.string().trim().max(60).optional(),
  category: z.string().trim().max(40).optional(),
  mode: z.enum(MODES).optional(),
  dietary: z.string().trim().max(100).optional(), // comma separated, all must match
  q: z.string().trim().max(60).optional(),
  sort: z.enum(['deadline', 'newest']).default('deadline'),
  available: z.string().optional(),
});

export const reserveSchema = z.object({
  quantity: z.coerce.number({ invalid_type_error: 'Choose how many to reserve.' }).int('Choose how many to reserve.').min(1, 'Choose how many to reserve.'),
});

export const confirmReservationSchema = z.object({ needsVolunteer: z.boolean().default(false) });

export const verifyCodeSchema = z.object({
  code: z.string({ required_error: 'Enter the 6-digit code.' }).trim().regex(/^\d{6}$/, 'The collection code has 6 digits.'),
});

export const taskStatusSchema = z.object({ status: z.enum(['DELIVERED', 'RELEASED']) });

export const reportSchema = z.object({
  type: z.enum(REPORT_TYPES, { errorMap: () => ({ message: 'Choose what went wrong.' }) }),
  description: text(10, 1000, 'Describe the problem in at least 10 characters.'),
});

export const resolveReportSchema = z.object({
  action: z.enum(REPORT_ACTIONS, { errorMap: () => ({ message: 'Choose an action.' }) }),
  note: optionalText(500),
});

export const rejectSchema = z.object({
  reason: text(5, 300, 'Tell the applicant why, in at least 5 characters.'),
});

export const updateUserSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  clearStrikes: z.boolean().optional(),
});

export const templateSchema = z.object({
  title: text(3, 100, 'Give the food a name of at least 3 characters.'),
  category: text(1, 40, 'Choose a category.').default('Cooked meals'),
  mode: z.enum(MODES).default('DONATION'),
  price: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  originalPrice: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  unit: z.string().trim().min(1).max(20).default('portions'),
  quantity: wholeNumber(1, 1000, 'Enter the usual quantity.'),
  dietary: tagList,
  allergens: tagList,
  handlingNotes: optionalText(500),
  postAt: z.string({ required_error: 'Choose a time.' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.'),
  pickupMinutes: wholeNumber(30, 720, 'Allow at least 30 minutes for pickup.'),
  days: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Choose at least one day.'),
  active: z.boolean().default(true),
}).superRefine(checkPrice);

export const updateTemplateSchema = z.object({
  active: z.boolean().optional(),
  quantity: wholeNumber(1, 1000, 'Enter the usual quantity.').optional(),
  postAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.').optional(),
  pickupMinutes: wholeNumber(30, 720, 'Allow at least 30 minutes for pickup.').optional(),
  days: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Choose at least one day.').optional(),
  title: text(3, 100, 'Give the food a name of at least 3 characters.').optional(),
});

/** Rating a collected pickup: 1–5 stars, whether it was as described, an optional note. */
export const ratingSchema = z.object({
  stars: z.number({ message: 'Choose 1 to 5 stars.' }).int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  asDescribed: z.boolean({ message: 'Say whether the food was as described.' }),
  onTime: z.boolean({ message: 'Say whether the pickup was on time.' }).optional(),
  note: z.string().trim().max(300, 'Keep the note under 300 characters.').optional().transform((v) => v || undefined),
});
