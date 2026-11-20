import { eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { permissions, rolePermissions, roles } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listRolesWithPermissions(db: DrizzleD1Database) {
  const [roleRows, rpRows] = await Promise.all([
    db.select().from(roles),
    db.select().from(rolePermissions),
  ]);

  return roleRows
    .filter((role) => role.name !== "system-automatic-closing")
    .map((role) => ({
      ...role,
      permissionIds: rpRows
        .filter((rp) => rp.roleId === role.id)
        .map((rp) => rp.permissionId),
    }));
}

export async function listPermissions(db: DrizzleD1Database) {
  return db.select().from(permissions);
}

export async function createRole(
  db: DrizzleD1Database,
  actorId: number,
  body: { name: string; description?: string | null; permissionIds?: number[] },
) {
  const [existing] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, body.name))
    .limit(1);

  if (existing) return { conflict: true as const, data: null };

  const insertRole = db
    .insert(roles)
    .values({ name: body.name, description: body.description ?? null })
    .returning();

  const [created] = body.permissionIds?.length
    ? (
        await db.batch([
          insertRole,
          db.insert(rolePermissions).values(
            body.permissionIds.map((permissionId) => ({
              roleId: sql`(SELECT id FROM roles WHERE name = ${body.name})`,
              permissionId,
            })),
          ),
        ])
      )[0]
    : await insertRole;

  await logAudit(db, {
    userId: actorId,
    action: "CREATE",
    entity: "roles",
    entityId: created.id,
    payload: { name: body.name, permissionIds: body.permissionIds ?? [] },
  });

  return {
    conflict: false as const,
    data: { ...created, permissionIds: body.permissionIds ?? [] },
  };
}

export async function updateRolePermissions(
  db: DrizzleD1Database,
  roleId: number,
  actorId: number,
  permissionIds: number[],
) {
  const [role] = await db
    .select()
    .from(roles)
    .where(eq(roles.id, roleId))
    .limit(1);
  if (!role || role.name === "system-automatic-closing") return null;

  if (permissionIds.length > 0) {
    await db.batch([
      db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId)),
      db
        .insert(rolePermissions)
        .values(
          permissionIds.map((permissionId) => ({ roleId, permissionId })),
        ),
    ]);
  } else {
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  }

  await logAudit(db, {
    userId: actorId,
    action: "UPDATE",
    entity: "role_permissions",
    entityId: roleId,
    payload: { permissionIds },
  });

  return { ok: true, roleId, permissionIds };
}
