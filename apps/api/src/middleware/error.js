import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import { zodDetails } from './validate.js';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';

// Server errors are recorded for the admin Errors tab and the status page (#20):
// method, path without its query string (it can carry tokens) and the message.
// Never the request body. Writing the record never delays or breaks the response.
let pending = Promise.resolve();
function recordError(err, req, status) {
  const route = String(req.originalUrl ?? req.url ?? '').split('?')[0].slice(0, 200);
  // Prisma's messages quote the values of the failed call (phone numbers, notes):
  // keep only the error's kind and code for those.
  const isPrisma = /^PrismaClient/.test(err?.constructor?.name ?? '');
  const message = isPrisma
    ? [err.constructor.name, err.code].filter(Boolean).join(' ')
    : String(err?.message || 'Unknown error').slice(0, 500);
  pending = pending
    .then(() => prisma.errorLog.create({ data: { method: String(req.method ?? '').slice(0, 10), route, status, message } }))
    .catch(() => {});
}

/** Resolves once every error record started so far is written (tests). */
export function flushErrorLog() {
  return pending;
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}.` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(422).json({ error: { code: 'VALIDATION', message: 'Some details need fixing.', details: zodDetails(err) } });
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return res.status(409).json({ error: { code: 'DUPLICATE', message: 'That already exists.' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'The request body is not valid JSON.' } });
  }
  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: err.code === 'LIMIT_FILE_SIZE' ? 'Images must be 2 MB or smaller.' : err.message } });
  }
  // Postgres still replaying its log after a restart: say so, instead of a generic failure.
  if (err instanceof Prisma.PrismaClientInitializationError || /database system is starting up|Can't reach database server/i.test(err?.message ?? '')) {
    return res.status(503).json({ error: { code: 'DB_STARTING', message: 'The database is starting up. Try again in a few seconds.' } });
  }
  if (!config.isTest) console.error(err);
  recordError(err, req, 500);
  // Never leak stack traces to clients.
  return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong on our side. Try again.' } });
}
