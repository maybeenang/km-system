import { and, desc, eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { attendances } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function getActiveAttendance(
  db: DrizzleD1Database,
  userId: number,
) {
  const [active] = await db
    .select()
    .from(attendances)
    .where(
      and(
        eq(attendances.userId, userId),
        inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
      ),
    )
    .orderBy(desc(attendances.id))
    .limit(1);

  return active ?? null;
}

export async function checkInUser(
  db: DrizzleD1Database,
  userId: number,
  branchIds: number[],
) {
  const existing = await getActiveAttendance(db, userId);
  if (existing) return { conflict: true as const, data: null };

  const created = await db
    .insert(attendances)
    .values(
      branchIds.map((branchId) => ({
        userId,
        branchId,
        status: "CHECKED_IN" as const,
      })),
    )
    .returning();

  await logAudit(db, {
    userId,
    action: "CHECK_IN",
    entity: "attendances",
    entityId: created[0].id,
    payload: { branchIds },
  });

  return { conflict: false as const, data: created[0] };
}

export async function togglePauseUser(db: DrizzleD1Database, userId: number) {
  const active = await getActiveAttendance(db, userId);
  if (!active) return null;

  const nextStatus = active.status === "CHECKED_IN" ? "PAUSED" : "CHECKED_IN";
  const [updated] = await db
    .update(attendances)
    .set({ status: nextStatus })
    .where(
      and(
        eq(attendances.userId, userId),
        inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
      ),
    )
    .returning();

  await logAudit(db, {
    userId,
    action: nextStatus === "PAUSED" ? "PAUSE" : "RESUME",
    entity: "attendances",
    entityId: updated.id,
  });

  return updated;
}

export async function checkOutUser(db: DrizzleD1Database, userId: number) {
  const active = await getActiveAttendance(db, userId);
  if (!active) return null;

  const [updated] = await db
    .update(attendances)
    .set({
      status: "CHECKED_OUT",
      checkedOutAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(attendances.userId, userId),
        inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
      ),
    )
    .returning();

  await logAudit(db, {
    userId,
    action: "CHECK_OUT",
    entity: "attendances",
    entityId: updated.id,
  });

  return updated;
}
