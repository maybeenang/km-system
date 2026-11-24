import { and, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import type { DashboardWorkSummary } from "@bengkel/shared";
import type { AppDb } from "../db/client";
import { users, workOrders } from "../db/schema";
import { wibDateEndExclusiveUtc, wibDateStartUtc } from "../lib/jakarta-date";

export async function getDashboardWorkSummary(
  db: AppDb,
  params: {
    today: string;
    branchId?: number;
    branchIds: number[];
    canViewAllBranches: boolean;
    canViewTeam: boolean;
    userId: number;
  },
): Promise<DashboardWorkSummary> {
  const startDate = `${params.today.slice(0, 7)}-01`;
  const empty = {
    startDate,
    endDate: params.today,
    days: [],
    employees: [],
    canViewTeam: params.canViewTeam,
  };
  if (!params.canViewAllBranches && !params.branchIds.length) return empty;
  const completionDate = sql<string>`to_char(${workOrders.completedAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;
  const conditions = [
    eq(workOrders.workStatus, "DONE"),
    gte(workOrders.completedAt, wibDateStartUtc(startDate)),
    lt(workOrders.completedAt, wibDateEndExclusiveUtc(params.today)),
  ];
  if (!params.canViewAllBranches)
    conditions.push(inArray(workOrders.branchId, params.branchIds));
  if (params.branchId)
    conditions.push(eq(workOrders.branchId, params.branchId));
  if (!params.canViewTeam)
    conditions.push(
      or(
        eq(workOrders.assignedTo, params.userId),
        eq(workOrders.createdBy, params.userId),
      )!,
    );
  const completedCount = sql<number>`count(*)::int`;
  const days = await db
    .select({ date: completionDate, completed: completedCount })
    .from(workOrders)
    .where(and(...conditions))
    .groupBy(completionDate)
    .orderBy(completionDate);
  const employees = params.canViewTeam
    ? await db
        .select({
          userId: workOrders.assignedTo,
          name: users.name,
          completed: completedCount,
        })
        .from(workOrders)
        .leftJoin(users, eq(users.id, workOrders.assignedTo))
        .where(and(...conditions))
        .groupBy(workOrders.assignedTo, users.name)
        .orderBy(desc(completedCount), users.name, workOrders.assignedTo)
        .limit(10)
    : [];
  return {
    startDate,
    endDate: params.today,
    days,
    employees,
    canViewTeam: params.canViewTeam,
  };
}
