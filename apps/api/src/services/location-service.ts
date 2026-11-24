import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { queryRows, type AppDb } from "../db/client";
import { buildPaginatedResponse } from "@bengkel/shared";
import { attendances, locationLogs, users } from "../db/schema";
import { wibDateEndExclusiveUtc, wibDateStartUtc } from "../lib/jakarta-date";

type Scope = {
  canViewAll: boolean;
  userBranchIds: number[];
  branchId?: number;
  cursor?: number;
  limit: number;
};

export async function recordLocation(
  db: AppDb,
  userId: number,
  lat: number,
  lng: number,
) {
  const rows = await queryRows<{ id: number }>(
    db,
    sql`
      INSERT INTO location_logs (user_id, attendance_id, lat, lng)
      SELECT ${userId}, id, ${String(lat)}, ${String(lng)} FROM attendances
      WHERE user_id = ${userId} AND status = 'CHECKED_IN'
      RETURNING id
    `,
  );
  return rows[0] ?? null;
}

export async function listEmployeeLocations(db: AppDb, params: Scope) {
  if (!params.canViewAll && params.userBranchIds.length === 0)
    return { data: [], nextCursor: null, hasMore: false };
  const conditions = [
    sql`${attendances.id} = (SELECT max(a2.id) FROM attendances AS a2 WHERE a2.user_id = ${attendances.userId} AND a2.branch_id = ${attendances.branchId})`,
  ];
  if (!params.canViewAll)
    conditions.push(inArray(attendances.branchId, params.userBranchIds));
  if (params.branchId)
    conditions.push(eq(attendances.branchId, params.branchId));
  if (params.cursor) conditions.push(lt(attendances.id, params.cursor));
  const rows = await db
    .select({
      id: attendances.id,
      userId: attendances.userId,
      userName: users.name,
      branchId: attendances.branchId,
      status: attendances.status,
      lat: sql<
        string | null
      >`(SELECT lat FROM location_logs WHERE attendance_id = ${attendances.id} ORDER BY id DESC LIMIT 1)`,
      lng: sql<
        string | null
      >`(SELECT lng FROM location_logs WHERE attendance_id = ${attendances.id} ORDER BY id DESC LIMIT 1)`,
      recordedAt: sql<
        string | null
      >`(SELECT recorded_at FROM location_logs WHERE attendance_id = ${attendances.id} ORDER BY id DESC LIMIT 1)`,
    })
    .from(attendances)
    .innerJoin(users, eq(attendances.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(attendances.id))
    .limit(params.limit + 1);
  return buildPaginatedResponse(rows, params.limit);
}

export async function listLocationHistory(
  db: AppDb,
  userId: number,
  date: string,
  params: Scope,
) {
  if (!params.canViewAll && params.userBranchIds.length === 0)
    return { data: [], nextCursor: null, hasMore: false };
  const conditions = [
    eq(locationLogs.userId, userId),
    gte(locationLogs.recordedAt, wibDateStartUtc(date)),
    lt(locationLogs.recordedAt, wibDateEndExclusiveUtc(date)),
  ];
  if (!params.canViewAll)
    conditions.push(inArray(attendances.branchId, params.userBranchIds));
  if (params.branchId)
    conditions.push(eq(attendances.branchId, params.branchId));
  else {
    const visibleBranches = params.canViewAll
      ? sql`1 = 1`
      : sql`a2.branch_id IN (${sql.join(
          params.userBranchIds.map((id) => sql`${id}`),
          sql`, `,
        )})`;
    conditions.push(sql`NOT EXISTS (
      SELECT 1 FROM location_logs AS l2
      JOIN attendances AS a2 ON a2.id = l2.attendance_id
      WHERE l2.user_id = ${locationLogs.userId}
        AND l2.recorded_at = ${locationLogs.recordedAt}
        AND l2.lat = ${locationLogs.lat} AND l2.lng = ${locationLogs.lng}
        AND a2.checked_in_at = ${attendances.checkedInAt}
        AND l2.id < ${locationLogs.id} AND ${visibleBranches}
    )`);
  }
  if (params.cursor) conditions.push(lt(locationLogs.id, params.cursor));
  const rows = await db
    .select({
      id: locationLogs.id,
      lat: locationLogs.lat,
      lng: locationLogs.lng,
      recordedAt: locationLogs.recordedAt,
    })
    .from(locationLogs)
    .innerJoin(attendances, eq(locationLogs.attendanceId, attendances.id))
    .where(and(...conditions))
    .orderBy(desc(locationLogs.id))
    .limit(params.limit + 1);
  return buildPaginatedResponse(rows, params.limit);
}
