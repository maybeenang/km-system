import { eq } from "drizzle-orm";
import { getPgErrorCode, type AppDb } from "../db/client";
import { permissions, rolePermissions, roles } from "../db/schema";
import { PERMISSIONS } from "@bengkel/shared";
import { logAudit } from "../lib/audit";

export async function listRolesWithPermissions(db: AppDb) {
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

export async function listPermissions(db: AppDb) {
  return db.select().from(permissions);
}

export async function mutatePermission(
  db: AppDb,
  actorId: number,
  action: "create" | "update" | "delete",
  input: { id?: number; slug?: string; description?: string | null },
) {
  const existing = input.id
    ? (
        await db
          .select({
            id: permissions.id,
            slug: permissions.slug,
            description: permissions.description,
          })
          .from(permissions)
          .where(eq(permissions.id, input.id))
          .limit(1)
      )[0] ?? null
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
    const [duplicate] = await db
      .select({ id: permissions.id })
      .from(permissions)
      .where(eq(permissions.slug, slug))
      .limit(1);
    if (duplicate && duplicate.id !== existing?.id)
      return { status: "duplicate" as const };
  }
  const payload = {
    slug,
    description: input.description ?? null,
    previous: existing,
  };
  try {
    if (action === "create") {
      if (!slug) return { status: "not_found" as const };
      const created = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(permissions)
          .values({ slug, description: input.description ?? null })
          .returning({
            id: permissions.id,
            slug: permissions.slug,
            description: permissions.description,
          });
        await logAudit(tx, {
          userId: actorId,
          action: "CREATE",
          entity: "permissions",
          entityId: row.id,
          payload,
        });
        return row;
      });
      return { status: "ok" as const, data: created };
    }
    if (action === "update") {
      if (!input.id || !slug) return { status: "not_found" as const };
      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(permissions)
          .set({ slug, description: input.description ?? null })
          .where(eq(permissions.id, input.id!))
          .returning({
            id: permissions.id,
            slug: permissions.slug,
            description: permissions.description,
          });
        await logAudit(tx, {
          userId: actorId,
          action: "UPDATE",
          entity: "permissions",
          entityId: input.id!,
          payload,
        });
        return row;
      });
      return { status: "ok" as const, data: updated };
    }
    await db.transaction(async (tx) => {
      await logAudit(tx, {
        userId: actorId,
        action: "DELETE",
        entity: "permissions",
        entityId: input.id!,
        payload,
      });
      await tx.delete(permissions).where(eq(permissions.id, input.id!));
    });
    return { status: "ok" as const };
  } catch (error) {
    if (getPgErrorCode(error) === "23505") {
      return { status: "duplicate" as const };
    }
    throw error;
  }
}

export async function createRole(
  db: AppDb,
  actorId: number,
  body: { name: string; description?: string | null; permissionIds?: number[] },
) {
  const [existing] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, body.name))
    .limit(1);

  if (existing) return { conflict: true as const, data: null };

  const created = await db.transaction(async (tx) => {
    const [role] = await tx
      .insert(roles)
      .values({ name: body.name, description: body.description ?? null })
      .returning();

    if (body.permissionIds?.length) {
      await tx.insert(rolePermissions).values(
        body.permissionIds.map((permissionId) => ({
          roleId: role.id,
          permissionId,
        })),
      );
    }

    await logAudit(tx, {
      userId: actorId,
      action: "CREATE",
      entity: "roles",
      entityId: role.id,
      payload: { name: body.name, permissionIds: body.permissionIds ?? [] },
    });
    return role;
  });

  return {
    conflict: false as const,
    data: { ...created, permissionIds: body.permissionIds ?? [] },
  };
}

export async function updateRolePermissions(
  db: AppDb,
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

  await db.transaction(async (tx) => {
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    if (permissionIds.length > 0) {
      await tx
        .insert(rolePermissions)
        .values(
          permissionIds.map((permissionId) => ({ roleId, permissionId })),
        );
    }
    await logAudit(tx, {
      userId: actorId,
      action: "UPDATE",
      entity: "role_permissions",
      entityId: roleId,
      payload: { permissionIds },
    });
  });

  return { ok: true, roleId, permissionIds };
}
