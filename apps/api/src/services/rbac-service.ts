import { eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { permissions, rolePermissions, roles } from "../db/schema";
import { PERMISSIONS } from "@bengkel/shared";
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

export async function mutatePermission(
  db: D1Database,
  actorId: number,
  action: "create" | "update" | "delete",
  input: { id?: number; slug?: string; description?: string | null },
) {
  const existing = input.id
    ? await db
        .prepare("SELECT id, slug, description FROM permissions WHERE id = ?")
        .bind(input.id)
        .first<{ id: number; slug: string; description: string | null }>()
    : null;
  if (action !== "create" && !existing) return { status: "not_found" as const };
  const system =
    existing &&
    Object.values(PERMISSIONS).some((slug) => slug === existing.slug);
  if (
    system &&
    (action === "delete" || (input.slug && input.slug !== existing.slug))
  )
    return { status: "protected" as const };
  const slug = input.slug ?? existing?.slug;
  if (action !== "delete" && slug) {
    const duplicate = await db
      .prepare("SELECT id FROM permissions WHERE slug = ?")
      .bind(slug)
      .first<{ id: number }>();
    if (duplicate && duplicate.id !== existing?.id)
      return { status: "duplicate" as const };
  }
  const data = JSON.stringify({
    slug,
    description: input.description ?? null,
    previous: existing,
  });
  const audit = db.prepare(
    "INSERT INTO audit_logs (user_id, action, entity, entity_id, payload) VALUES (?, ?, 'permissions', ?, ?)",
  );
  try {
    if (action === "create") {
      const [created] = await db.batch<{
        id: number;
        slug: string;
        description: string | null;
      }>([
        db
          .prepare(
            "INSERT INTO permissions (slug, description) VALUES (?, ?) RETURNING id, slug, description",
          )
          .bind(slug, input.description ?? null),
        db
          .prepare(
            "INSERT INTO audit_logs (user_id, action, entity, entity_id, payload) SELECT ?, 'CREATE', 'permissions', id, ? FROM permissions WHERE slug = ?",
          )
          .bind(actorId, data, slug),
      ]);
      return { status: "ok" as const, data: created.results[0] };
    }
    if (action === "update") {
      const [updated] = await db.batch<{
        id: number;
        slug: string;
        description: string | null;
      }>([
        db
          .prepare(
            "UPDATE permissions SET slug = ?, description = ? WHERE id = ? RETURNING id, slug, description",
          )
          .bind(slug, input.description ?? null, input.id),
        audit.bind(actorId, "UPDATE", input.id, data),
      ]);
      return { status: "ok" as const, data: updated.results[0] };
    }
    await db.batch([
      audit.bind(actorId, "DELETE", input.id, data),
      db.prepare("DELETE FROM permissions WHERE id = ?").bind(input.id),
    ]);
    return { status: "ok" as const };
  } catch (error) {
    if (String(error).includes("UNIQUE constraint failed: permissions.slug"))
      return { status: "duplicate" as const };
    throw error;
  }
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
