import { and, desc, eq, gte, lt, lte } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { auditLogs, users } from "../db/schema";

export async function listAuditLogs(
  db: DrizzleD1Database,
  params: {
    cursor?: number;
    limit: number;
    startDate?: string;
    endDate?: string;
  }
) {
  const conditions = [];
  if (params.startDate?.trim()) {
    conditions.push(
      gte(auditLogs.createdAt, `${params.startDate.trim()} 00:00:00`)
    );
  }
  if (params.endDate?.trim()) {
    conditions.push(
      lte(auditLogs.createdAt, `${params.endDate.trim()} 23:59:59`)
    );
  }
  if (params.cursor) conditions.push(lt(auditLogs.id, params.cursor));

  const rows = await db
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      userName: users.name,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      payload: auditLogs.payload,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}
