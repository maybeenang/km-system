import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { listAuditLogs } from "../services/audit-log-service";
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
    const query = c.req.valid("query");
    const db = c.get("db");
    return c.json(await listAuditLogs(db, query));
  }
);

export default auditLogsRoute;
