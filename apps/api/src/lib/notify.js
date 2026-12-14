import { prisma } from './prisma.js';

// In-app notifications only, so the platform needs no third-party service.
export function notify(db, userId, type, message, link) {
  return (db || prisma).notification.create({ data: { userId, type, message, link } });
}

export async function notifyAdmins(db, type, message, link) {
  const client = db || prisma;
  const admins = await client.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  await client.notification.createMany({ data: admins.map((a) => ({ userId: a.id, type, message, link })) });
}
