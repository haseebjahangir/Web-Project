// Badges (#14): small milestones, computed from what someone actually did.
// stats: { role, meals, count (rescues, or deliveries for volunteers), days (distinct days active), rating? }

const BADGES = [
  { id: 'FIRST_RESCUE', label: 'First rescue', description: 'Food collected for the first time.', roles: ['RECIPIENT', 'ORGANIZATION', 'PROVIDER'], test: (s) => s.count >= 1 },
  { id: 'FIRST_DELIVERY', label: 'First delivery', description: 'Carried food to someone for the first time.', roles: ['VOLUNTEER'], test: (s) => s.count >= 1 },
  { id: 'MEALS_10', label: '10 meals', description: '10 meals rescued.', test: (s) => s.meals >= 10 },
  { id: 'MEALS_100', label: '100 meals', description: '100 meals rescued.', test: (s) => s.meals >= 100 },
  { id: 'MEALS_1000', label: '1,000 meals', description: '1,000 meals rescued.', test: (s) => s.meals >= 1000 },
  { id: 'DELIVERIES_10', label: '10 deliveries', description: '10 pickups delivered.', roles: ['VOLUNTEER'], test: (s) => s.count >= 10 },
  { id: 'DAYS_7', label: 'Seven days', description: 'Active on 7 different days.', test: (s) => s.days >= 7 },
  { id: 'TOP_RATED', label: 'Top rated', description: 'Rated 4.5 or higher by at least 5 people.', roles: ['PROVIDER'], test: (s) => (s.rating?.count ?? 0) >= 5 && s.rating.average >= 4.5 },
];

/** Every badge open to this role, in a fixed order, each with `earned`. */
export function badgesFor(stats) {
  return BADGES.filter((b) => !b.roles || b.roles.includes(stats.role)).map(({ id, label, description, test }) => ({
    id, label, description, earned: Boolean(test(stats)),
  }));
}
