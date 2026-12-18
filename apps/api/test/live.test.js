// Live events (#4): published after commit, public-safe, streamed over SSE.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { as, app, resetDb, makeUser, makeListing } from './helpers.js';
import { resetClock } from '../src/lib/clock.js';
import { subscribe } from '../src/lib/events.js';

let events = [];
let off = () => {};

beforeEach(async () => {
  resetClock();
  await resetDb();
  events = [];
  off = subscribe((e) => events.push(e));
});
afterEach(() => off());

const types = () => events.map((e) => e.type);

async function confirmed(u, listingId, quantity) {
  const r = await as(u).post(`/listings/${listingId}/reservations`, { quantity });
  expect(r.status).toBe(201);
  const c = await as(u).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer: false });
  expect(c.status).toBe(200);
  return c.body.reservation;
}

describe('live events', () => {
  it('posting a listing publishes listing.posted with provider coordinates', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const l = await makeListing(p, { quantity: 12 });
    const e = events.find((x) => x.type === 'listing.posted');
    expect(e).toBeTruthy();
    expect(e).toMatchObject({ id: expect.any(Number), at: expect.any(String) });
    expect(e.data.listing).toMatchObject({ id: l.id, quantityAvailable: 12, provider: { area: 'G-9', lat: expect.any(Number), lng: expect.any(Number) } });
  });

  it('an individual\'s reservation is published as "A neighbour" and never contains their name or email', async () => {
    const p = await makeUser('PROVIDER');
    const recipient = await makeUser('RECIPIENT');
    const l = await makeListing(p, { quantity: 5 });
    events = [];
    await as(recipient).post(`/listings/${l.id}/reservations`, { quantity: 2 });
    const made = events.find((x) => x.type === 'reservation.made');
    expect(made.data).toMatchObject({ listingId: l.id, who: 'A neighbour', quantity: 2, title: 'Fresh naan', unit: 'portions' });
    const json = JSON.stringify(events);
    expect(json).not.toContain(recipient.name);
    expect(json).not.toContain(recipient.email);
  });

  it('a rejected reservation publishes nothing', async () => {
    const p = await makeUser('PROVIDER');
    const recipient = await makeUser('RECIPIENT');
    const l = await makeListing(p, { quantity: 2 });
    events = [];
    const res = await as(recipient).post(`/listings/${l.id}/reservations`, { quantity: 5 });
    expect(res.status).toBe(409);
    expect(events).toEqual([]);
  });

  it('an organization joining a priority window publishes queue.joined', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const org = await makeUser('ORGANIZATION', { area: 'G-9' });
    const l = await makeListing(p, { mode: 'DONATION', quantity: 20, deadlineMinutes: 180 });
    events = [];
    await as(org).post(`/listings/${l.id}/reservations`, { quantity: 5 });
    const e = events.find((x) => x.type === 'queue.joined');
    expect(e.data).toMatchObject({ listingId: l.id, quantity: 5, organization: { name: org.organization.name, lat: expect.any(Number) } });
  });

  it('confirmReceived publishes handover.confirmed then impact.changed', async () => {
    const p = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    const l = await makeListing(p, { quantity: 6 });
    const r = await confirmed(org, l.id, 3);
    await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code });
    events = [];
    const done = await as(org).post(`/reservations/${r.id}/received`);
    expect(done.status).toBe(200);
    const t = types();
    expect(t).toContain('handover.confirmed');
    expect(t.indexOf('impact.changed')).toBeGreaterThan(t.indexOf('handover.confirmed'));
    expect(events.find((x) => x.type === 'handover.confirmed').data).toMatchObject({ reservationId: r.id, listingId: l.id, quantity: 3, who: org.organization.name, title: 'Fresh naan', unit: 'portions' });
  });

  it('GET /live streams text/event-stream', async () => {
    const server = app.listen(0);
    const { port } = server.address();
    const ctrl = new AbortController();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/live`, { signal: ctrl.signal });
      expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
      const reader = res.body.getReader();
      const { value } = await reader.read();
      const first = new TextDecoder().decode(value);
      expect(first).toContain(': connected');
      expect(first).toMatch(/^retry: 2000$/m); // browsers retry quickly after a restart
    } finally {
      ctrl.abort();
      server.close();
    }
  });
});

describe('map snapshot', () => {
  it('map lists providers with active food and their coordinates', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const l = await makeListing(p, { quantity: 7 });
    const res = await as(null).get('/map');
    expect(res.status).toBe(200);
    expect(res.body.now).toEqual(expect.any(String));
    const prov = res.body.providers.find((x) => x.id === p.provider.id);
    expect(prov).toMatchObject({ name: p.provider.businessName, area: 'G-9', lat: expect.any(Number), lng: expect.any(Number) });
    expect(prov.listings.map((x) => x.id)).toEqual([l.id]);
  });

  it('a provider with an unknown area and no coordinates is left out', async () => {
    const p = await makeUser('PROVIDER', { area: 'Nowhere' });
    await makeListing(p);
    const res = await as(null).get('/map');
    expect(res.body.providers.find((x) => x.id === p.provider.id)).toBeUndefined();
  });

  it('map lists organizations with their queued requests', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const org = await makeUser('ORGANIZATION', { area: 'G-9' });
    const l = await makeListing(p, { mode: 'DONATION', quantity: 20, deadlineMinutes: 180 });
    await as(org).post(`/listings/${l.id}/reservations`, { quantity: 5 });
    const res = await as(null).get('/map');
    expect(res.body.organizations.find((x) => x.id === org.organization.id)).toMatchObject({ name: org.organization.name, queued: 1 });
  });

  it('map contains no individual names', async () => {
    const p = await makeUser('PROVIDER');
    const recipient = await makeUser('RECIPIENT');
    const l = await makeListing(p, { quantity: 5 });
    await as(recipient).post(`/listings/${l.id}/reservations`, { quantity: 1 });
    const res = await as(null).get('/map');
    expect(JSON.stringify(res.body)).not.toContain(recipient.name);
  });
});

describe('initials', () => {
  it('takes the first letters of the first two words', async () => {
    const { initials } = await import('../src/modules/live/payloads.js');
    expect(initials('Crust & Crumb Bakery')).toBe('CC');
    expect(initials('Karachi Grill')).toBe('KG');
  });
});

describe('publicTask (volunteer privacy)', () => {
  it('starts the route at the volunteer\'s sector centre, never their exact home pin', async () => {
    const { publicTask } = await import('../src/modules/live/payloads.js');
    const { AREA_CENTERS } = await import('@foodloop/shared/geo');
    const task = {
      id: 1, status: 'ACCEPTED', acceptedAt: null, pickedUpAt: null, deliveredAt: null,
      volunteer: { area: 'I-8', lat: 33.6712, lng: 73.0781 },
      reservation: {
        quantity: 5,
        listing: { id: 2, title: 'Rice', unit: 'portions', provider: { area: 'G-9', lat: null, lng: null } },
        requester: { organization: { name: 'Hope', area: 'F-7', lat: null, lng: null } },
      },
    };
    const t = publicTask(task);
    expect(t.start).toMatchObject({ lat: AREA_CENTERS['I-8'].lat, lng: AREA_CENTERS['I-8'].lng });
    expect(JSON.stringify(t)).not.toContain('33.6712');
  });
});

describe('pickups that will not happen leave the map', () => {
  async function acceptedPickup() {
    const { prisma } = await import('../src/lib/prisma.js');
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    const org = await makeUser('ORGANIZATION', { area: 'I-8' });
    const vol = await makeUser('VOLUNTEER', { area: 'G-9' });
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 45 });
    const r = await as(org).post(`/listings/${l.id}/reservations`, { quantity: 3 });
    expect(r.status).toBe(201);
    const c = await as(org).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer: true });
    expect(c.status).toBe(200);
    const task = await prisma.collectionTask.findFirstOrThrow({ where: { reservationId: r.body.reservation.id } });
    expect((await as(vol).post(`/tasks/${task.id}/accept`)).status).toBe(200);
    return { org, vol, task, reservationId: r.body.reservation.id };
  }
  const ended = () => events.filter((e) => e.type === 'task.ended').map((e) => e.data.taskId);

  it('a volunteer handing a pickup back publishes task.ended', async () => {
    const { vol, task } = await acceptedPickup();
    expect((await as(vol).post(`/tasks/${task.id}/status`, { status: 'RELEASED' })).status).toBe(200);
    expect(ended()).toEqual([task.id]);
  });

  it('the organization cancelling publishes task.ended', async () => {
    const { org, task, reservationId } = await acceptedPickup();
    expect((await as(org).post(`/reservations/${reservationId}/cancel`)).status).toBe(200);
    expect(ended()).toEqual([task.id]);
  });

  it('a no-show publishes task.ended and the snapshot drops the pickup', async () => {
    const { task } = await acceptedPickup();
    expect((await as(null).get('/map')).body.tasks.map((t) => t.id)).toEqual([task.id]);
    const { advanceClock } = await import('../src/lib/clock.js');
    const { markNoShows } = await import('../src/jobs/index.js');
    advanceClock(24 * 60);
    expect(await markNoShows()).toBe(1);
    expect(ended()).toEqual([task.id]);
    expect((await as(null).get('/map')).body.tasks).toEqual([]);
  });
});

describe('handover announcements', () => {
  it('a double tap on "I received it" announces the handover once', async () => {
    const p = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    const l = await makeListing(p, { quantity: 6 });
    const r = await confirmed(org, l.id, 3);
    await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code });
    events = [];
    await Promise.all([as(org).post(`/reservations/${r.id}/received`), as(org).post(`/reservations/${r.id}/received`)]);
    expect(types().filter((t) => t === 'handover.confirmed')).toHaveLength(1);
    expect(types().filter((t) => t === 'impact.changed')).toHaveLength(1);
  });

  it('collecting in person a pickup nobody volunteered for shows no volunteer delivery', async () => {
    const p = await makeUser('PROVIDER');
    const org = await makeUser('ORGANIZATION');
    const l = await makeListing(p, { quantity: 6 });
    const res = await as(org).post(`/listings/${l.id}/reservations`, { quantity: 3 });
    const c = await as(org).post(`/reservations/${res.body.reservation.id}/confirm`, { needsVolunteer: true });
    const r = c.body.reservation;
    await as(p).post(`/reservations/${r.id}/verify-code`, { code: r.code });
    events = [];
    expect((await as(org).post(`/reservations/${r.id}/received`)).status).toBe(200);
    expect(types()).toContain('handover.confirmed');
    expect(types()).not.toContain('task.delivered');
  });
});

describe('changes other screens must hear about', () => {
  it('a photo upload publishes listing.updated with the photo', async () => {
    const request = (await import('supertest')).default;
    const { signToken } = await import('../src/middleware/auth.js');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p);
    events = [];
    const res = await request(app).post(`/api/v1/listings/${l.id}/image`).set('Authorization', `Bearer ${signToken(p)}`).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    const e = events.find((x) => x.type === 'listing.updated');
    expect(e?.data.listing.imageUrl).toMatch(/^\/uploads\//);
  });

  it('a listing paused by reports publishes listing.updated with status PAUSED', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 10, deadlineMinutes: 120 });
    const report = { type: 'NOT_AVAILABLE', description: 'Nothing was at the counter when I arrived.' };
    for (let i = 0; i < 2; i += 1) {
      const u = await makeUser('RECIPIENT');
      await as(u).post(`/listings/${l.id}/reservations`, { quantity: 1 });
      events = [];
      await as(u).post(`/listings/${l.id}/reports`, report);
    }
    const e = events.find((x) => x.type === 'listing.updated');
    expect(e?.data.listing.status).toBe('PAUSED');
  });
});
