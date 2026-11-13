import { and, desc, eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { attendances, locationLogs, users } from "../db/schema";

export async function recordLocation(
  db: DrizzleD1Database,
  userId: number,
  lat: string,
  lng: string
) {
  const [active] = await db
    .select({ id: attendances.id, status: attendances.status })
    .from(attendances)
    .where(
      and(eq(attendances.userId, userId), eq(attendances.status, "CHECKED_IN"))
    )
    .orderBy(desc(attendances.id))
    .limit(1);

  if (!active) return null;

  const [created] = await db
    .insert(locationLogs)
    .values({ userId, attendanceId: active.id, lat, lng })
    .returning();

  return created;
}

export async function listActiveLocations(
  db: DrizzleD1Database,
  params: { canViewAll: boolean; userBranchIds: number[] }
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) return [];

  const activeRows = await db
    .select({
      attendanceId: attendances.id,
      userId: attendances.userId,
      userName: users.name,
      branchId: attendances.branchId,
      status: attendances.status,
    })
    .from(attendances)
    .innerJoin(users, eq(attendances.userId, users.id))
    .where(
      and(
        inArray(attendances.status, ["CHECKED_IN", "PAUSED"]),
        params.canViewAll
          ? undefined
          : inArray(attendances.branchId, params.userBranchIds)
      )
    );

  if (activeRows.length === 0) return [];

  const attIds = activeRows.map((a) => a.attendanceId);
  const logs = await db
    .select()
    .from(locationLogs)
    .where(inArray(locationLogs.attendanceId, attIds))
    .orderBy(desc(locationLogs.id));

  return activeRows.map((a) => {
    const latest = logs.find((l) => l.attendanceId === a.attendanceId) ?? null;
    return {
      ...a,
      lat: latest?.lat ?? null,
      lng: latest?.lng ?? null,
      recordedAt: latest?.recordedAt ?? null,
    };
  });
}
