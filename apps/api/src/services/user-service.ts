import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
import { buildPaginatedResponse } from "@bengkel/shared";
import { getPgErrorCode, type AppDb } from "../db/client";
import { logAudit } from "../lib/audit";
import { hashPassword } from "../lib/password";
import { users, roles, userBranches, userPermissions } from "../db/schema";

export async function listUsers(
  db: AppDb,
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
  db: AppDb,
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

  const passwordHash = await hashPassword(body.password);
  try {
    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          name: body.name,
          username: body.username,
          phone: body.phone ?? null,
          email: body.email?.toLowerCase() ?? null,
          passwordHash,
          roleId: body.roleId,
          isActive: body.isActive !== false,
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

      if (body.branchIds?.length) {
        await tx.insert(userBranches).values(
          body.branchIds.map((branchId) => ({
            userId: inserted.id,
            branchId,
          })),
        );
      }
      if (body.permissionIds?.length) {
        await tx.insert(userPermissions).values(
          body.permissionIds.map((permissionId) => ({
            userId: inserted.id,
            permissionId,
          })),
        );
      }
      await logAudit(tx, {
        userId: actorId,
        action: "CREATE",
        entity: "users",
        entityId: inserted.id,
        payload: {
          name: body.name,
          username: body.username,
          roleId: body.roleId,
          email: body.email ?? null,
          branchIds: body.branchIds ?? [],
          permissionIds: body.permissionIds ?? [],
        },
      });
      return inserted;
    });

    return {
      conflict: false as const,
      data: {
        ...created,
        branchIds: body.branchIds ?? [],
        directPermissionIds: body.permissionIds ?? [],
      },
    };
  } catch (error) {
    if (getPgErrorCode(error) === "23505") {
      return { conflict: true as const, data: null };
    }
    throw error;
  }
}

export async function updateUser(
  db: AppDb,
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
  const passwordHash =
    body.password !== undefined ? await hashPassword(body.password) : undefined;

  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.id, id), ne(users.username, "__system_automatic_closing__")),
      )
      .limit(1);
    if (!target) return null;

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.phone !== undefined) patch.phone = body.phone;
    if (body.email !== undefined)
      patch.email = body.email?.toLowerCase() ?? null;
    if (body.roleId !== undefined) patch.roleId = body.roleId;
    if (body.isActive !== undefined) patch.isActive = body.isActive;
    if (passwordHash !== undefined) {
      patch.passwordHash = passwordHash;
      patch.tokenVersion = sql`${users.tokenVersion} + 1`;
    }

    const updated =
      Object.keys(patch).length > 0
        ? (
            await tx
              .update(users)
              .set(patch)
              .where(
                and(
                  eq(users.id, id),
                  ne(users.username, "__system_automatic_closing__"),
                ),
              )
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
          )[0]
        : (
            await tx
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
              .limit(1)
          )[0];

    if (body.branchIds !== undefined) {
      await tx.delete(userBranches).where(eq(userBranches.userId, id));
      if (body.branchIds.length) {
        await tx
          .insert(userBranches)
          .values(body.branchIds.map((branchId) => ({ userId: id, branchId })));
      }
    }
    if (body.permissionIds !== undefined) {
      await tx.delete(userPermissions).where(eq(userPermissions.userId, id));
      if (body.permissionIds.length) {
        await tx.insert(userPermissions).values(
          body.permissionIds.map((permissionId) => ({
            userId: id,
            permissionId,
          })),
        );
      }
    }
    await logAudit(tx, {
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
    return updated ?? null;
  });
}
