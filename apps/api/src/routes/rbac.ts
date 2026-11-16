import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { accessIdentifierSchema, PERMISSIONS } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createRole,
  listPermissions,
  listRolesWithPermissions,
  updateRolePermissions,
} from "../services/rbac-service";
import type { AppEnv } from "../types/env";

const rbacRoute = new Hono<AppEnv>();

rbacRoute.use("*", authMiddleware, requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS));

rbacRoute.get("/roles", async (c) => {
  const db = drizzle(c.env.DB);
  return c.json({ data: await listRolesWithPermissions(db) });
});

rbacRoute.get("/permissions", async (c) => {
  const db = drizzle(c.env.DB);
  return c.json({ data: await listPermissions(db) });
});

rbacRoute.post(
  "/roles",
  zValidator(
    "json",
    z.object({
      name: accessIdentifierSchema,
      description: z.string().optional().nullable(),
      permissionIds: z.array(z.number().int()).optional(),
    })
  ),
  async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await createRole(db, Number(actor.sub), body);
    if (res.conflict) return c.json({ error: "Nama role sudah digunakan" }, 409);
    return c.json({ data: res.data }, 201);
  }
);

rbacRoute.put(
  "/roles/:id/permissions",
  zValidator("json", z.object({ permissionIds: z.array(z.number().int()) })),
  async (c) => {
    const roleId = Number(c.req.param("id"));
    if (Number.isNaN(roleId)) return c.json({ error: "Invalid ID" }, 400);

    const { permissionIds } = c.req.valid("json");
    const actor = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await updateRolePermissions(
      db,
      roleId,
      Number(actor.sub),
      permissionIds
    );
    if (!res) return c.json({ error: "Role not found" }, 404);
    return c.json(res);
  }
);

export default rbacRoute;
