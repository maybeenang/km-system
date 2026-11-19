import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import bcrypt from "bcryptjs";
import { buildPaginatedResponse } from "@bengkel/shared";
import { users, roles, userBranches, userPermissions } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listUsers(
  db: DrizzleD1Database,
  params: { cursor?: number; limit: number },
) {
  const [userRows, ubRows, upRows] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        username: users.username,
        phone: users.phone,
        email: users.email,
        roleId: users.roleId,
        roleName: roles.name,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(
        and(
          ne(users.username, "__system_automatic_closing__"),
          params.cursor ? lt(users.id, params.cursor) : undefined,
        ),
      )
      .orderBy(desc(users.id))
      .limit(params.limit + 1),
    db.select().from(userBranches),
    db.select().from(userPermissions),
  ]);

  const enriched = userRows.map((u) => ({
    ...u,
    branchIds: ubRows.filter((b) => b.userId === u.id).map((b) => b.branchId),
    directPermissionIds: upRows
      .filter((p) => p.userId === u.id)
      .map((p) => p.permissionId),
  }));

  return buildPaginatedResponse(enriched, params.limit);
}

export async function createUser(
  db: DrizzleD1Database,
  actorId: number,
  body: {
    name: string;
    username: string;
    phone?: string | null;
    email?: string | null;
    password: string;
    roleId: number;
    isActive?: boolean;
    branchIds?: number[];
    permissionIds?: number[];
  },
) {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, body.username))
    .limit(1);

  if (existing) return { conflict: true as const, data: null };

  const passwordHash = bcrypt.hashSync(body.password, 10);

  const [created] = await db
    .insert(users)
    .values({
      name: body.name,
      username: body.username,
      phone: body.phone ?? null,
      email: body.email?.toLowerCase() ?? null,
      passwordHash,
      roleId: body.roleId,
      isActive: body.isActive ?? true,
    })
    .returning({
      id: users.id,
      name: users.name,
      username: users.username,
      phone: users.phone,
      email: users.email,
      roleId: users.roleId,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  if (body.branchIds && body.branchIds.length > 0) {
    await db
      .insert(userBranches)
      .values(
        body.branchIds.map((branchId) => ({ userId: created.id, branchId })),
      );
  }

  if (body.permissionIds && body.permissionIds.length > 0) {
    await db.insert(userPermissions).values(
      body.permissionIds.map((permissionId) => ({
        userId: created.id,
        permissionId,
      })),
    );
  }

  await logAudit(db, {
    userId: actorId,
    action: "CREATE",
    entity: "users",
    entityId: created.id,
    payload: {
      name: body.name,
      username: body.username,
      roleId: body.roleId,
      email: body.email ?? null,
      branchIds: body.branchIds ?? [],
      permissionIds: body.permissionIds ?? [],
    },
  });

  return {
    conflict: false as const,
    data: {
      ...created,
      branchIds: body.branchIds ?? [],
      directPermissionIds: body.permissionIds ?? [],
    },
  };
}

export async function updateUser(
  db: DrizzleD1Database,
  id: number,
  actorId: number,
  body: {
    name?: string;
    phone?: string | null;
    email?: string | null;
    password?: string;
    roleId?: number;
    isActive?: boolean;
    branchIds?: number[];
    permissionIds?: number[];
  },
) {
  const [target] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!target || target.username === "__system_automatic_closing__")
    return null;
  const updateFields: Record<string, unknown> = {};
  if (body.name !== undefined) updateFields.name = body.name;
  if (body.phone !== undefined) updateFields.phone = body.phone;
  if (body.email !== undefined)
    updateFields.email = body.email?.toLowerCase() ?? null;
  if (body.roleId !== undefined) updateFields.roleId = body.roleId;
  if (body.isActive !== undefined) updateFields.isActive = body.isActive;
  if (body.password !== undefined) {
    updateFields.passwordHash = bcrypt.hashSync(body.password, 10);
    updateFields.tokenVersion = sql`${users.tokenVersion} + 1`;
  }

  const [updated] =
    Object.keys(updateFields).length > 0
      ? await db
          .update(users)
          .set(updateFields)
          .where(eq(users.id, id))
          .returning({
            id: users.id,
            name: users.name,
            username: users.username,
            phone: users.phone,
            email: users.email,
            roleId: users.roleId,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
      : await db
          .select({
            id: users.id,
            name: users.name,
            username: users.username,
            phone: users.phone,
            email: users.email,
            roleId: users.roleId,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(eq(users.id, id))
          .limit(1);

  if (!updated) return null;

  if (body.branchIds !== undefined) {
    await db.delete(userBranches).where(eq(userBranches.userId, id));
    if (body.branchIds.length > 0) {
      await db
        .insert(userBranches)
        .values(body.branchIds.map((branchId) => ({ userId: id, branchId })));
    }
  }

  if (body.permissionIds !== undefined) {
    await db.delete(userPermissions).where(eq(userPermissions.userId, id));
    if (body.permissionIds.length > 0) {
      await db.insert(userPermissions).values(
        body.permissionIds.map((permissionId) => ({
          userId: id,
          permissionId,
        })),
      );
    }
  }

  await logAudit(db, {
    userId: actorId,
    action: "UPDATE",
    entity: "users",
    entityId: id,
    payload: {
      name: body.name,
      phone: body.phone,
      email: body.email,
      roleId: body.roleId,
      isActive: body.isActive,
      branchIds: body.branchIds,
      permissionIds: body.permissionIds,
    },
  });

  return updated;
}
