// The story of a meal (#17): one collected pickup as a timeline the map can replay.
// Public, so it follows the live map's privacy rules: businesses and organizations are
// named and placed; an individual is "A neighbour" at their sector's centre, and a
// volunteer is "A volunteer" starting from their sector's centre.
import { Router } from 'express';
import { pointFor } from '@foodloop/shared/geo';
import { prisma } from '../../lib/prisma.js';
import { notFound } from '../../lib/errors.js';
import { priorityEndsAt } from '../allocation/rules.js';
import { publicProvider } from './payloads.js';

export const storyRouter = Router();

const sectorOnly = (area) => {
  const p = pointFor({ area });
  return p ? { lat: p.lat, lng: p.lng, exact: false } : { lat: null, lng: null, exact: false };
};
const amount = (n, unit) => `${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`;
const mid = (s) => (s.startsWith('A ') ? `a ${s.slice(2)}` : s);

export async function storyOf(id) {
  const r = await prisma.reservation.findUnique({
    where: { id },
    include: {
      listing: { include: { provider: true } },
      requester: { include: { organization: true } },
      task: { include: { volunteer: true } },
    },
  });
  if (!r || r.status !== 'COLLECTED') return null;
  const l = r.listing;
  const provider = publicProvider(l.provider);
  const org = r.requester.role === 'ORGANIZATION' ? r.requester.organization : null;
  const recipient = org
    ? { label: org.name, area: org.area, ...(pointFor(org) ?? { lat: null, lng: null, exact: false }) }
    : { label: 'A neighbour', area: r.requester.area ?? null, ...sectorOnly(r.requester.area) };
  const v = r.task?.volunteer;
  const volunteer = v ? { label: 'A volunteer', area: v.area, ...sectorOnly(v.area) } : null;
  const who = recipient.label;
  const what = amount(r.quantity, l.unit);
  const place = (p) => ({ lat: p.lat, lng: p.lng });

  const decidedAt = r.score != null ? new Date(Math.min(priorityEndsAt(l.listedAt, l.deadline).getTime(), (r.confirmedAt ?? r.collectedAt).getTime())) : null;
  const steps = [
    { kind: 'posted', at: l.listedAt, label: `${provider.name} posted ${amount(l.quantityTotal, l.unit)} of ${l.title}.`, ...place(provider) },
    { kind: 'reserved', at: r.createdAt, label: `${who} asked for ${what}.`, ...place(recipient) },
    decidedAt && { kind: 'decided', at: decidedAt, label: `The fair-share rules gave ${mid(who)} ${what}.`, ...place(recipient) },
    { kind: 'confirmed', at: r.confirmedAt, label: r.needsVolunteer ? `${who} asked a volunteer to bring it.` : `${who} confirmed the pickup.`, ...place(recipient) },
    volunteer && { kind: 'accepted', at: r.task.acceptedAt, label: 'A volunteer set off.', ...place(volunteer) },
    volunteer && { kind: 'picked_up', at: r.task.pickedUpAt, label: `The volunteer collected it from ${provider.name}.`, ...place(provider) },
    volunteer && { kind: 'delivered', at: r.task.deliveredAt, label: `Delivered to ${mid(who)}.`, ...place(recipient) },
    { kind: 'collected', at: r.collectedAt, label: volunteer ? `${who} confirmed it arrived.` : `${who} collected it from ${provider.name}.`, ...place(volunteer ? recipient : provider) },
  ].filter((s) => s && s.at);
  steps.sort((a, b) => a.at - b.at);

  return {
    id: r.id, title: l.title, category: l.category, quantity: r.quantity, unit: l.unit, mode: l.mode,
    provider, recipient, volunteer, steps,
  };
}

storyRouter.get('/stories/:id', async (req, res) => {
  const id = Number(req.params.id);
  const story = Number.isInteger(id) && id > 0 ? await storyOf(id) : null;
  if (!story) throw notFound('Story');
  res.json({ story });
});
