// Shared vocabulary. Keep in step with packages/shared once the API defines it.

export const ROLES = {
  RECIPIENT: 'RECIPIENT',
  ORGANIZATION: 'ORGANIZATION',
  PROVIDER: 'PROVIDER',
  VOLUNTEER: 'VOLUNTEER',
  ADMIN: 'ADMIN',
}

export const ROLE_LABELS = {
  RECIPIENT: 'Individual',
  ORGANIZATION: 'Welfare organization',
  PROVIDER: 'Food provider',
  VOLUNTEER: 'Volunteer',
  ADMIN: 'Admin',
}

export const MODES = { DONATION: 'DONATION', RESCUE_DEAL: 'RESCUE_DEAL' }
export const MODE_LABELS = { DONATION: 'Free donation', RESCUE_DEAL: 'Rescue deal' }

export const CATEGORIES = [
  'Cooked meals',
  'Bakery',
  'Fruit & vegetables',
  'Dairy',
  'Packaged food',
  'Drinks',
  'Desserts',
]

export const DIETARY = ['Halal', 'Vegetarian', 'Vegan']
export const ALLERGENS = ['Gluten', 'Dairy', 'Nuts', 'Eggs', 'Soy', 'Fish']
export const UNITS = ['portions', 'items', 'kg', 'boxes']

export const AREAS = ['G-9', 'G-11', 'F-6', 'F-7', 'F-10', 'I-8', 'Blue Area', 'E-11', 'DHA Phase 2']

export const REPORT_TYPES = {
  MISDESCRIBED: 'Not as described',
  SPOILED: 'Spoiled or unsafe',
  NOT_AVAILABLE: 'Food was not there',
  OTHER: 'Something else',
}

// Business rules (docs/DECISIONS.md). The server is the authority; these are for display.
export const RULES = {
  HOLD_MINUTES: 15,
  PRIORITY_WINDOW_MINUTES: 60,
  INDIVIDUAL_DONATION_DAILY_CAP: 3,
  INDIVIDUAL_REQUEST_SHARE: 0.3,
  ORG_REQUEST_SHARE: 0.6,
  CAP_LIFT_FRACTION: 0.25,
  STRIKES_TO_BLOCK: 3,
  BLOCK_DAYS: 7,
  NO_SHOW_GRACE_MINUTES: 30,
  MAX_CODE_ATTEMPTS: 5,
  MIN_DISCOUNT: 0.5,
}

// "1 item", "2 items", "1 box", "3 kg".
const SINGULAR = { portions: 'portion', items: 'item', boxes: 'box', packs: 'pack', loaves: 'loaf', trays: 'tray' }
export function units(n, unit) {
  return `${n} ${n === 1 ? SINGULAR[unit] || unit : unit}`
}
