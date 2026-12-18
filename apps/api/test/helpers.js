import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { signToken } from '../src/middleware/auth.js';
import { now, minutes } from '../src/lib/clock.js';

export const app = createApp();
const passwordHash = bcrypt.hashSync('password123', 4);
let seq = 0;

export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE "AuditLog", "Notification", "FeedbackReport", "HandoverRecord",
    "CollectionTask", "Reservation", "FoodListing", "SurplusSchedule", "Volunteer", "Organization",
    "FoodProvider", "User" RESTART IDENTITY CASCADE`);
}

export async function makeUser(role, extra = {}) {
  seq += 1;
  const { verification = 'APPROVED', capacity = 50, area = 'G-9' } = extra;
  const user = await prisma.user.create({
    data: { name: `${role.toLowerCase()} ${seq}`, email: `${role.toLowerCase()}${seq}@test.local`, passwordHash, role, area },
  });
  if (role === 'PROVIDER') {
    await prisma.foodProvider.create({ data: { userId: user.id, businessName: `Bakery ${seq}`, businessType: 'Bakery', address: 'Street 1', area, verificationStatus: verification } });
  } else if (role === 'ORGANIZATION') {
    await prisma.organization.create({ data: { userId: user.id, name: `Food Bank ${seq}`, registrationNo: `R-${seq}`, address: 'Street 2', area, capacity, verificationStatus: verification } });
  } else if (role === 'VOLUNTEER') {
    await prisma.volunteer.create({ data: { userId: user.id, area } });
  }
  return prisma.user.findUnique({ where: { id: user.id }, include: { provider: true, organization: true, volunteer: true } });
}

// Returns helpers that call the API as this user.
export function as(user) {
  const auth = (req) => (user ? req.set('Authorization', `Bearer ${signToken(user)}`) : req);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body = {}) => auth(request(app).post(`/api/v1${url}`).send(body)),
    patch: (url, body = {}) => auth(request(app).patch(`/api/v1${url}`).send(body)),
    del: (url) => auth(request(app).delete(`/api/v1${url}`)),
  };
}

// Rescue deals have no priority window or daily cap, so they suit most tests.
export async function makeListing(provider, { quantity = 10, deadlineMinutes = 45, mode = 'RESCUE_DEAL', ...rest } = {}) {
  const res = await as(provider).post('/listings', {
    title: 'Fresh naan', category: 'Bakery', quantityTotal: quantity, mode,
    ...(mode === 'RESCUE_DEAL' && { price: 50, originalPrice: 100 }),
    deadline: new Date(now().getTime() + minutes(deadlineMinutes)).toISOString(), ...rest,
  });
  if (res.status !== 201) throw new Error(`listing failed: ${JSON.stringify(res.body)}`);
  return res.body.listing;
}

export async function listingRow(id) {
  return prisma.foodListing.findUnique({ where: { id } });
}

export function balanced(l) {
  return l.quantityAvailable + l.quantityReserved + l.quantityCollected + l.quantityExpired === l.quantityTotal;
}

// Reserves and confirms: a reservation waiting for handover, with its collection code.
export async function confirmed(user, listingId, quantity, needsVolunteer = false) {
  const r = await as(user).post(`/listings/${listingId}/reservations`, { quantity });
  if (r.status !== 201) throw new Error(`reserve failed: ${JSON.stringify(r.body)}`);
  const c = await as(user).post(`/reservations/${r.body.reservation.id}/confirm`, { needsVolunteer });
  if (c.status !== 200) throw new Error(`confirm failed: ${JSON.stringify(c.body)}`);
  return c.body.reservation;
}
