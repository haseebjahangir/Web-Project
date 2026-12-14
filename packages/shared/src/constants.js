// Values shared by the API and the web app so both sides agree on names.
// Business rules come from docs/DECISIONS.md.

export const ROLES = ['RECIPIENT', 'ORGANIZATION', 'PROVIDER', 'VOLUNTEER', 'ADMIN'];
export const SELF_REGISTER_ROLES = ['RECIPIENT', 'ORGANIZATION', 'PROVIDER', 'VOLUNTEER'];

export const ROLE_LABELS = {
  RECIPIENT: 'Individual',
  ORGANIZATION: 'Welfare organization',
  PROVIDER: 'Food provider',
  VOLUNTEER: 'Volunteer',
  ADMIN: 'Admin',
};

export const MODES = ['DONATION', 'RESCUE_DEAL'];
export const MODE_LABELS = { DONATION: 'Free donation', RESCUE_DEAL: 'Rescue deal' };

export const CATEGORIES = ['Cooked meals', 'Bakery', 'Fruit & vegetables', 'Dairy', 'Packaged food', 'Drinks', 'Desserts'];
export const DIETARY = ['Halal', 'Vegetarian', 'Vegan'];
export const ALLERGENS = ['Gluten', 'Dairy', 'Nuts', 'Eggs', 'Soy', 'Fish'];
export const UNITS = ['portions', 'items', 'kg', 'boxes'];

// Pilot area (Islamabad). Areas are free text in the database; this list feeds dropdowns.
export const AREAS = ['G-9', 'G-11', 'F-6', 'F-7', 'F-10', 'I-8', 'Blue Area', 'E-11', 'DHA Phase 2'];
export const DEFAULT_TIMEZONE = 'Asia/Karachi';

export const REPORT_TYPES = ['MISDESCRIBED', 'SPOILED', 'NOT_AVAILABLE', 'OTHER'];
export const REPORT_ACTIONS = ['DISMISSED', 'LISTING_REMOVED', 'PROVIDER_WARNED'];

export const RULES = {
  HOLD_MINUTES: 15, // time to confirm a held reservation
  PRIORITY_WINDOW_MINUTES: 60, // donations: organizations only, at most this long…
  CAP_LIFT_FRACTION: 0.25, // …or the first 25% of the listing's life; the per-request cap lifts in the last 25%
  INDIVIDUAL_DONATION_DAILY_CAP: 3, // free portions per individual per day
  INDIVIDUAL_REQUEST_SHARE: 0.3, // one request may take 30% of what is left (individuals)
  ORG_REQUEST_SHARE: 0.6, // or 60% (organizations)
  STRIKES_TO_BLOCK: 3, // no-shows in 30 days…
  BLOCK_DAYS: 7, // …block reserving for this many days
  NO_SHOW_GRACE_MINUTES: 30, // after the deadline, before a missed pickup counts
  MAX_CODE_ATTEMPTS: 5,
  MIN_DISCOUNT: 0.5, // rescue deals must be at least 50% off
  MIN_LISTING_MINUTES: 15, // deadline at least 15 minutes away
  MAX_LISTING_HOURS: 48, // and at most 48 hours away
  GHOST_REPORT_THRESHOLD: 2, // "food was not there" reports that pause a listing
  FAIRNESS_CAP: 60, // portions an organization received in 7 days that count as "well served"
};
