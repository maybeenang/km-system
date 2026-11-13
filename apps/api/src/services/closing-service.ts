import { and, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { expenses, monthlyClosings, workOrders } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listClosings(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
  }
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { data: [], nextCursor: null, hasMore: false };
  }

  const conditions = [];
  if (!params.canViewAll) {
    conditions.push(inArray(monthlyClosings.branchId, params.userBranchIds));
  }
  if (params.branchId) {
    conditions.push(eq(monthlyClosings.branchId, params.branchId));
  }
  if (params.cursor) conditions.push(lt(monthlyClosings.id, params.cursor));

  const rows = await db
    .select()
    .from(monthlyClosings)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(monthlyClosings.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}

export async function closeMonthlyPeriod(
  db: DrizzleD1Database,
  params: { branchId: number; period: string; userId: number }
) {
  const [openWos, openExpenses] = await Promise.all([
    db
      .select({ id: workOrders.id })
      .from(workOrders)
      .where(
        and(
          eq(workOrders.branchId, params.branchId),
          isNull(workOrders.closingId)
        )
      ),
    db
      .select({ id: expenses.id, type: expenses.type, amount: expenses.amount })
      .from(expenses)
      .where(
        and(
          eq(expenses.branchId, params.branchId),
          isNull(expenses.closingId)
        )
      ),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;
  for (const e of openExpenses) {
    if (e.type === "INCOME") totalIncome += e.amount;
    else totalExpense += e.amount;
  }

  const [created] = await db
    .insert(monthlyClosings)
    .values({
      branchId: params.branchId,
      period: params.period,
      totalJobs: openWos.length,
      totalIncome,
      totalExpense,
      netProfit: totalIncome - totalExpense,
      closedBy: params.userId,
    })
    .returning();

  await Promise.all([
    db
      .update(workOrders)
      .set({ closingId: created.id })
      .where(
        and(
          eq(workOrders.branchId, params.branchId),
          isNull(workOrders.closingId)
        )
      ),
    db
      .update(expenses)
      .set({ closingId: created.id })
      .where(
        and(
          eq(expenses.branchId, params.branchId),
          isNull(expenses.closingId)
        )
      ),
  ]);

  await logAudit(db, {
    userId: params.userId,
    action: "CREATE",
    entity: "monthly_closings",
    entityId: created.id,
    payload: {
      branchId: params.branchId,
      period: params.period,
      totalJobs: openWos.length,
      totalIncome,
      totalExpense,
    },
  });

  return created;
}
