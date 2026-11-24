import { and, desc, eq, lt, ne } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { hashPassword } from "../lib/password";
import { users, roles, userBranches, userPermissions } from "../db/schema";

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
  rawDb: D1Database,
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
  const existing = await rawDb
    .prepare("SELECT id FROM users WHERE username = ?")
    .bind(body.username)
    .first();
  if (existing) return { conflict: true as const, data: null };
  const statements = [
    rawDb
      .prepare(
        `INSERT INTO users (name, username, phone, email, password_hash, role_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING id, name, username, phone, email, role_id AS roleId, is_active AS isActive, created_at AS createdAt`,
      )
      .bind(
        body.name,
        body.username,
        body.phone ?? null,
        body.email?.toLowerCase() ?? null,
        await hashPassword(body.password),
        body.roleId,
        body.isActive === false ? 0 : 1,
      ),
  ];
  if (body.branchIds?.length)
    statements.push(
      rawDb
        .prepare(
          "INSERT INTO user_branches (user_id, branch_id) SELECT (SELECT id FROM users WHERE username = ?), value FROM json_each(?)",
        )
        .bind(body.username, JSON.stringify(body.branchIds)),
    );
  if (body.permissionIds?.length)
    statements.push(
      rawDb
        .prepare(
          "INSERT INTO user_permissions (user_id, permission_id) SELECT (SELECT id FROM users WHERE username = ?), value FROM json_each(?)",
        )
        .bind(body.username, JSON.stringify(body.permissionIds)),
    );
  statements.push(
    rawDb
      .prepare(
        "INSERT INTO audit_logs (user_id, action, entity, entity_id, payload) SELECT ?, 'CREATE', 'users', id, ? FROM users WHERE username = ?",
      )
      .bind(
        actorId,
        JSON.stringify({
          name: body.name,
          username: body.username,
          roleId: body.roleId,
          email: body.email ?? null,
          branchIds: body.branchIds ?? [],
          permissionIds: body.permissionIds ?? [],
        }),
        body.username,
      ),
  );
  const [result] = await rawDb.batch<{
    id: number;
    name: string;
    username: string;
    phone: string | null;
    email: string | null;
    roleId: number;
    isActive: number;
    createdAt: string;
  }>(statements);
  const created = result.results[0];
  return {
    conflict: false as const,
    data: {
      ...created,
      isActive: Boolean(created.isActive),
      branchIds: body.branchIds ?? [],
      directPermissionIds: body.permissionIds ?? [],
    },
  };
}

export async function updateUser(
  rawDb: D1Database,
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
  const target = await rawDb
    .prepare(
      "SELECT id FROM users WHERE id = ? AND username != '__system_automatic_closing__'",
    )
    .bind(id)
    .first();
  if (!target) return null;

  const assignments = ["id = id"];
  const values: (string | number | null)[] = [];
  const add = (column: string, value: string | number | null) => {
    assignments.push(`${column} = ?`);
    values.push(value);
  };
  if (body.name !== undefined) add("name", body.name);
  if (body.phone !== undefined) add("phone", body.phone);
  if (body.email !== undefined) add("email", body.email?.toLowerCase() ?? null);
  if (body.roleId !== undefined) add("role_id", body.roleId);
  if (body.isActive !== undefined) add("is_active", body.isActive ? 1 : 0);
  if (body.password !== undefined) {
    add("password_hash", await hashPassword(body.password));
    assignments.push("token_version = token_version + 1");
  }

  const statements = [
    rawDb
      .prepare(
        `UPDATE users SET ${assignments.join(", ")} WHERE id = ? AND username != '__system_automatic_closing__'
     RETURNING id, name, username, phone, email, role_id AS roleId, is_active AS isActive, created_at AS createdAt`,
      )
      .bind(...values, id),
  ];
  if (body.branchIds !== undefined) {
    statements.push(
      rawDb.prepare("DELETE FROM user_branches WHERE user_id = ?").bind(id),
    );
    if (body.branchIds.length)
      statements.push(
        rawDb
          .prepare(
            "INSERT INTO user_branches (user_id, branch_id) SELECT ?, value FROM json_each(?)",
          )
          .bind(id, JSON.stringify(body.branchIds)),
      );
  }
  if (body.permissionIds !== undefined) {
    statements.push(
      rawDb.prepare("DELETE FROM user_permissions WHERE user_id = ?").bind(id),
    );
    if (body.permissionIds.length)
      statements.push(
        rawDb
          .prepare(
            "INSERT INTO user_permissions (user_id, permission_id) SELECT ?, value FROM json_each(?)",
          )
          .bind(id, JSON.stringify(body.permissionIds)),
      );
  }
  statements.push(
    rawDb
      .prepare(
        "INSERT INTO audit_logs (user_id, action, entity, entity_id, payload) VALUES (?, 'UPDATE', 'users', ?, ?)",
      )
      .bind(
        actorId,
        id,
        JSON.stringify({
          name: body.name,
          phone: body.phone,
          email: body.email,
          roleId: body.roleId,
          isActive: body.isActive,
          branchIds: body.branchIds,
          permissionIds: body.permissionIds,
        }),
      ),
  );
  const [result] = await rawDb.batch<{
    id: number;
    name: string;
    username: string;
    phone: string | null;
    email: string | null;
    roleId: number;
    isActive: number;
    createdAt: string;
  }>(statements);
  const updated = result.results[0];
  return updated ? { ...updated, isActive: Boolean(updated.isActive) } : null;
}
