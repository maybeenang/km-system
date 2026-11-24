import { and, desc, eq, gte, lt } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { buildPaginatedResponse } from "@bengkel/shared";
import { auditLogs, users } from "../db/schema";
import { wibDateEndExclusiveUtc, wibDateStartUtc } from "../lib/jakarta-date";

export async function listAuditLogs(
  db: AppDb,
  params: {
    cursor?: number;
    limit: number;
    startDate?: string;
    endDate?: string;
  },
) {
  const conditions = [];
  if (params.startDate?.trim()) {
    conditions.push(gte(auditLogs.createdAt, wibDateStartUtc(params.startDate.trim())));
  }
  if (params.endDate?.trim()) {
    conditions.push(lt(auditLogs.createdAt, wibDateEndExclusiveUtc(params.endDate.trim())));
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
