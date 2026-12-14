import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: `${config.tokenDays}d` });
}

export function setAuthCookie(res, token) {
  res.cookie(config.cookieName, token, {
    httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: config.tokenDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(config.cookieName, { path: '/' });
}

async function loadUser(req) {
  const header = req.headers.authorization;
  const token = req.cookies?.[config.cookieName] || (header?.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
  // Load fresh from the database so suspensions and approvals apply immediately.
  return prisma.user.findUnique({
    where: { id: Number(payload.sub) },
    include: { provider: true, organization: true, volunteer: true },
  });
}

export async function optionalAuth(req, _res, next) {
  req.user = await loadUser(req);
  next();
}

export async function requireAuth(req, _res, next) {
  const user = await loadUser(req);
  if (!user) throw unauthorized();
  if (user.status === 'SUSPENDED') throw forbidden('Your account is suspended. Contact the FoodLoop team.');
  req.user = user;
  next();
}

// Role checks run on the server for every protected route (NFR3).
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

// Providers and organizations must be approved by an admin first (FR2).
export function requireVerified(req, _res, next) {
  const profile = req.user.role === 'PROVIDER' ? req.user.provider
    : req.user.role === 'ORGANIZATION' ? req.user.organization : null;
  if (profile && profile.verificationStatus !== 'APPROVED') {
    throw forbidden(profile.verificationStatus === 'REJECTED'
      ? 'Your account was not approved. Check your profile for the reason.'
      : 'Your account is waiting for approval by an administrator.');
  }
  next();
}
