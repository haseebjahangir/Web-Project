import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { loginSchema, registerSchema, DEFAULT_TIMEZONE } from '@foodloop/shared';
import { prisma } from '../../lib/prisma.js';
import { audit } from '../../lib/audit.js';
import { notifyAdmins } from '../../lib/notify.js';
import { invalid, unauthorized, forbidden } from '../../lib/errors.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth, signToken, setAuthCookie, clearAuthCookie } from '../../middleware/auth.js';
import { config } from '../../config.js';
import { publicUser, userInclude } from '../views.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 10_000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Wait a few minutes and try again.' } },
});

authRouter.post('/auth/register', authLimiter, validate({ body: registerSchema }), async (req, res) => {
  const d = req.valid.body;
  if (await prisma.user.findUnique({ where: { email: d.email } })) {
    throw invalid({ email: 'An account with this email already exists.' });
  }
  const passwordHash = await bcrypt.hash(d.password, 12);
  const user = await prisma.$transaction(async (tx) => {
    const pin = { lat: d.lat ?? null, lng: d.lng ?? null };
    const created = await tx.user.create({ data: { name: d.name, email: d.email, passwordHash, role: d.role, phone: d.phone, area: d.area } });
    if (d.role === 'PROVIDER') {
      await tx.foodProvider.create({ data: { userId: created.id, businessName: d.businessName, address: d.address, area: d.area, timezone: DEFAULT_TIMEZONE, ...pin } });
    } else if (d.role === 'ORGANIZATION') {
      await tx.organization.create({ data: { userId: created.id, name: d.orgName, registrationNo: d.regNo, address: d.address || d.area, area: d.area, capacity: d.capacity ?? 30, ...pin } });
    } else if (d.role === 'VOLUNTEER') {
      await tx.volunteer.create({ data: { userId: created.id, area: d.area, maxPortions: d.capacity ?? 20, ...pin } });
    }
    await audit(tx, { actorId: created.id, action: 'REGISTER', entity: 'User', entityId: created.id, details: { role: d.role } });
    if (d.role === 'PROVIDER' || d.role === 'ORGANIZATION') {
      await notifyAdmins(tx, 'verification.requested', `${d.businessName || d.orgName} signed up and is waiting for verification.`, '/admin/verifications');
    }
    return tx.user.findUnique({ where: { id: created.id }, include: userInclude });
  });
  setAuthCookie(res, signToken(user));
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post('/auth/login', authLimiter, validate({ body: loginSchema }), async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await prisma.user.findUnique({ where: { email }, include: userInclude });
  // Same message for unknown email and wrong password, so emails can't be probed.
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw unauthorized('That email and password do not match.');
  if (user.status === 'SUSPENDED') throw forbidden('This account is suspended. Contact the FoodLoop admin.');
  setAuthCookie(res, signToken(user));
  await audit(null, { actorId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id });
  res.json({ user: publicUser(user) });
});

authRouter.post('/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
