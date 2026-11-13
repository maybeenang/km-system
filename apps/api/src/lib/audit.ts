import type { DrizzleD1Database } from "drizzle-orm/d1";
import { auditLogs } from "../db/schema";

export async function logAudit(
  db: DrizzleD1Database,
  params: {
    userId: number | null;
    action: string;
    entity: string;
    entityId?: number | null;
    payload?: unknown;
  }
) {
  await db.insert(auditLogs).values({
    userId: params.userId,
    action: params.action,
    entity: params.entity,
    entityId: params.entityId ?? null,
    payload: params.payload !== undefined ? JSON.stringify(params.payload) : null,
  });
}
