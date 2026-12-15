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
    expect(events.find((x) => x.type === 'handover.confirmed').data).toMatchObject({ listingId: l.id, quantity: 3, who: org.organization.name, title: 'Fresh naan', unit: 'portions' });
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
      expect(new TextDecoder().decode(value)).toContain(': connected');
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
