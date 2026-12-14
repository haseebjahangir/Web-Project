import { prisma } from './prisma.js';

// Records an important operation (NFR6). Pass a transaction client as `db`
// so the audit row commits or rolls back with the change it describes.
export function audit(db, { actorId = null, action, entity, entityId, details }) {
  return (db || prisma).auditLog.create({
    data: { actorId, action, entity, entityId, details: details ?? undefined },
  });
}
