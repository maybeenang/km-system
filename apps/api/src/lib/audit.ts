import type { AppDb } from "../db/client";
import { auditLogs } from "../db/schema";

export async function logAudit(
  db: AppDb,
  params: {
    userId: number | null;
    action: string;
    entity: string;
    entityId?: number | null;
    payload?: unknown;
  },
) {
  await db.insert(auditLogs).values({
    userId: params.userId,
    action: params.action,
    entity: params.entity,
    entityId: params.entityId ?? null,
    payload:
      params.payload !== undefined ? JSON.stringify(params.payload) : null,
  });
}
