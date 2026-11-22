import { and, eq, inArray, isNull, or } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { settingKeys, settingValues } from "../db/schema";
import { logAudit } from "../lib/audit";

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

export async function listSettings(
  db: DrizzleD1Database,
  params: { branchId: number | null; group?: string; keysList: string[] | null }
) {
  const keyConditions = [];
  if (params.group) keyConditions.push(eq(settingKeys.group, params.group));
  if (params.keysList && params.keysList.length > 0) {
    keyConditions.push(inArray(settingKeys.key, params.keysList));
  }

  const keyRows = await db
    .select()
    .from(settingKeys)
    .where(keyConditions.length > 0 ? and(...keyConditions) : undefined);

  if (keyRows.length === 0) return [];

  const keyIds = keyRows.map((k) => k.id);
  const valRows = await db
    .select()
    .from(settingValues)
    .where(
      and(
        inArray(settingValues.settingKeyId, keyIds),
        params.branchId !== null && !Number.isNaN(params.branchId)
          ? or(
              isNull(settingValues.branchId),
              eq(settingValues.branchId, params.branchId)
            )
          : isNull(settingValues.branchId)
      )
    );

  return keyRows.map((k) => {
    const branchVal =
      params.branchId !== null && !Number.isNaN(params.branchId)
        ? valRows.find(
            (v) => v.settingKeyId === k.id && v.branchId === params.branchId
          )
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
}

export async function getSettingByKey(
  db: DrizzleD1Database,
  key: string,
  branchId: number | null
) {
  const [keyRow] = await db
    .select()
    .from(settingKeys)
    .where(eq(settingKeys.key, key))
    .limit(1);

  if (!keyRow) return null;

  const valRows = await db
    .select()
    .from(settingValues)
    .where(
      and(
        eq(settingValues.settingKeyId, keyRow.id),
        branchId !== null && !Number.isNaN(branchId)
          ? or(
              isNull(settingValues.branchId),
              eq(settingValues.branchId, branchId)
            )
          : isNull(settingValues.branchId)
      )
    );

  const branchVal =
    branchId !== null && !Number.isNaN(branchId)
      ? valRows.find((v) => v.branchId === branchId)
      : undefined;
  const globalVal = valRows.find((v) => v.branchId === null);
  const rawValue =
    branchVal?.value ?? globalVal?.value ?? keyRow.defaultValue ?? null;

  return {
    key: keyRow.key,
    label: keyRow.label,
    type: keyRow.type,
    group: keyRow.group,
    value: parseSettingValue(rawValue, keyRow.type),
    rawValue,
    isBranchOverride: Boolean(branchVal),
    isSystem: keyRow.isSystem,
    isLocked: keyRow.isLocked,
  };
}

export async function deleteSettingKey(
  db: DrizzleD1Database,
  actorId: number,
  key: string
) {
  const [keyRow] = await db
    .select()
    .from(settingKeys)
    .where(eq(settingKeys.key, key))
    .limit(1);

  if (!keyRow) return { status: "not_found" as const };
  // System keys are referenced by business logic (e.g. base_price) and
  // locked keys are protected from CMS edits — never allow deleting them.
  if (keyRow.isSystem || keyRow.isLocked) return { status: "forbidden" as const };

  await db.delete(settingValues).where(eq(settingValues.settingKeyId, keyRow.id));
  await db.delete(settingKeys).where(eq(settingKeys.id, keyRow.id));

  await logAudit(db, {
    userId: actorId,
    action: "DELETE",
    entity: "setting_keys",
    entityId: keyRow.id,
    payload: { key: keyRow.key },
  });

  return { status: "deleted" as const };
}

export async function listSettingOverrides(
  db: DrizzleD1Database,
  keysList: string[] | null,
  branchId: number,
) {
  const rows = await db
    .select({
      key: settingKeys.key,
      branchId: settingValues.branchId,
      value: settingValues.value,
      updatedAt: settingValues.updatedAt,
    })
    .from(settingValues)
    .innerJoin(settingKeys, eq(settingValues.settingKeyId, settingKeys.id))
    .where(eq(settingValues.branchId, branchId));

  return rows.filter(
    (r) =>
      r.branchId !== null && (!keysList || keysList.includes(r.key))
  );
}

export async function deleteSettingValue(
  db: DrizzleD1Database,
  actorId: number,
  params: { key: string; branchId: number }
) {
  const [keyRow] = await db
    .select()
    .from(settingKeys)
    .where(eq(settingKeys.key, params.key))
    .limit(1);

  if (!keyRow) return { status: "not_found" as const };
  if (keyRow.isLocked) return { status: "locked" as const };

  const [existing] = await db
    .select()
    .from(settingValues)
    .where(
      and(
        eq(settingValues.settingKeyId, keyRow.id),
        eq(settingValues.branchId, params.branchId)
      )
    )
    .limit(1);

  if (!existing) return { status: "not_found" as const };

  await db.delete(settingValues).where(eq(settingValues.id, existing.id));

  await logAudit(db, {
    userId: actorId,
    action: "DELETE",
    entity: "setting_values",
    entityId: existing.id,
    payload: params,
  });

  return { status: "deleted" as const };
}

export async function createSettingKey(
  db: DrizzleD1Database,
  actorId: number,
  body: {
    key: string;
    label: string;
    type: "boolean" | "string" | "number" | "json";
    group: string;
    defaultValue?: string | null;
    description?: string | null;
  }
) {
  const [existing] = await db
    .select({ id: settingKeys.id })
    .from(settingKeys)
    .where(eq(settingKeys.key, body.key))
    .limit(1);

  if (existing) return { conflict: true as const, data: null };

  const [created] = await db.insert(settingKeys).values(body).returning();
  await logAudit(db, {
    userId: actorId,
    action: "CREATE",
    entity: "setting_keys",
    entityId: created.id,
    payload: body,
  });

  return { conflict: false as const, data: created };
}

export async function getBasePrice(
  db: DrizzleD1Database,
  branchId: number | null
): Promise<number> {
  const setting = await getSettingByKey(db, "base_price", branchId);
  const value = Number(setting?.value);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export async function upsertSettingValue(
  db: DrizzleD1Database,
  actorId: number,
  params: { key: string; branchId: number | null; value: string }
) {
  const [keyRow] = await db
    .select()
    .from(settingKeys)
    .where(eq(settingKeys.key, params.key))
    .limit(1);

  if (!keyRow) return { status: "not_found" as const };
  if (keyRow.isLocked) return { status: "locked" as const };

  const [existing] = await db
    .select()
    .from(settingValues)
    .where(
      and(
        eq(settingValues.settingKeyId, keyRow.id),
        params.branchId !== null
          ? eq(settingValues.branchId, params.branchId)
          : isNull(settingValues.branchId)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(settingValues)
      .set({
        value: params.value,
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(settingValues.id, existing.id))
      .returning();

    await logAudit(db, {
      userId: actorId,
      action: "UPDATE",
      entity: "setting_values",
      entityId: updated.id,
      payload: params,
    });
    return { status: "updated" as const, data: updated };
  }

  const [created] = await db
    .insert(settingValues)
    .values({
      settingKeyId: keyRow.id,
      branchId: params.branchId,
      value: params.value,
      updatedBy: actorId,
    })
    .returning();

  await logAudit(db, {
    userId: actorId,
    action: "CREATE",
    entity: "setting_values",
    entityId: created.id,
    payload: params,
  });
  return { status: "created" as const, data: created };
}
