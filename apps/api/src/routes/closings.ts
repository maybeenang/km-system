import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { closeMonthlyPeriod, listClosings } from "../services/closing-service";
import type { AppEnv } from "../types/env";

const closingsRoute = new Hono<AppEnv>();

closingsRoute.use("*", authMiddleware);

closingsRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive().optional(),
    })
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    const result = await listClosings(db, {
      canViewAll,
      userBranchIds: user.branchIds,
      ...query,
    });

    return c.json(result);
  }
);

closingsRoute.post(
  "/",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator(
    "json",
    z.object({
      branchId: z.number().int().positive(),
      period: z.string().regex(/^\d{4}-\d{2}$/, "Format periode YYYY-MM"),
    })
  ),
  async (c) => {
    const { branchId, period } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const created = await closeMonthlyPeriod(db, {
      branchId,
      period,
      userId: Number(user.sub),
    });

    return c.json({ data: created }, 201);
  }
);

export default closingsRoute;
