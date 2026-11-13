import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { branches } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const branchSchema = z.object({
  name: z.string().min(1),
});

const branchesRoute = new Hono<AppEnv>();

branchesRoute.use("*", authMiddleware);

branchesRoute.get("/", zValidator("query", paginationQuerySchema), async (c) => {
  const user = c.get("user");
  const { cursor, limit } = c.req.valid("query");
  const db = drizzle(c.env.DB);

  const canViewAll = user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
  if (!canViewAll && user.branchIds.length === 0) {
    return c.json({ data: [], nextCursor: null, hasMore: false });
  }

  const conditions = [];
  if (!canViewAll) conditions.push(inArray(branches.id, user.branchIds));
  if (cursor) conditions.push(lt(branches.id, cursor));

  const rows = await db
    .select()
    .from(branches)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(branches.id))
    .limit(limit + 1);

  return c.json(buildPaginatedResponse(rows, limit));
});

branchesRoute.post(
  "/",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", branchSchema),
  async (c) => {
    const { name } = c.req.valid("json");
    const db = drizzle(c.env.DB);

    const user = c.get("user");
    const [created] = await db.insert(branches).values({ name }).returning();
    await logAudit(db, {
      userId: Number(user.sub),
      action: "CREATE",
      entity: "branches",
      entityId: created.id,
      payload: { name },
    });
    return c.json({ data: created }, 201);
  }
);

branchesRoute.patch(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", branchSchema),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const { name } = c.req.valid("json");
    const db = drizzle(c.env.DB);

    const [updated] = await db
      .update(branches)
      .set({ name })
      .where(eq(branches.id, id))
      .returning();

    if (!updated) return c.json({ error: "Branch not found" }, 404);
    const user = c.get("user");
    await logAudit(db, {
      userId: Number(user.sub),
      action: "UPDATE",
      entity: "branches",
      entityId: id,
      payload: { name },
    });
    return c.json({ data: updated });
  }
);

branchesRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const db = drizzle(c.env.DB);
    const [deleted] = await db
      .delete(branches)
      .where(eq(branches.id, id))
      .returning();

    if (!deleted) return c.json({ error: "Branch not found" }, 404);
    const user = c.get("user");
    await logAudit(db, {
      userId: Number(user.sub),
      action: "DELETE",
      entity: "branches",
      entityId: id,
    });
    return c.json({ ok: true });
  }
);

export default branchesRoute;
