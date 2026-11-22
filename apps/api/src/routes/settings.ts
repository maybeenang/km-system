import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { requireBranchQuery } from "../middlewares/branch-query";
import {
  createSettingKey,
  deleteSettingKey,
  deleteSettingValue,
  getSettingByKey,
  listSettingOverrides,
  listSettings,
  upsertSettingValue,
} from "../services/settings-service";
import type { AppEnv } from "../types/env";

const createKeySchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["boolean", "string", "number", "json"]).default("string"),
  group: z.string().min(1).default("general"),
  defaultValue: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
});

const upsertValueSchema = z.object({
  key: z.string().min(1),
  branchId: z.number().int().positive().nullable().optional(),
  value: z.string(),
});

const settingsRoute = new Hono<AppEnv>();

function canAccessBranch(user: AppEnv["Variables"]["user"], branchId: number) {
  return user.roleName === "super-admin" || user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) || user.branchIds.includes(branchId);
}
function parseBranch(raw: string | undefined) {
  if (raw === undefined) return null;
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) return undefined;
  return Number(raw);
}

settingsRoute.use("*", authMiddleware);

settingsRoute.get("/", requireBranchQuery, async (c) => {
  const branchIdParam = c.req.query("branchId");
  const branchId = parseBranch(branchIdParam);
  if (branchId === undefined) return c.json({ error: "Cabang tidak valid" }, 400);
  if (branchId !== null && !canAccessBranch(c.get("user"), branchId)) return c.json({ error: "Cabang di luar akses Anda" }, 403);
  const group = c.req.query("group")?.trim();
  const keysParam = c.req.query("keys")?.trim();
  const keysList = keysParam
    ? keysParam.split(",").map((k) => k.trim()).filter(Boolean)
    : null;

  const db = drizzle(c.env.DB);
  return c.json({ data: await listSettings(db, { branchId, group, keysList }) });
});

settingsRoute.get("/overrides", requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS), requireBranchQuery, async (c) => {
  const keysParam = c.req.query("keys")?.trim();
  const keysList = keysParam
    ? keysParam.split(",").map((k) => k.trim()).filter(Boolean)
    : null;

  const db = drizzle(c.env.DB);
  const rows = await listSettingOverrides(db, keysList, Number(c.req.query("branchId")));
  return c.json({ data: rows });
});

settingsRoute.get("/:key", requireBranchQuery, async (c) => {
  const key = c.req.param("key");
  const branchIdParam = c.req.query("branchId");
  const branchId = parseBranch(branchIdParam);
  if (branchId === undefined) return c.json({ error: "Cabang tidak valid" }, 400);
  if (branchId !== null && !canAccessBranch(c.get("user"), branchId)) return c.json({ error: "Cabang di luar akses Anda" }, 403);

  const db = drizzle(c.env.DB);
  const data = await getSettingByKey(db, key, branchId);
  if (!data) return c.json({ error: "Setting key not found" }, 404);
  return c.json({ data });
});

settingsRoute.post(
  "/keys",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", createKeySchema),
  async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await createSettingKey(db, Number(actor.sub), body);
    if (res.conflict) return c.json({ error: "Setting key already exists" }, 409);
    return c.json({ data: res.data }, 201);
  }
);

settingsRoute.put(
  "/values",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", upsertValueSchema),
  async (c) => {
    const { key, branchId = null, value } = c.req.valid("json");
    const user = c.get("user");
    if (branchId !== null && !canAccessBranch(user, branchId)) return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const db = drizzle(c.env.DB);

    const res = await upsertSettingValue(db, Number(user.sub), {
      key,
      branchId,
      value,
    });
    if (res.status === "not_found") {
      return c.json({ error: "Setting key not found" }, 404);
    }
    if (res.status === "locked") {
      return c.json({ error: "Setting key ini dikunci oleh sistem" }, 403);
    }
    return c.json({ data: res.data }, res.status === "created" ? 201 : 200);
  }
);

settingsRoute.delete(
  "/keys/:key",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const key = c.req.param("key");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await deleteSettingKey(db, Number(user.sub), key);
    if (res.status === "not_found") {
      return c.json({ error: "Setting key not found" }, 404);
    }
    if (res.status === "forbidden") {
      return c.json(
        { error: "Setting key sistem/terkunci tidak dapat dihapus" },
        403,
      );
    }
    return c.json({ data: { key } }, 200);
  }
);

settingsRoute.delete(
  "/values/:key/:branchId",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const key = c.req.param("key");
    const branchId = Number(c.req.param("branchId"));
    if (!Number.isInteger(branchId) || branchId <= 0) {
      return c.json({ error: "Invalid branch ID" }, 400);
    }
    const user = c.get("user");
    if (!canAccessBranch(user, branchId)) return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const db = drizzle(c.env.DB);

    const res = await deleteSettingValue(db, Number(user.sub), {
      key,
      branchId,
    });
    if (res.status === "not_found") {
      return c.json({ error: "Setting value not found" }, 404);
    }
    if (res.status === "locked") {
      return c.json({ error: "Setting key ini dikunci oleh sistem" }, 403);
    }
    return c.json({ data: { key, branchId } }, 200);
  }
);

export default settingsRoute;
