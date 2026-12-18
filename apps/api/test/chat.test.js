// Chat about a pickup: the requester, the provider and the volunteer (if any) talk;
// admins can read; nobody else sees it, and the live ping reaches only the participants.
import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock } from '../src/lib/clock.js';
import { publish } from '../src/lib/events.js';
import { openLiveStream } from '../src/modules/live/live.routes.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

async function pickup({ volunteer = false } = {}) {
  const p = await makeUser('PROVIDER');
  const org = await makeUser('ORGANIZATION');
  const l = await makeListing(p);
  const r = await confirmed(org, l.id, 2, volunteer);
  let v = null;
  if (volunteer) {
    v = await makeUser('VOLUNTEER');
    const task = await prisma.collectionTask.findFirst({ where: { reservationId: r.id } });
    expect((await as(v).post(`/tasks/${task.id}/accept`)).status).toBe(200);
  }
  return { p, org, v, r, l };
}

describe('chat', () => {
  it('requester and provider exchange messages, oldest first, with who sent each', async () => {
    const { p, org, r } = await pickup();
    expect((await as(org).post(`/reservations/${r.id}/messages`, { body: "I'm 5 minutes away." })).status).toBe(201);
    expect((await as(p).post(`/reservations/${r.id}/messages`, { body: 'See you at the side door.' })).status).toBe(201);
    const res = await as(org).get(`/reservations/${r.id}/messages`);
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.body)).toEqual(["I'm 5 minutes away.", 'See you at the side door.']);
    expect(res.body.messages[0]).toMatchObject({ mine: true, from: { role: 'ORGANIZATION' } });
    expect(res.body.messages[1]).toMatchObject({ mine: false, from: { role: 'PROVIDER', name: p.provider.businessName } });
  });

  it('the volunteer on the pickup takes part too', async () => {
    const { v, r } = await pickup({ volunteer: true });
    expect((await as(v).post(`/reservations/${r.id}/messages`, { body: 'Leaving now.' })).status).toBe(201);
    expect((await as(v).get(`/reservations/${r.id}/messages`)).body.messages).toHaveLength(1);
  });

  it('outsiders get 403; admins may read but not write', async () => {
    const { r } = await pickup();
    const stranger = await makeUser('RECIPIENT');
    const otherProvider = await makeUser('PROVIDER');
    const admin = await makeUser('ADMIN');
    for (const u of [stranger, otherProvider]) {
      expect((await as(u).get(`/reservations/${r.id}/messages`)).status).toBe(403);
      expect((await as(u).post(`/reservations/${r.id}/messages`, { body: 'hi' })).status).toBe(403);
    }
    expect((await as(admin).get(`/reservations/${r.id}/messages`)).status).toBe(200);
    expect((await as(admin).post(`/reservations/${r.id}/messages`, { body: 'hi' })).status).toBe(403);
    expect(await prisma.message.count()).toBe(0);
  });

  it('a message is 1 to 500 characters', async () => {
    const { org, r } = await pickup();
    expect((await as(org).post(`/reservations/${r.id}/messages`, { body: '   ' })).status).toBe(422);
    expect((await as(org).post(`/reservations/${r.id}/messages`, { body: 'x'.repeat(501) })).status).toBe(422);
  });

  it('the other participants get a notification, the sender does not', async () => {
    const { p, org, r } = await pickup();
    await as(org).post(`/reservations/${r.id}/messages`, { body: 'On my way.' });
    expect(await prisma.notification.count({ where: { userId: p.id, type: 'message.new' } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: org.id, type: 'message.new' } })).toBe(0);
  });
});

describe('private live events', () => {
  const fakeRes = () => {
    const r = { body: '' };
    r.set = () => {}; r.flushHeaders = () => {}; r.write = (s) => { r.body += s; };
    r.status = () => r; r.json = () => r;
    return r;
  };
  const stream = (user) => {
    const req = new EventEmitter();
    req.user = user;
    const res = fakeRes();
    openLiveStream(req, res);
    return { req, res };
  };

  it('an event addressed to users reaches only their streams, without the address list', () => {
    const a = stream({ id: 1 });
    const b = stream({ id: 2 });
    const anon = stream(undefined);
    publish('message.new', { reservationId: 9 }, { to: [1] });
    publish('impact.changed', {});
    expect(a.res.body).toContain('event: message.new');
    expect(a.res.body).not.toContain('"to"');
    expect(b.res.body).not.toContain('message.new');
    expect(anon.res.body).not.toContain('message.new');
    expect(b.res.body).toContain('impact.changed'); // public events still reach everyone
    [a, b, anon].forEach((s) => s.req.emit('close'));
  });

  it('a suspended account gets public events only', () => {
    const s = stream({ id: 3, status: 'SUSPENDED' });
    publish('message.new', { reservationId: 9 }, { to: [3] });
    publish('impact.changed', {});
    expect(s.res.body).not.toContain('message.new');
    expect(s.res.body).toContain('impact.changed');
    s.req.emit('close');
  });
});
