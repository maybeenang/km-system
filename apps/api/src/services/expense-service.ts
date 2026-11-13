import { and, desc, eq, inArray, lt } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { expenses } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listExpenses(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
  }
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { data: [], nextCursor: null, hasMore: false };
  }

  const conditions = [];
  if (!params.canViewAll) {
    conditions.push(inArray(expenses.branchId, params.userBranchIds));
  }
  if (params.branchId) conditions.push(eq(expenses.branchId, params.branchId));
  if (params.type) conditions.push(eq(expenses.type, params.type));
  if (params.cursor) conditions.push(lt(expenses.id, params.cursor));

  const rows = await db
    .select()
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(expenses.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}

export async function createExpense(
  db: DrizzleD1Database,
  userId: number,
  body: {
    branchId: number;
    type: "INCOME" | "EXPENSE";
    title: string;
    amount: number;
    notes?: string | null;
  }
) {
  const [created] = await db
    .insert(expenses)
    .values({ ...body, workOrderId: null, createdBy: userId })
    .returning();

  await logAudit(db, {
    userId,
    action: "CREATE",
    entity: "expenses",
    entityId: created.id,
    payload: body,
  });

  return created;
}

export async function getProfitSummary(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    branchId: number | null;
  }
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { totalIncome: 0, totalExpense: 0, netProfit: 0 };
  }

  const conditions = [];
  if (!params.canViewAll) {
    conditions.push(inArray(expenses.branchId, params.userBranchIds));
  }
  if (params.branchId !== null && !Number.isNaN(params.branchId)) {
    conditions.push(eq(expenses.branchId, params.branchId));
  }

  const rows = await db
    .select({ type: expenses.type, amount: expenses.amount })
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  let totalIncome = 0;
  let totalExpense = 0;
  for (const r of rows) {
    if (r.type === "INCOME") totalIncome += r.amount;
    else totalExpense += r.amount;
  }

  return {
    totalIncome,
    totalExpense,
    netProfit: totalIncome - totalExpense,
  };
}
