import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS } from "@bengkel/shared";
import { settingKeys, settingValues } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

function parseSettingValue(
  raw: string | null | undefined,
  type: "boolean" | "string" | "number" | "json"
): unknown {
  if (raw === null || raw === undefined) return null;
  if (type === "boolean") return raw === "true" || raw === "1";
  if (type === "number") {
    const n = Number(raw);
    return Number.isNaN(n) ? null : n;
  }
  if (type === "json") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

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

settingsRoute.use("*", authMiddleware);

settingsRoute.get("/", async (c) => {
  const branchIdParam = c.req.query("branchId");
  const branchId = branchIdParam ? Number(branchIdParam) : null;
  const group = c.req.query("group")?.trim();
  const keysParam = c.req.query("keys")?.trim();
  const keysList = keysParam
    ? keysParam.split(",").map((k) => k.trim()).filter(Boolean)
    : null;

  const db = drizzle(c.env.DB);

  const keyConditions = [];
  if (group) keyConditions.push(eq(settingKeys.group, group));
  if (keysList && keysList.length > 0) {
    keyConditions.push(inArray(settingKeys.key, keysList));
  }

  const keyRows = await db
    .select()
    .from(settingKeys)
    .where(keyConditions.length > 0 ? and(...keyConditions) : undefined);

  if (keyRows.length === 0) {
    return c.json({ data: [] });
  }

  const keyIds = keyRows.map((k) => k.id);
  const valRows = await db
    .select()
    .from(settingValues)
    .where(
      and(
        inArray(settingValues.settingKeyId, keyIds),
        branchId !== null && !Number.isNaN(branchId)
          ? or(isNull(settingValues.branchId), eq(settingValues.branchId, branchId))
          : isNull(settingValues.branchId)
      )
    );

  const data = keyRows.map((k) => {
    const branchVal =
      branchId !== null && !Number.isNaN(branchId)
        ? valRows.find((v) => v.settingKeyId === k.id && v.branchId === branchId)
        : undefined;
    const globalVal = valRows.find(
      (v) => v.settingKeyId === k.id && v.branchId === null
    );
    const rawValue = branchVal?.value ?? globalVal?.value ?? k.defaultValue ?? null;

    return {
      key: k.key,
      label: k.label,
      type: k.type,
      group: k.group,
      value: parseSettingValue(rawValue, k.type),
      rawValue,
      isBranchOverride: Boolean(branchVal),
      isSystem: k.isSystem,
      isLocked: k.isLocked,
    };
  });

  return c.json({ data });
});

settingsRoute.get("/:key", async (c) => {
  const key = c.req.param("key");
  const branchIdParam = c.req.query("branchId");
  const branchId = branchIdParam ? Number(branchIdParam) : null;

  const db = drizzle(c.env.DB);
  const [keyRow] = await db
    .select()
    .from(settingKeys)
    .where(eq(settingKeys.key, key))
    .limit(1);

  if (!keyRow) return c.json({ error: "Setting key not found" }, 404);

  const valRows = await db
    .select()
    .from(settingValues)
    .where(
      and(
        eq(settingValues.settingKeyId, keyRow.id),
        branchId !== null && !Number.isNaN(branchId)
          ? or(isNull(settingValues.branchId), eq(settingValues.branchId, branchId))
          : isNull(settingValues.branchId)
      )
    );

  const branchVal =
    branchId !== null && !Number.isNaN(branchId)
      ? valRows.find((v) => v.branchId === branchId)
      : undefined;
  const globalVal = valRows.find((v) => v.branchId === null);
  const rawValue = branchVal?.value ?? globalVal?.value ?? keyRow.defaultValue ?? null;

  return c.json({
    data: {
      key: keyRow.key,
      label: keyRow.label,
      type: keyRow.type,
      group: keyRow.group,
      value: parseSettingValue(rawValue, keyRow.type),
      rawValue,
      isBranchOverride: Boolean(branchVal),
      isSystem: keyRow.isSystem,
      isLocked: keyRow.isLocked,
    },
  });
});

settingsRoute.post(
  "/keys",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", createKeySchema),
  async (c) => {
    const body = c.req.valid("json");
    const db = drizzle(c.env.DB);

    const [existing] = await db
      .select({ id: settingKeys.id })
      .from(settingKeys)
      .where(eq(settingKeys.key, body.key))
      .limit(1);

    if (existing) {
      return c.json({ error: "Setting key already exists" }, 409);
    }

    const actor = c.get("user");
    const [created] = await db.insert(settingKeys).values(body).returning();
    await logAudit(db, {
      userId: Number(actor.sub),
      action: "CREATE",
      entity: "setting_keys",
      entityId: created.id,
      payload: body,
    });
    return c.json({ data: created }, 201);
  }
);

settingsRoute.put(
  "/values",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("json", upsertValueSchema),
  async (c) => {
    const { key, branchId = null, value } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const [keyRow] = await db
      .select()
      .from(settingKeys)
      .where(eq(settingKeys.key, key))
      .limit(1);

    if (!keyRow) return c.json({ error: "Setting key not found" }, 404);
    if (keyRow.isLocked) {
      return c.json({ error: "Setting key ini dikunci oleh sistem" }, 403);
    }

    const [existing] = await db
      .select()
      .from(settingValues)
      .where(
        and(
          eq(settingValues.settingKeyId, keyRow.id),
          branchId !== null
            ? eq(settingValues.branchId, branchId)
            : isNull(settingValues.branchId)
        )
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(settingValues)
        .set({
          value,
          updatedBy: Number(user.sub),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(settingValues.id, existing.id))
        .returning();
      await logAudit(db, {
        userId: Number(user.sub),
        action: "UPDATE",
        entity: "setting_values",
        entityId: updated.id,
        payload: { key, branchId, value },
      });
      return c.json({ data: updated });
    }

    const [created] = await db
      .insert(settingValues)
      .values({
        settingKeyId: keyRow.id,
        branchId,
        value,
        updatedBy: Number(user.sub),
      })
      .returning();

    await logAudit(db, {
      userId: Number(user.sub),
      action: "CREATE",
      entity: "setting_values",
      entityId: created.id,
      payload: { key, branchId, value },
    });

    return c.json({ data: created }, 201);
  }
);

export default settingsRoute;
