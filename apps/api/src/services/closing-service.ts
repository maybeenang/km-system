import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { expenses, monthlyClosings } from "../db/schema";
import {
  allocationDefinitionSql,
  allocationRevisionSql,
  allocationIncomeSql,
  allocationJobsSql,
  calculatePeriod,
  getAllocationInputs,
} from "./allocation-service";
import type { AllocationConfiguration } from "@bengkel/shared";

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
      clientName: expenses.closingClientName,
      showroomName: expenses.closingShowroomName,
      plateNumber: expenses.closingPlateNumber,
      vehicleInfo: expenses.closingVehicleInfo,
    })
    .from(expenses)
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
    .select({
      closing: monthlyClosings,
      branchName: monthlyClosings.branchNameSnapshot,
    })
    .from(monthlyClosings)
    .where(and(...conditions))
    .limit(1);
  if (!result) return null;
  const paymentSummary =
    result.closing.detailSnapshotVersion >= 2
      ? await db.all<{
          paymentStatus: "NA" | "HUTANG" | "LUNAS";
          count: number;
          total: number;
        }>(sql`
      SELECT payment_status AS paymentStatus, count(*) AS count, coalesce(sum(amount), 0) AS total
      FROM closing_work_order_snapshots WHERE closing_id = ${id} GROUP BY payment_status`)
      : null;
  const closingDebts =
    result.closing.detailSnapshotVersion >= 2
      ? await db.all<{
          clientId: number | null;
          clientName: string | null;
          showroomName: string | null;
          count: number;
          total: number;
          settledCount: number;
        }>(sql`
      SELECT s.client_id AS clientId, s.client_name AS clientName, s.showroom_name AS showroomName,
        count(*) AS count, sum(s.amount) AS total,
        sum(CASE WHEN w.payment_status = 'LUNAS' THEN 1 ELSE 0 END) AS settledCount
      FROM closing_work_order_snapshots s JOIN work_orders w ON w.id = s.work_order_id
      WHERE s.closing_id = ${id} AND s.payment_status = 'HUTANG'
      GROUP BY s.client_id, s.client_name, s.showroom_name ORDER BY s.client_name, s.client_id`)
      : null;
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
    paymentSummary,
    closingDebts,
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
  const allocation = await getAllocationInputs(db, branchId, period);
  const allocationResult = allocation.definition
    ? JSON.stringify(
        calculatePeriod(
          period,
          JSON.parse(allocation.definition) as AllocationConfiguration,
          allocation.income,
          allocation.jobs,
          `${period}-31`,
        ),
      )
    : null;
  // The guard, snapshot, assignment and audit run as one D1 transaction.
  const statements = [
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, payload)
      SELECT NULL, CASE WHEN (${allocationDefinitionSql}) IS ? AND (${allocationRevisionSql}) IS ? AND (${allocationIncomeSql}) = ? AND (${allocationJobsSql}) = ?
      THEN 'ALLOCATION_GUARD' ELSE NULL END, 'monthly_closings', ?`,
      )
      .bind(
        branchId,
        period,
        allocation.definition,
        branchId,
        period,
        allocation.revisionFingerprint,
        branchId,
        period,
        allocation.income,
        branchId,
        period,
        allocation.jobs,
        JSON.stringify({ branchId, period }),
      ),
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
        `INSERT INTO monthly_closings (branch_id, period, branch_name_snapshot, detail_snapshot_version, total_jobs, total_income, total_expense, net_profit, closed_by)
      SELECT ?, ?, (SELECT name FROM branches WHERE id = ?), 2, (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?),
      coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0),
      coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0),
      coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE -amount END), 0), ?
      FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
      )
      .bind(
        branchId,
        period,
        branchId,
        branchId,
        period,
        userId,
        branchId,
        period,
      ),
    ...(allocation.definition && allocationResult
      ? [
          db
            .prepare(
              `INSERT INTO allocation_snapshots (closing_id, definition, result, config_id, config_period, config_revision)
      SELECT id, ?, ?, ?, ?, ? FROM monthly_closings WHERE branch_id = ? AND period = ?`,
            )
            .bind(allocation.definition, allocationResult, allocation.configId, allocation.configPeriod, allocation.configRevision, branchId, period),
        ]
      : []),
    db
      .prepare(
        `UPDATE work_orders SET closing_payment_status = payment_status, closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1)
      WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?`,
      )
      .bind(branchId, period, branchId, period),
    db
      .prepare(
        `INSERT INTO closing_work_order_snapshots
      (work_order_id, closing_id, client_id, client_name, showroom_name, plate_number, vehicle_info, description, completed_at, amount, payment_status)
      SELECT w.id, w.closing_id, w.client_id, c.name, c.showroom_name, w.plate_number, w.vehicle_info, w.description, w.completed_at, w.total_amount, w.closing_payment_status
      FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
      WHERE w.closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ?)`,
      )
      .bind(branchId, period),
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, payload)
      SELECT NULL, CASE WHEN (SELECT count(*) FROM closing_work_order_snapshots s WHERE s.closing_id = c.id) = c.total_jobs THEN 'SNAPSHOT_GUARD' ELSE NULL END, 'monthly_closings', ?
      FROM monthly_closings c WHERE c.branch_id = ? AND c.period = ?`,
      )
      .bind(JSON.stringify({ branchId, period }), branchId, period),
    db
      .prepare(
        `UPDATE expenses SET closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ? ORDER BY id DESC LIMIT 1)
      WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
      )
      .bind(branchId, period, branchId, period),
    db
      .prepare(
        `UPDATE expenses SET
      closing_client_name = (SELECT c.name FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
      closing_showroom_name = (SELECT c.showroom_name FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
      closing_plate_number = (SELECT w.plate_number FROM work_orders w WHERE w.id = expenses.work_order_id),
      closing_vehicle_info = (SELECT w.vehicle_info FROM work_orders w WHERE w.id = expenses.work_order_id)
      WHERE closing_id = (SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ?)`,
      )
      .bind(branchId, period),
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
