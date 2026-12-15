// Public-safe shapes for the live stream and the map. Businesses and
// organizations are public; individual people never appear by name.
import { pointFor } from '@foodloop/shared/geo';

import { initials } from '@foodloop/shared/geo';

export { initials };

const at = (p) => (p ? { lat: p.lat, lng: p.lng, exact: p.exact } : { lat: null, lng: null, exact: false });

export function publicProvider(provider) {
  return { id: provider.id, name: provider.businessName, initials: initials(provider.businessName), area: provider.area, ...at(pointFor(provider)) };
}

export function publicListing(listing) {
  return {
    id: listing.id, title: listing.title, category: listing.category, unit: listing.unit, mode: listing.mode,
    quantityAvailable: listing.quantityAvailable, deadline: listing.deadline, imageUrl: listing.imageUrl, status: listing.status,
    provider: listing.provider ? publicProvider(listing.provider) : undefined,
  };
}

export function publicOrg(org) {
  return { id: org.id, name: org.name, area: org.area, ...at(pointFor(org)) };
}

/** Who did something, as the public may see it. */
export function actorLabel(user) {
  return user?.role === 'ORGANIZATION' && user.organization ? user.organization.name : 'A neighbour';
}

/**
 * A collection task as a journey: the volunteer goes from home to the
 * restaurant (ACCEPTED), then from the restaurant to the organization (PICKED_UP).
 * Expects task.reservation.listing.provider, task.reservation.requester.organization and task.volunteer.
 */
export function publicTask(task) {
  const listing = task.reservation.listing;
  const org = task.reservation.requester?.organization;
  return {
    id: task.id, status: task.status, listingId: listing.id, title: listing.title,
    quantity: task.reservation.quantity, unit: listing.unit,
    orgName: org?.name ?? null,
    // A volunteer is a private person: the route starts at their sector centre, never their home pin.
    start: task.volunteer ? at(pointFor({ area: task.volunteer.area })) : null,
    from: at(pointFor(listing.provider)),
    to: org ? at(pointFor(org)) : at(null),
    acceptedAt: task.acceptedAt, pickedUpAt: task.pickedUpAt, deliveredAt: task.deliveredAt,
  };
}

export const taskJourneyInclude = {
  volunteer: true,
  reservation: { include: { listing: { include: { provider: true } }, requester: { include: { organization: true } } } },
};
