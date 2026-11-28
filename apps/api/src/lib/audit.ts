import { prisma } from '../lib/prisma';

export async function recordAuditLog(params: {
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
}) {
  await prisma.auditLog.create({
    data: {
      actorId: params.actorId ?? null,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      requestId: params.requestId ?? null,
      metadata: (params.metadata ?? {}) as any,
    },
  });
}
