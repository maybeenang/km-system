import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, gte, lt, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { auditLogs, users } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import type { AppEnv } from "../types/env";

const auditLogsRoute = new Hono<AppEnv>();

auditLogsRoute.use(
  "*",
  authMiddleware,
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS)
);

auditLogsRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    })
  ),
  async (c) => {
    const { cursor, limit, startDate, endDate } = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const conditions = [];
    if (startDate?.trim()) {
      conditions.push(gte(auditLogs.createdAt, `${startDate.trim()} 00:00:00`));
    }
    if (endDate?.trim()) {
      conditions.push(lte(auditLogs.createdAt, `${endDate.trim()} 23:59:59`));
    }
    if (cursor) conditions.push(lt(auditLogs.id, cursor));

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
      .limit(limit + 1);

    return c.json(buildPaginatedResponse(rows, limit));
  }
);

export default auditLogsRoute;
