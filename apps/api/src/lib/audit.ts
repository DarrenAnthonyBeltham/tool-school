import { auditLogs } from '@tool-school/db';
import { db } from './db';
import { rootLogger } from './logger';

export interface AuditLogInput {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      metadataJson: input.metadata ?? null,
      ipAddress: input.ipAddress ?? null
    });
  } catch (error) {
    rootLogger.warn(
      { err: error, action: input.action, targetType: input.targetType },
      'audit_log_write_failed'
    );
  }
}
