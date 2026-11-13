import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS } from "@bengkel/shared";
import { roles, permissions, rolePermissions } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const rbacRoute = new Hono<AppEnv>();

rbacRoute.use("*", authMiddleware, requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS));

rbacRoute.get("/roles", async (c) => {
  const db = drizzle(c.env.DB);
  const [roleRows, rpRows] = await Promise.all([
    db.select().from(roles),
    db.select().from(rolePermissions),
  ]);

  const data = roleRows.map((role) => ({
    ...role,
    permissionIds: rpRows
      .filter((rp) => rp.roleId === role.id)
      .map((rp) => rp.permissionId),
  }));

  return c.json({ data });
});

rbacRoute.get("/permissions", async (c) => {
  const db = drizzle(c.env.DB);
  const rows = await db.select().from(permissions);
  return c.json({ data: rows });
});

rbacRoute.post(
  "/roles",
  zValidator(
    "json",
    z.object({
      name: z.string().min(1),
      description: z.string().optional().nullable(),
      permissionIds: z.array(z.number().int()).optional(),
    })
  ),
  async (c) => {
    const body = c.req.valid("json");
    const db = drizzle(c.env.DB);

    const [existing] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, body.name))
      .limit(1);

    if (existing) {
      return c.json({ error: "Nama role sudah digunakan" }, 409);
    }

    const [created] = await db
      .insert(roles)
      .values({
        name: body.name,
        description: body.description ?? null,
      })
      .returning();

    if (body.permissionIds && body.permissionIds.length > 0) {
      await db.insert(rolePermissions).values(
        body.permissionIds.map((permissionId) => ({
          roleId: created.id,
          permissionId,
        }))
      );
    }

    const actor = c.get("user");
    await logAudit(db, {
      userId: Number(actor.sub),
      action: "CREATE",
      entity: "roles",
      entityId: created.id,
      payload: { name: body.name, permissionIds: body.permissionIds ?? [] },
    });

    return c.json(
      { data: { ...created, permissionIds: body.permissionIds ?? [] } },
      201
    );
  }
);

rbacRoute.put(
  "/roles/:id/permissions",
  zValidator("json", z.object({ permissionIds: z.array(z.number().int()) })),
  async (c) => {
    const roleId = Number(c.req.param("id"));
    if (Number.isNaN(roleId)) return c.json({ error: "Invalid ID" }, 400);

    const { permissionIds } = c.req.valid("json");
    const db = drizzle(c.env.DB);

    const [role] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) return c.json({ error: "Role not found" }, 404);

    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));

    if (permissionIds.length > 0) {
      await db
        .insert(rolePermissions)
        .values(permissionIds.map((permissionId) => ({ roleId, permissionId })));
    }

    const actor = c.get("user");
    await logAudit(db, {
      userId: Number(actor.sub),
      action: "UPDATE",
      entity: "role_permissions",
      entityId: roleId,
      payload: { permissionIds },
    });

    return c.json({ ok: true, roleId, permissionIds });
  }
);

export default rbacRoute;
