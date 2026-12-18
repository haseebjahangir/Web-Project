// Faster posting (#15): a category suggested from the title, and several listings in
// one go (at most 10, all or nothing, each row checked like a single listing).
import { describe, it, expect, beforeEach } from 'vitest';
import { suggestCategory } from '@foodloop/shared';
import { resetDb, makeUser, as } from './helpers.js';
import { resetClock, now, minutes } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';

describe('suggestCategory', () => {
  it.each([
    ['Chicken biryani', 'Cooked meals'],
    ['Chapli kebab rolls', 'Cooked meals'],
    ['Daal chawal', 'Cooked meals'],
    ['Dinner rolls', 'Bakery'],
    ['Butter croissants', 'Bakery'],
    ['FRESH NAAN', 'Bakery'],
    ['Seasonal fruit boxes', 'Fruit & vegetables'],
    ['Kheer cups', 'Desserts'],
    ['Mango lassi', 'Drinks'],
    ['Fresh yogurt', 'Dairy'],
    ['Instant noodles packs', 'Packaged food'],
  ])('%s → %s', (title, category) => {
    expect(suggestCategory(title)).toBe(category);
  });

  it('suggests nothing when it cannot tell', () => {
    expect(suggestCategory('Assorted items')).toBeNull();
    expect(suggestCategory('')).toBeNull();
  });
});

describe('bulk posting', () => {
  beforeEach(async () => {
    resetClock();
    await resetDb();
  });
  const row = (title, extra = {}) => ({
    title, category: 'Cooked meals', quantityTotal: 5, mode: 'DONATION',
    deadline: new Date(now().getTime() + minutes(90)).toISOString(), ...extra,
  });

  it('posts up to 10 listings at once', async () => {
    const p = await makeUser('PROVIDER');
    const res = await as(p).post('/listings/bulk', { listings: [row('Chicken karahi'), row('Daal chawal'), row('Naan', { category: 'Bakery', mode: 'RESCUE_DEAL', price: 20, originalPrice: 60 })] });
    expect(res.status).toBe(201);
    expect(res.body.listings.map((l) => l.title)).toEqual(['Chicken karahi', 'Daal chawal', 'Naan']);
    expect(await prisma.foodListing.count({ where: { status: 'ACTIVE' } })).toBe(3);
  });

  it('is all or nothing: one bad row names the row and nothing is posted', async () => {
    const p = await makeUser('PROVIDER');
    const res = await as(p).post('/listings/bulk', { listings: [row('Chicken karahi'), row('Rolls', { mode: 'RESCUE_DEAL', price: 90, originalPrice: 100 })] });
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.error.details)).toContain('listings.1.price');
    const late = await as(p).post('/listings/bulk', { listings: [row('Chicken karahi'), row('Old rice', { deadline: new Date(now().getTime() - minutes(5)).toISOString() })] });
    expect(late.status).toBe(422);
    expect(Object.keys(late.body.error.details)).toEqual(['listings.1.deadline']);
    expect(await prisma.foodListing.count()).toBe(0);
  });

  it('takes 1 to 10 rows, from verified providers only', async () => {
    const p = await makeUser('PROVIDER');
    expect((await as(p).post('/listings/bulk', { listings: [] })).status).toBe(422);
    expect((await as(p).post('/listings/bulk', { listings: Array.from({ length: 11 }, (_, i) => row(`Dish ${i + 1}`)) })).status).toBe(422);
    expect((await as(await makeUser('RECIPIENT')).post('/listings/bulk', { listings: [row('Rice')] })).status).toBe(403);
    expect((await as(await makeUser('PROVIDER', { verification: 'PENDING' })).post('/listings/bulk', { listings: [row('Rice')] })).status).toBe(403);
  });
});
