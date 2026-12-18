// A database that is still starting answers 503 with a plain message, not a raw 500.
import { describe, it, expect } from 'vitest';
import { Prisma } from '@prisma/client';
import { errorHandler } from '../src/middleware/error.js';

const fakeRes = () => { const r = {}; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };

describe('errorHandler', () => {
  it('answers 503 DB_STARTING when the database cannot be reached yet', () => {
    const res = fakeRes();
    errorHandler(new Prisma.PrismaClientInitializationError("Can't reach database server", '6.0.0', 'P1001'), {}, res, () => {});
    expect(res.code).toBe(503);
    expect(res.body.error.code).toBe('DB_STARTING');
  });
  it('treats "the database system is starting up" the same way', () => {
    const res = fakeRes();
    errorHandler(new Prisma.PrismaClientUnknownRequestError('FATAL: the database system is starting up', { clientVersion: '6.0.0' }), {}, res, () => {});
    expect(res.code).toBe(503);
  });
});
