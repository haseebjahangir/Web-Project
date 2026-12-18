// Status page and error log (#20). GET /status is public (Render's health check uses
// it); 5xx errors are recorded with method, route and message, never the request
// body or query string; admins can read the log.
import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, makeUser, as } from './helpers.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../src/lib/prisma.js';
import { errorHandler, flushErrorLog } from '../src/middleware/error.js';
import { notFound } from '../src/lib/errors.js';
import { runAllJobs } from '../src/jobs/index.js';

beforeEach(async () => {
  await resetDb();
  await prisma.errorLog.deleteMany();
});

const fakeRes = () => {
  const r = { code: null, body: null };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
};

describe('status', () => {
  it('reports the API, database, live connections and the last job run', async () => {
    await runAllJobs();
    const res = await as(null).get('/status');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, database: { ok: true }, live: { connections: expect.any(Number) }, errors24h: 0 });
    expect(res.body.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(new Date(res.body.jobs.lastRunAt).getTime()).not.toBeNaN();
    expect(res.body.jobs.ok).toBe(true);
  });
});

describe('error log', () => {
  it('records a 500 with route and message, without the body or query string', async () => {
    const res = fakeRes();
    errorHandler(new Error('boom'), { method: 'POST', originalUrl: '/api/v1/listings?token=abc123', body: { password: 'hunter2' } }, res, () => {});
    expect(res.code).toBe(500);
    await flushErrorLog();
    const rows = await prisma.errorLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ method: 'POST', route: '/api/v1/listings', status: 500, message: 'boom' });
    expect(JSON.stringify(rows)).not.toMatch(/hunter2|abc123/);
    expect((await as(null).get('/status')).body.errors24h).toBe(1);
  });

  it('keeps only the kind of a database error, never the values in its message', async () => {
    const err = new Prisma.PrismaClientValidationError('Invalid `prisma.user.update()` invocation: phone: "03001234567", note: "my flat is 4B"', { clientVersion: 'test' });
    errorHandler(err, { method: 'PATCH', originalUrl: '/api/v1/me' }, fakeRes(), () => {});
    await flushErrorLog();
    const [row] = await prisma.errorLog.findMany();
    expect(row.message).toBe('PrismaClientValidationError');
    expect(JSON.stringify(row)).not.toMatch(/0300|4B/);
  });

  it('does not record expected errors (4xx)', async () => {
    errorHandler(notFound('Listing'), { method: 'GET', originalUrl: '/api/v1/listings/9' }, fakeRes(), () => {});
    await flushErrorLog();
    expect(await prisma.errorLog.count()).toBe(0);
  });

  it('admins can read the latest errors; others cannot', async () => {
    errorHandler(new Error('db hiccup'), { method: 'GET', originalUrl: '/api/v1/map' }, fakeRes(), () => {});
    await flushErrorLog();
    const res = await as(await makeUser('ADMIN')).get('/admin/errors');
    expect(res.status).toBe(200);
    expect(res.body.errors[0]).toMatchObject({ route: '/api/v1/map', message: 'db hiccup', status: 500 });
    expect((await as(await makeUser('RECIPIENT')).get('/admin/errors')).status).toBe(403);
  });
});
