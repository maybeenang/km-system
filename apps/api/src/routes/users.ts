import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { createUser, listUsers, updateUser } from "../services/user-service";
import type { AppEnv } from "../types/env";

const idList = z
  .array(z.number().int().positive())
  .refine((ids) => new Set(ids).size === ids.length, "ID tidak boleh berulang");

const createUserSchema = z.object({
  name: z.string().min(1),
  username: z.string().min(3),
  phone: z.string().optional().nullable(),
  email: z.string().trim().email().max(254).optional().nullable(),
  password: z.string().min(6),
  roleId: z.number().int(),
  isActive: z.boolean().optional(),
  branchIds: idList.optional(),
  permissionIds: idList.optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().trim().email().max(254).optional().nullable(),
  password: z.string().min(6).optional(),
  roleId: z.number().int().optional(),
  isActive: z.boolean().optional(),
  branchIds: idList.optional(),
  permissionIds: idList.optional(),
});

const usersRoute = new Hono<AppEnv>();

usersRoute.use(
  "*",
  authMiddleware,
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
);

usersRoute.get("/", zValidator("query", paginationQuerySchema), async (c) => {
  const query = c.req.valid("query");
  const db = drizzle(c.env.DB);
  return c.json(await listUsers(db, query));
});

usersRoute.post("/", zValidator("json", createUserSchema), async (c) => {
  const body = c.req.valid("json");
  const actor = c.get("user");
  const res = await createUser(c.env.DB, Number(actor.sub), body);
  if (res.conflict) return c.json({ error: "Username sudah digunakan" }, 409);
  return c.json({ data: res.data }, 201);
});

usersRoute.patch("/:id", zValidator("json", updateUserSchema), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const body = c.req.valid("json");
  const actor = c.get("user");
  const updated = await updateUser(c.env.DB, id, Number(actor.sub), body);
  if (!updated) return c.json({ error: "User not found" }, 404);
  return c.json({ data: updated });
});

export default usersRoute;
