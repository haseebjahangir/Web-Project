// Impact report (#13): the last 7 days and this month for a provider or an organization,
// with a by-day series for the chart and the top items. Printed from the web page.
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, makeUser, makeListing, as, confirmed } from './helpers.js';
import { resetClock, now } from '../src/lib/clock.js';
import { monthStart } from '../src/modules/analytics/impact.service.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  resetClock();
  await resetDb();
});

const DAY = 86_400_000;
async function collect(r, daysAgo = 0) {
  await prisma.reservation.update({ where: { id: r.id }, data: { status: 'COLLECTED', collectedAt: new Date(now().getTime() - daysAgo * DAY) } });
}

describe('impact report', () => {
  it("adds up a provider's collected food for the week and month, by day and by item", async () => {
    const p = await makeUser('PROVIDER');
    const naan = await makeListing(p, { quantity: 20, unit: 'portions' });
    const rolls = await makeListing(p, { quantity: 20, title: 'Dinner rolls', unit: 'portions' });
    const [a, b, c] = [await makeUser('RECIPIENT'), await makeUser('RECIPIENT'), await makeUser('ORGANIZATION')];
    await collect(await confirmed(a, naan.id, 2));
    await collect(await confirmed(b, rolls.id, 1), 1);
    const old = await confirmed(c, naan.id, 5);
    await collect(old, 8);

    const res = await as(p).get('/me/report');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(p.provider.businessName);
    expect(res.body.week.meals).toBe(3);
    const oldInMonth = new Date(now().getTime() - 8 * DAY) >= monthStart(now());
    expect(res.body.month.meals).toBe(oldInMonth ? 8 : 3);
    expect(res.body.byDay).toHaveLength(7);
    expect(res.body.byDay.at(-1)).toMatchObject({ meals: 2 });
    expect(res.body.byDay.at(-2)).toMatchObject({ meals: 1 });
    expect(res.body.byDay.reduce((s, d) => s + d.meals, 0)).toBe(3);
    expect(res.body.topItems[0]).toMatchObject({ title: 'Fresh naan', quantity: oldInMonth ? 7 : 2, unit: 'portions' });
  });

  it("an organization's report counts what it collected", async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p, { quantity: 20 });
    const org = await makeUser('ORGANIZATION');
    await collect(await confirmed(org, l.id, 4));
    const res = await as(org).get('/me/report');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(org.organization.name);
    expect(res.body.week.meals).toBe(4);
  });

  it('is only for providers and organizations', async () => {
    expect((await as(await makeUser('RECIPIENT')).get('/me/report')).status).toBe(403);
    expect((await as(await makeUser('VOLUNTEER')).get('/me/report')).status).toBe(403);
    expect((await as(null).get('/me/report')).status).toBe(401);
  });
});
