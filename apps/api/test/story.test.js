// The story of a meal (#17): a public timeline of one collected pickup for the map.
// It never names an individual or shows where a private person lives.
import { describe, it, expect, beforeEach } from 'vitest';
import { AREA_CENTERS } from '@foodloop/shared/geo';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

const MIN = 60_000;
async function finish(r, at = now()) {
  await prisma.reservation.update({ where: { id: r.id }, data: { status: 'COLLECTED', collectedAt: at } });
}

describe('story of a meal', () => {
  it("tells an individual's pickup in order, without their name or home", async () => {
    const p = await makeUser('PROVIDER');
    await prisma.foodProvider.update({ where: { id: p.provider.id }, data: { lat: 33.7, lng: 73.05 } });
    const l = await makeListing(p, { quantity: 10, title: 'Chicken biryani' });
    const u = await makeUser('RECIPIENT', { area: 'G-9' });
    await prisma.user.update({ where: { id: u.id }, data: { name: 'Sana Pervez' } });
    const r = await confirmed(u, l.id, 2);
    await finish(r, new Date(now().getTime() + 20 * MIN));

    const res = await as(null).get(`/stories/${r.id}`);
    expect(res.status).toBe(200);
    expect(res.body.story).toMatchObject({ title: 'Chicken biryani', quantity: 2, provider: { name: p.provider.businessName, lat: 33.7, lng: 73.05 } });
    expect(res.body.story.steps.map((s) => s.kind)).toEqual(['posted', 'reserved', 'confirmed', 'collected']);
    const times = res.body.story.steps.map((s) => new Date(s.at).getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(res.body.story.recipient).toEqual({ label: 'A neighbour', area: 'G-9', ...AREA_CENTERS['G-9'], exact: false });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('Sana');
    expect(text).not.toContain(u.email);
  });

  it('a volunteer run adds accepted, picked up and delivered; the organization is named', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10 });
    const org = await makeUser('ORGANIZATION');
    const r = await confirmed(org, l.id, 3, true);
    const v = await makeUser('VOLUNTEER', { area: 'F-7' });
    await prisma.user.update({ where: { id: v.id }, data: { name: 'Bilal Ahmed' } });
    const t0 = now().getTime();
    await prisma.collectionTask.update({
      where: { reservationId: r.id },
      data: { volunteerId: v.volunteer.id, status: 'DELIVERED', acceptedAt: new Date(t0 + MIN), pickedUpAt: new Date(t0 + 10 * MIN), deliveredAt: new Date(t0 + 25 * MIN) },
    });
    await finish(r, new Date(t0 + 26 * MIN));

    const { body } = await as(null).get(`/stories/${r.id}`);
    expect(body.story.steps.map((s) => s.kind)).toEqual(['posted', 'reserved', 'confirmed', 'accepted', 'picked_up', 'delivered', 'collected']);
    expect(body.story.recipient.label).toBe(org.organization.name);
    expect(body.story.volunteer).toEqual({ label: 'A volunteer', area: 'F-7', ...AREA_CENTERS['F-7'], exact: false });
    expect(JSON.stringify(body)).not.toContain('Bilal');
  });

  it('only finished pickups have a story', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10 });
    const r = await confirmed(await makeUser('RECIPIENT'), l.id, 1);
    expect((await as(null).get(`/stories/${r.id}`)).status).toBe(404);
    expect((await as(null).get('/stories/999999')).status).toBe(404);
    expect((await as(null).get('/stories/abc')).status).toBe(404);
  });
});
