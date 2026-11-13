import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import bcrypt from "bcryptjs";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { users, roles, userBranches, userPermissions } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const createUserSchema = z.object({
  name: z.string().min(1),
  username: z.string().min(3),
  phone: z.string().optional().nullable(),
  password: z.string().min(6),
  roleId: z.number().int(),
  isActive: z.boolean().optional(),
  branchIds: z.array(z.number().int()).optional(),
  permissionIds: z.array(z.number().int()).optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional().nullable(),
  password: z.string().min(6).optional(),
  roleId: z.number().int().optional(),
  isActive: z.boolean().optional(),
  branchIds: z.array(z.number().int()).optional(),
  permissionIds: z.array(z.number().int()).optional(),
});

const usersRoute = new Hono<AppEnv>();

usersRoute.use("*", authMiddleware, requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS));

usersRoute.get("/", zValidator("query", paginationQuerySchema), async (c) => {
  const { cursor, limit } = c.req.valid("query");
  const db = drizzle(c.env.DB);

  const [userRows, ubRows, upRows] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        username: users.username,
        phone: users.phone,
        roleId: users.roleId,
        roleName: roles.name,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(cursor ? lt(users.id, cursor) : undefined)
      .orderBy(desc(users.id))
      .limit(limit + 1),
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

  return c.json(buildPaginatedResponse(enriched, limit));
});

usersRoute.post("/", zValidator("json", createUserSchema), async (c) => {
  const body = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, body.username))
    .limit(1);

  if (existing) {
    return c.json({ error: "Username sudah digunakan" }, 409);
  }

  const passwordHash = bcrypt.hashSync(body.password, 10);

  const [created] = await db
    .insert(users)
    .values({
      name: body.name,
      username: body.username,
      phone: body.phone ?? null,
      passwordHash,
      roleId: body.roleId,
      isActive: body.isActive ?? true,
    })
    .returning({
      id: users.id,
      name: users.name,
      username: users.username,
      phone: users.phone,
      roleId: users.roleId,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  if (body.branchIds && body.branchIds.length > 0) {
    await db
      .insert(userBranches)
      .values(body.branchIds.map((branchId) => ({ userId: created.id, branchId })));
  }

  if (body.permissionIds && body.permissionIds.length > 0) {
    await db
      .insert(userPermissions)
      .values(
        body.permissionIds.map((permissionId) => ({
          userId: created.id,
          permissionId,
        }))
      );
  }

  return c.json(
    {
      data: {
        ...created,
        branchIds: body.branchIds ?? [],
        directPermissionIds: body.permissionIds ?? [],
      },
    },
    201
  );
});

usersRoute.patch("/:id", zValidator("json", updateUserSchema), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const body = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const updateFields: Record<string, unknown> = {};
  if (body.name !== undefined) updateFields.name = body.name;
  if (body.phone !== undefined) updateFields.phone = body.phone;
  if (body.roleId !== undefined) updateFields.roleId = body.roleId;
  if (body.isActive !== undefined) updateFields.isActive = body.isActive;
  if (body.password !== undefined) {
    updateFields.passwordHash = bcrypt.hashSync(body.password, 10);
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
            roleId: users.roleId,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(eq(users.id, id))
          .limit(1);

  if (!updated) return c.json({ error: "User not found" }, 404);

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
      await db
        .insert(userPermissions)
        .values(
          body.permissionIds.map((permissionId) => ({ userId: id, permissionId }))
        );
    }
  }

  const actor = c.get("user");
  await logAudit(db, {
    userId: Number(actor.sub),
    action: "UPDATE",
    entity: "users",
    entityId: id,
    payload: {
      name: body.name,
      phone: body.phone,
      roleId: body.roleId,
      isActive: body.isActive,
      branchIds: body.branchIds,
      permissionIds: body.permissionIds,
    },
  });

  return c.json({ data: updated });
});

export default usersRoute;
