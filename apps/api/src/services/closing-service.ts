import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import {
  branches,
  clients,
  expenses,
  monthlyClosings,
  workOrders,
} from "../db/schema";

export async function listClosingTransactions(
  db: DrizzleD1Database,
  closingId: number,
  branchId: number,
  cursor: string | undefined,
  limit: number,
) {
  const conditions = [
    eq(expenses.closingId, closingId),
    eq(expenses.branchId, branchId),
  ];
  const transactionDate = sql<string>`coalesce(${expenses.transactionDate}, date(${expenses.createdAt}, '+7 hours'))`;
  const sortTime = sql<string>`coalesce(datetime(${expenses.createdAt}), '0001-01-01 00:00:00')`;
  if (cursor) {
    const [day, time, id] = cursor.split("~");
    conditions.push(
      sql`(${transactionDate}, ${sortTime}, ${expenses.id}) < (${day}, ${time}, ${Number(id)})`,
    );
  }
  const rows = await db
    .select({
      id: expenses.id,
      type: expenses.type,
      title: expenses.title,
      amount: expenses.amount,
      category: expenses.category,
      notes: expenses.notes,
      transactionDate,
      createdAt: expenses.createdAt,
      sortTime,
      clientName: clients.name,
      showroomName: clients.showroomName,
      plateNumber: workOrders.plateNumber,
      vehicleInfo: workOrders.vehicleInfo,
    })
    .from(expenses)
    .leftJoin(workOrders, eq(expenses.workOrderId, workOrders.id))
    .leftJoin(clients, eq(workOrders.clientId, clients.id))
    .where(and(...conditions))
    .orderBy(desc(transactionDate), desc(sortTime), desc(expenses.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    data: page.map(({ sortTime: _sortTime, ...item }) => item),
    hasMore,
    nextCursor:
      hasMore && last
        ? `${last.transactionDate}~${last.sortTime}~${last.id}`
        : null,
  };
}

export async function getClosingDetail(
  db: DrizzleD1Database,
  id: number,
  canViewAll: boolean,
  userBranchIds: number[],
) {
  if (!canViewAll && userBranchIds.length === 0) return null;
  const conditions = [eq(monthlyClosings.id, id)];
  if (!canViewAll)
    conditions.push(inArray(monthlyClosings.branchId, userBranchIds));
  const [result] = await db
    .select({ closing: monthlyClosings, branchName: branches.name })
    .from(monthlyClosings)
    .leftJoin(branches, eq(monthlyClosings.branchId, branches.id))
    .where(and(...conditions))
    .limit(1);
  if (!result) return null;
  const expenseCategories = await db
    .select({
      category: expenses.category,
      count: count(),
      total: sql<number>`coalesce(sum(${expenses.amount}), 0)`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.closingId, id),
        eq(expenses.branchId, result.closing.branchId),
        eq(expenses.type, "EXPENSE"),
      ),
    )
    .groupBy(expenses.category)
    .orderBy(desc(sql`sum(${expenses.amount})`));
  return {
    ...result.closing,
    branchName: result.branchName,
    expenseCategories,
  };
}

export async function listClosings(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
  },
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

export async function closingPreview(
  db: D1Database,
  branchId: number,
  period: string,
) {
  return db
    .prepare(
      `SELECT
    (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?) AS totalJobs,
    (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND completed_at IS NULL AND date(created_at, '+7 hours') < date(? || '-01', '+1 month')) AS missingCompletionDate,
    EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ? AND period = ?) AS isClosed,
    coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS totalIncome,
    coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS totalExpense
    FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
    )
    .bind(
      branchId,
      period,
      branchId,
      period,
      branchId,
      period,
      branchId,
      period,
    )
    .first<{
      totalJobs: number;
      missingCompletionDate: number;
      isClosed: number;
      totalIncome: number;
      totalExpense: number;
    }>();
}

export async function closeMonthlyPeriod(
  db: D1Database,
  params: {
    branchId: number;
    period: string;
    userId: number;
    expected: { totalJobs: number; totalIncome: number; totalExpense: number };
  },
) {
  const { branchId, period, userId, expected } = params;
  // The guard, snapshot, assignment and audit run as one D1 transaction.
  const statements = [
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, payload)
      SELECT ?, CASE WHEN NOT EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ? AND period = ?)
      AND NOT EXISTS (SELECT 1 FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND completed_at IS NULL AND date(created_at, '+7 hours') < date(? || '-01', '+1 month'))
      AND (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?) = ?
      AND (SELECT coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?) = ?
      AND (SELECT coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?) = ?
      THEN 'CLOSING_GUARD' ELSE NULL END, 'monthly_closings', ?`,
      )
      .bind(
        null,
        branchId,
        period,
        branchId,
        period,
        branchId,
        period,
        expected.totalJobs,
        branchId,
        period,
        expected.totalIncome,
        branchId,
        period,
        expected.totalExpense,
        JSON.stringify({ branchId, period }),
      ),
    db
      .prepare(
        `INSERT INTO monthly_closings (branch_id, period, total_jobs, total_income, total_expense, net_profit, closed_by)
      SELECT ?, ?, (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?),
      coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0),
      coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0),
      coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE -amount END), 0), ?
      FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
      )
      .bind(branchId, period, branchId, period, userId, branchId, period),
    db
      .prepare(
        `UPDATE work_orders SET closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1)
      WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?`,
      )
      .bind(branchId, period, branchId, period),
    db
      .prepare(
        `UPDATE expenses SET closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1)
      WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
      )
      .bind(branchId, period, branchId, period),
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
      SELECT NULL, 'CREATE', 'monthly_closings', id, json_object('actor', 'SYSTEM', 'branchId', branch_id, 'period', period, 'totalJobs', total_jobs, 'totalIncome', total_income, 'totalExpense', total_expense)
      FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1`,
      )
      .bind(branchId, period),
  ];
  try {
    await db.batch(statements);
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return null;
    throw error;
  }
  return drizzleClosing(db, branchId, period);
}

async function drizzleClosing(
  db: D1Database,
  branchId: number,
  period: string,
) {
  return db
    .prepare(
      "SELECT id, branch_id AS branchId, period, total_jobs AS totalJobs, total_income AS totalIncome, total_expense AS totalExpense, net_profit AS netProfit, closed_by AS closedBy, closed_at AS closedAt FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1",
    )
    .bind(branchId, period)
    .first();
}
