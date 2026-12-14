// Pure rules: no database needed.
import { describe, it, expect } from 'vitest';
import { createListingSchema, registerSchema, templateSchema } from '@foodloop/shared';
import { priorityEndsAt, capLiftsAt, maxPerRequest, holdExpiry, startOfLocalDay } from '../src/modules/allocation/rules.js';
import { scoreRequest, allocate, WEIGHTS } from '../src/modules/allocation/scoring.js';
import { dueOccurrence } from '../src/modules/templates/template.service.js';
import { zonedTimeToUtc } from '../src/lib/time.js';

const MIN = 60_000;
const t0 = new Date('2026-12-14T12:00:00Z');
const plus = (m) => new Date(t0.getTime() + m * MIN);

describe('priority window for donations (DECISIONS D-1)', () => {
  it('lasts 60 minutes on a long listing', () => {
    expect(priorityEndsAt(t0, plus(600))).toEqual(plus(60));
  });
  it('is cut to 25% of the time to the deadline on a short listing', () => {
    expect(priorityEndsAt(t0, plus(120))).toEqual(plus(30));
  });
});

describe('per-request cap', () => {
  const base = { listedAt: t0, deadline: plus(200) };
  it('lets an individual take 30% of what is left', () => {
    expect(maxPerRequest({ ...base, available: 20, role: 'RECIPIENT', now: plus(10) })).toBe(6);
  });
  it('lets an organization take 60%', () => {
    expect(maxPerRequest({ ...base, available: 20, role: 'ORGANIZATION', now: plus(10) })).toBe(12);
  });
  it('always allows at least one', () => {
    expect(maxPerRequest({ ...base, available: 2, role: 'RECIPIENT', now: plus(10) })).toBe(1);
  });
  it('lifts the cap in the last 25% so nothing is wasted', () => {
    expect(capLiftsAt(t0, plus(200))).toEqual(plus(150));
    expect(maxPerRequest({ ...base, available: 20, role: 'RECIPIENT', now: plus(151) })).toBe(20);
  });
  it('returns 0 when nothing is left', () => {
    expect(maxPerRequest({ ...base, available: 0, role: 'ORGANIZATION', now: plus(10) })).toBe(0);
  });
});

describe('holds and days', () => {
  it('holds for 15 minutes but never past the deadline', () => {
    expect(holdExpiry(t0, plus(60))).toEqual(plus(15));
    expect(holdExpiry(t0, plus(5))).toEqual(plus(5));
  });
  it('starts the day at midnight in Pakistan', () => {
    // 12:00 UTC is 17:00 in Karachi; that day started at 19:00 UTC the day before.
    expect(startOfLocalDay(t0).toISOString()).toBe('2026-12-13T19:00:00.000Z');
  });
});

describe('weighted score', () => {
  it('weights add up to 1', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it('gives a perfect request a score of 1', () => {
    expect(scoreRequest({ requestedQty: 10, sameArea: true, receivedLast7d: 0, capacity: 50, strikes: 0 }).score).toBe(1);
  });
  it('prefers an organization that has received less food this week', () => {
    const fresh = scoreRequest({ requestedQty: 10, sameArea: true, receivedLast7d: 0, capacity: 50, strikes: 0 }).score;
    const served = scoreRequest({ requestedQty: 10, sameArea: true, receivedLast7d: 60, capacity: 50, strikes: 0 }).score;
    expect(fresh).toBeGreaterThan(served);
  });
  it('lowers the score for asking more than you can carry', () => {
    const fits = scoreRequest({ requestedQty: 20, sameArea: true, receivedLast7d: 0, capacity: 40, strikes: 0 }).score;
    const tooMuch = scoreRequest({ requestedQty: 40, sameArea: true, receivedLast7d: 0, capacity: 20, strikes: 0 }).score;
    expect(fits).toBeGreaterThan(tooMuch);
  });
  it('lowers the score for recent no-shows', () => {
    const a = scoreRequest({ requestedQty: 10, sameArea: false, receivedLast7d: 0, capacity: 50, strikes: 0 }).score;
    const b = scoreRequest({ requestedQty: 10, sameArea: false, receivedLast7d: 0, capacity: 50, strikes: 2 }).score;
    expect(a).toBeGreaterThan(b);
  });
});

describe('allocation', () => {
  it('serves the best score first and partly fills the last winner', () => {
    const out = allocate(30, [
      { id: 1, quantity: 20, score: 0.6, createdAt: 1 },
      { id: 2, quantity: 25, score: 0.9, createdAt: 2 },
      { id: 3, quantity: 5, score: 0.4, createdAt: 3 },
    ]);
    expect(out).toEqual([{ id: 2, granted: 25 }, { id: 1, granted: 5 }, { id: 3, granted: 0 }]);
  });
  it('breaks ties by who asked first', () => {
    const out = allocate(5, [{ id: 1, quantity: 5, score: 0.5, createdAt: 9 }, { id: 2, quantity: 5, score: 0.5, createdAt: 3 }]);
    expect(out[0]).toEqual({ id: 2, granted: 5 });
  });
});

describe('validation', () => {
  const deal = { title: 'Kheer cups', category: 'Desserts', quantityTotal: 10, deadline: plus(60).toISOString(), mode: 'RESCUE_DEAL' };
  it('accepts a rescue deal at half price', () => {
    expect(createListingSchema.safeParse({ ...deal, price: 60, originalPrice: 120 }).success).toBe(true);
  });
  it('rejects a rescue deal less than 50% off', () => {
    const r = createListingSchema.safeParse({ ...deal, price: 70, originalPrice: 120 });
    expect(r.success).toBe(false);
    expect(r.error.issues[0].path).toEqual(['price']);
  });
  it('ignores price on a donation', () => {
    expect(createListingSchema.safeParse({ ...deal, mode: 'DONATION' }).success).toBe(true);
  });
  it('needs business details from a provider', () => {
    const r = registerSchema.safeParse({ name: 'Ali', email: 'a@b.pk', password: 'longenough', role: 'PROVIDER', area: 'G-9' });
    expect(r.error.issues.map((i) => i.path[0]).sort()).toEqual(['address', 'businessName']);
  });
  it('does not allow registering as admin', () => {
    expect(registerSchema.safeParse({ name: 'Ali', email: 'a@b.pk', password: 'longenough', role: 'ADMIN', area: 'G-9' }).success).toBe(false);
  });
  it('needs at least 30 minutes of pickup on a template', () => {
    expect(templateSchema.safeParse({ title: 'Bread', quantity: 5, postAt: '22:00', pickupMinutes: 10, days: [1] }).success).toBe(false);
  });
});

describe('recurring drafts', () => {
  const tpl = { active: true, daysOfWeek: [1], publishTime: '21:30', pickupMinutes: 120, lastPublishedOn: null };
  const zone = 'Asia/Karachi';
  // 2026-12-14 is a Monday.
  const postAt = zonedTimeToUtc('2026-12-14', '21:30', zone);
  it('converts Karachi wall time to UTC', () => {
    expect(postAt.toISOString()).toBe('2026-12-14T16:30:00.000Z');
  });
  it('is due after the post time on a chosen day', () => {
    const due = dueOccurrence(tpl, zone, new Date(postAt.getTime() + 5 * MIN));
    expect(due.localDate).toBe('2026-12-14');
    expect(due.deadline.toISOString()).toBe('2026-12-14T18:30:00.000Z');
  });
  it('is not due before the time, twice a day, or on other days', () => {
    expect(dueOccurrence(tpl, zone, new Date(postAt.getTime() - MIN))).toBeNull();
    expect(dueOccurrence({ ...tpl, lastPublishedOn: '2026-12-14' }, zone, new Date(postAt.getTime() + MIN))).toBeNull();
    expect(dueOccurrence({ ...tpl, daysOfWeek: [2] }, zone, new Date(postAt.getTime() + MIN))).toBeNull();
  });
  it('skips the day if too little pickup time is left', () => {
    expect(dueOccurrence(tpl, zone, new Date(postAt.getTime() + 110 * MIN))).toBeNull();
  });
});
