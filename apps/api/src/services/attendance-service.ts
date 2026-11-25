import { and, desc, eq, inArray } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { attendances, auditLogs } from "../db/schema";

export async function getActiveAttendance(db: AppDb, userId: number) {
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
  db: AppDb,
  userId: number,
  branchIds: number[],
) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: attendances.id })
      .from(attendances)
      .where(
        and(
          eq(attendances.userId, userId),
          inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
        ),
      )
      .limit(1)
      .for("update");
    if (existing) return { conflict: true as const, data: null };

    const created = await tx
      .insert(attendances)
      .values(
        branchIds.map((branchId) => ({
          userId,
          branchId,
          status: "CHECKED_IN" as const,
        })),
      )
      .returning();

    await tx.insert(auditLogs).values({
      userId,
      action: "CHECK_IN",
      entity: "attendances",
      entityId: created[0].id,
      payload: JSON.stringify({ branchIds }),
    });

    return { conflict: false as const, data: created[0] };
  });
}

export async function togglePauseUser(db: AppDb, userId: number) {
  return db.transaction(async (tx) => {
    const [active] = await tx
      .select()
      .from(attendances)
      .where(
        and(
          eq(attendances.userId, userId),
          inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
        ),
      )
      .orderBy(desc(attendances.id))
      .limit(1)
      .for("update");
    if (!active) return null;

    const nextStatus = active.status === "CHECKED_IN" ? "PAUSED" : "CHECKED_IN";
    const [updated] = await tx
      .update(attendances)
      .set({ status: nextStatus })
      .where(
        and(
          eq(attendances.userId, userId),
          inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
        ),
      )
      .returning();

    await tx.insert(auditLogs).values({
      userId,
      action: nextStatus === "PAUSED" ? "PAUSE" : "RESUME",
      entity: "attendances",
      entityId: updated.id,
    });

    return updated;
  });
}

export async function checkOutUser(db: AppDb, userId: number) {
  return db.transaction(async (tx) => {
    const [active] = await tx
      .select()
      .from(attendances)
      .where(
        and(
          eq(attendances.userId, userId),
          inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
        ),
      )
      .orderBy(desc(attendances.id))
      .limit(1)
      .for("update");
    if (!active) return null;

    const [updated] = await tx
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

    await tx.insert(auditLogs).values({
      userId,
      action: "CHECK_OUT",
      entity: "attendances",
      entityId: updated.id,
    });

    return updated;
  });
}
