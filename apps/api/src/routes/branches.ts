import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema, branchUpdateSchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createBranch,
  deleteBranch,
  listBranchMembers,
  listBranches,
  updateBranch,
} from "../services/branch-service";
import type { AppEnv } from "../types/env";

const branchSchema = z.object({
  name: z.string().min(1),
});

const branchesRoute = new Hono<AppEnv>();

branchesRoute.use("*", authMiddleware);

branchesRoute.get(
  "/",
  zValidator("query", paginationQuerySchema),
  async (c) => {
    const user = c.get("user");
    const { cursor, limit } = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json(
      await listBranches(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        cursor,
        limit,
      }),
    );
  },
);

branchesRoute.get(
  "/:id/members",
  requirePermission(PERMISSIONS.WO_ASSIGN),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const { id } = c.req.valid("param");

    const user = c.get("user");
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
      !user.branchIds.includes(id)
    )
      return c.json({ error: "Cabang di luar akses Anda" }, 403);

    const db = drizzle(c.env.DB);
    return c.json({ data: await listBranchMembers(db, id) });
  },
);

branchesRoute.post(
  "/",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", branchSchema),
  async (c) => {
    const { name } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const created = await createBranch(db, Number(user.sub), name);
    return c.json({ data: created }, 201);
  },
);

branchesRoute.patch(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", branchUpdateSchema),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const { name, sortOrder } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const updated = await updateBranch(db, id, Number(user.sub), name, sortOrder);
    if (!updated) return c.json({ error: "Branch not found" }, 404);
    return c.json({ data: updated });
  },
);

branchesRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const deleted = await deleteBranch(db, id, Number(user.sub));
    if (!deleted) return c.json({ error: "Branch not found" }, 404);
    return c.json({ ok: true });
  },
);

export default branchesRoute;
