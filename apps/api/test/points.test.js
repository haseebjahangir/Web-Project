// Distances (#19): listings carry their provider's map point; /me carries the user's own.
import { describe, it, expect, beforeEach } from 'vitest';
import { AREA_CENTERS } from '@foodloop/shared/geo';
import { as, resetDb, makeUser, makeListing } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { resetClock } from '../src/lib/clock.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

describe('map points', () => {
  it('a listing includes the provider point, exact when the provider set one', async () => {
    const p = await makeUser('PROVIDER', { area: 'G-9' });
    await prisma.foodProvider.update({ where: { userId: p.id }, data: { lat: 33.69, lng: 73.03 } });
    const l = await makeListing(p);
    const res = await as(null).get(`/listings/${l.id}`);
    expect(res.body.listing.provider).toMatchObject({ lat: 33.69, lng: 73.03, exact: true });
  });

  it('falls back to the sector centre when the provider has no point', async () => {
    const p = await makeUser('PROVIDER', { area: 'F-7' });
    const l = await makeListing(p);
    const res = await as(null).get('/listings');
    const row = res.body.items.find((x) => x.id === l.id);
    expect(row.provider).toMatchObject({ ...AREA_CENTERS['F-7'], exact: false });
  });

  it('/me returns the user\'s own point: their profile point, else their sector centre', async () => {
    const v = await makeUser('VOLUNTEER', { area: 'I-8' });
    await prisma.volunteer.update({ where: { userId: v.id }, data: { lat: 33.67, lng: 73.07 } });
    expect((await as(v).get('/me')).body.user.point).toEqual({ lat: 33.67, lng: 73.07, exact: true });
    const r = await makeUser('RECIPIENT', { area: 'G-11' });
    expect((await as(r).get('/me')).body.user.point).toEqual({ ...AREA_CENTERS['G-11'], exact: false });
  });
});
