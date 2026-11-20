import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { roles, users } from "../db/schema";
import { logAudit } from "../lib/audit";
import { accessIdentifierSchema, PERMISSIONS } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createRole,
  listPermissions,
  listRolesWithPermissions,
  updateRolePermissions,
  mutatePermission,
} from "../services/rbac-service";
import type { AppEnv } from "../types/env";

const rbacRoute = new Hono<AppEnv>();
const systemRoles = [
  "super-admin",
  "owner",
  "karyawan",
  "system-automatic-closing",
];

rbacRoute.use(
  "*",
  authMiddleware,
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
);

rbacRoute.get("/roles", async (c) => {
  const db = drizzle(c.env.DB);
  return c.json({ data: await listRolesWithPermissions(db) });
});

rbacRoute.get("/permissions", async (c) => {
  const db = drizzle(c.env.DB);
  return c.json({ data: await listPermissions(db) });
});

const permissionSchema = z.object({
  slug: accessIdentifierSchema.max(80),
  description: z.string().trim().max(500).nullable().optional(),
});
const permissionIdSchema = z.object({ id: z.coerce.number().int().positive() });

rbacRoute.post(
  "/permissions",
  zValidator("json", permissionSchema),
  async (c) => {
    const result = await mutatePermission(
      c.env.DB,
      Number(c.get("user").sub),
      "create",
      c.req.valid("json"),
    );
    if (result.status === "duplicate")
      return c.json({ error: "Kode permission sudah digunakan" }, 409);
    if (result.status !== "ok")
      return c.json({ error: "Permission tidak dapat dibuat" }, 400);
    return c.json({ data: result.data }, 201);
  },
);

rbacRoute.patch(
  "/permissions/:id",
  zValidator("param", permissionIdSchema),
  zValidator("json", permissionSchema),
  async (c) => {
    const result = await mutatePermission(
      c.env.DB,
      Number(c.get("user").sub),
      "update",
      { id: c.req.valid("param").id, ...c.req.valid("json") },
    );
    if (result.status === "not_found")
      return c.json({ error: "Permission tidak ditemukan" }, 404);
    if (result.status === "protected")
      return c.json(
        { error: "Kode permission sistem tidak dapat diubah" },
        403,
      );
    if (result.status === "duplicate")
      return c.json({ error: "Kode permission sudah digunakan" }, 409);
    return c.json({ data: result.data });
  },
);

rbacRoute.delete(
  "/permissions/:id",
  zValidator("param", permissionIdSchema),
  async (c) => {
    const result = await mutatePermission(
      c.env.DB,
      Number(c.get("user").sub),
      "delete",
      { id: c.req.valid("param").id },
    );
    if (result.status === "not_found")
      return c.json({ error: "Permission tidak ditemukan" }, 404);
    if (result.status === "protected")
      return c.json({ error: "Permission sistem tidak dapat dihapus" }, 403);
    return c.json({ ok: true });
  },
);

rbacRoute.post(
  "/roles",
  zValidator(
    "json",
    z.object({
      name: accessIdentifierSchema,
      description: z.string().optional().nullable(),
      permissionIds: z.array(z.number().int()).optional(),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json");
    if (systemRoles.includes(body.name))
      return c.json({ error: "Nama role sistem dicadangkan" }, 409);
    const actor = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await createRole(db, Number(actor.sub), body);
    if (res.conflict)
      return c.json({ error: "Nama role sudah digunakan" }, 409);
    return c.json({ data: res.data }, 201);
  },
);

rbacRoute.patch(
  "/roles/:id",
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  zValidator(
    "json",
    z.object({
      name: accessIdentifierSchema,
      description: z.string().nullable().optional(),
    }),
  ),
  async (c) => {
    const id = c.req.valid("param").id;
    const db = drizzle(c.env.DB);
    const [role] = await db
      .select()
      .from(roles)
      .where(eq(roles.id, id))
      .limit(1);
    if (!role) return c.json({ error: "Role tidak ditemukan" }, 404);
    if (systemRoles.includes(role.name))
      return c.json({ error: "Role sistem tidak dapat diubah namanya" }, 403);
    const body = c.req.valid("json");
    if (systemRoles.includes(body.name))
      return c.json({ error: "Nama role sistem dicadangkan" }, 409);
    const [duplicate] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, body.name))
      .limit(1);
    if (duplicate && duplicate.id !== id)
      return c.json({ error: "Nama role sudah digunakan" }, 409);
    const [updated] = await db
      .update(roles)
      .set({ name: body.name, description: body.description ?? null })
      .where(eq(roles.id, id))
      .returning();
    await logAudit(db, {
      userId: Number(c.get("user").sub),
      action: "UPDATE",
      entity: "roles",
      entityId: id,
      payload: body,
    });
    return c.json({ data: updated });
  },
);

rbacRoute.delete(
  "/roles/:id",
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const id = c.req.valid("param").id;
    const db = drizzle(c.env.DB);
    const [role] = await db
      .select()
      .from(roles)
      .where(eq(roles.id, id))
      .limit(1);
    if (!role) return c.json({ error: "Role tidak ditemukan" }, 404);
    if (systemRoles.includes(role.name))
      return c.json({ error: "Role sistem tidak dapat dihapus" }, 403);
    const [used] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.roleId, id))
      .limit(1);
    if (used) return c.json({ error: "Role masih digunakan user" }, 409);
    // The foreign key also protects against a user being assigned concurrently.
    try {
      await db.delete(roles).where(eq(roles.id, id));
    } catch (error) {
      if (String(error).includes("FOREIGN KEY constraint failed"))
        return c.json({ error: "Role masih digunakan user" }, 409);
      throw error;
    }
    await logAudit(db, {
      userId: Number(c.get("user").sub),
      action: "DELETE",
      entity: "roles",
      entityId: id,
      payload: { name: role.name },
    });
    return c.json({ ok: true });
  },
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
      permissionIds,
    );
    if (!res) return c.json({ error: "Role not found" }, 404);
    return c.json(res);
  },
);

export default rbacRoute;
