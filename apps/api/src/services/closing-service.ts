import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { buildPaginatedResponse, type AllocationConfiguration } from "@bengkel/shared";
import { queryFirst, queryRows, type AppDb } from "../db/client";
import {
  allocationSnapshots,
  auditLogs,
  branches,
  expenses,
  monthlyClosings,
} from "../db/schema";
import { calculatePeriod, getAllocationInputs } from "./allocation-service";

const closingIncomeQuery = (branchId: number, period: string) =>
  sql`SELECT coalesce(json_agg(json_build_array(id, day, amount))::text, '[]') AS value FROM (
    SELECT id, coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')) AS day, amount
    FROM expenses WHERE branch_id = ${branchId} AND type = 'INCOME'
    AND substring(coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')), 1, 7) = ${period} ORDER BY id
  ) t`;

const closingJobsQuery = (branchId: number, period: string) =>
  sql`SELECT coalesce(json_agg(json_build_array(id, day))::text, '[]') AS value FROM (
    SELECT id, to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day FROM work_orders
    WHERE branch_id = ${branchId} AND work_status = 'DONE' AND to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = ${period} ORDER BY id
  ) t`;

export async function listClosingTransactions(
  db: AppDb,
  closingId: number,
  branchId: number,
  cursor: string | undefined,
  limit: number,
) {
  const conditions = [
    eq(expenses.closingId, closingId),
    eq(expenses.branchId, branchId),
  ];
  const transactionDate = sql<string>`coalesce(${expenses.transactionDate}, to_char(${expenses.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'))`;
  const sortTime = sql<string>`coalesce(to_char(${expenses.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'), '0001-01-01 00:00:00')`;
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
  db: AppDb,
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
      ? await queryRows<{
          paymentStatus: "NA" | "HUTANG" | "LUNAS";
          count: number;
          total: number;
        }>(
          db,
          sql`SELECT payment_status AS "paymentStatus", count(*)::int AS count, coalesce(sum(amount), 0)::bigint AS total
            FROM closing_work_order_snapshots WHERE closing_id = ${id} GROUP BY payment_status`,
        )
      : null;
  const closingDebts =
    result.closing.detailSnapshotVersion >= 2
      ? await queryRows<{
          clientId: number | null;
          clientName: string | null;
          showroomName: string | null;
          count: number;
          total: number;
          settledCount: number;
        }>(
          db,
          sql`SELECT s.client_id AS "clientId", s.client_name AS "clientName", s.showroom_name AS "showroomName",
              count(*)::int AS count, sum(s.amount)::bigint AS total,
              sum(CASE WHEN w.payment_status = 'LUNAS' THEN 1 ELSE 0 END)::int AS "settledCount"
            FROM closing_work_order_snapshots s JOIN work_orders w ON w.id = s.work_order_id
            WHERE s.closing_id = ${id} AND s.payment_status = 'HUTANG'
            GROUP BY s.client_id, s.client_name, s.showroom_name ORDER BY s.client_name, s.client_id`,
        )
      : null;
  const expenseCategories = await db
    .select({
      category: expenses.category,
      count: count(),
      total: sql<number>`coalesce(sum(${expenses.amount}), 0)::bigint`,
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
    expenseCategories: expenseCategories.map((c) => ({
      ...c,
      count: Number(c.count),
      total: Number(c.total),
    })),
    paymentSummary,
    closingDebts,
  };
}

export async function listClosings(
  db: AppDb,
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
  db: AppDb,
  branchId: number,
  period: string,
) {
  return queryFirst<{
    totalJobs: number;
    missingCompletionDate: number;
    isClosed: number;
    totalIncome: number;
    totalExpense: number;
  }>(
    db,
    sql`SELECT
      (SELECT count(*)::int FROM work_orders WHERE branch_id = ${branchId} AND closing_id IS NULL AND work_status = 'DONE' AND to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = ${period}) AS "totalJobs",
      (SELECT count(*)::int FROM work_orders WHERE branch_id = ${branchId} AND closing_id IS NULL AND work_status = 'DONE' AND completed_at IS NULL AND (created_at AT TIME ZONE 'Asia/Jakarta')::date < ((${period} || '-01')::date + interval '1 month')::date) AS "missingCompletionDate",
      CASE WHEN EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ${branchId} AND period = ${period}) THEN 1 ELSE 0 END::int AS "isClosed",
      coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0)::bigint AS "totalIncome",
      coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0)::bigint AS "totalExpense"
      FROM expenses WHERE branch_id = ${branchId} AND closing_id IS NULL AND substring(coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')), 1, 7) = ${period}`,
  );
}

export async function closeMonthlyPeriod(
  db: AppDb,
  params: {
    branchId: number;
    period: string;
    userId: number;
    expected: { totalJobs: number; totalIncome: number; totalExpense: number };
  },
) {
  const { branchId, period, userId, expected } = params;
  const [incomeRows, jobRows, allocation] = await Promise.all([
    queryFirst<{ value: string }>(db, closingIncomeQuery(branchId, period)),
    queryFirst<{ value: string }>(db, closingJobsQuery(branchId, period)),
    getAllocationInputs(db, branchId, period),
  ]);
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

  return db.transaction(async (tx) => {
    const [liveIncome, liveJobs, liveAllocation] = await Promise.all([
      queryFirst<{ value: string }>(tx, closingIncomeQuery(branchId, period)),
      queryFirst<{ value: string }>(tx, closingJobsQuery(branchId, period)),
      getAllocationInputs(tx, branchId, period),
    ]);
    if (
      (liveIncome?.value ?? "[]") !== (incomeRows?.value ?? "[]") ||
      (liveJobs?.value ?? "[]") !== (jobRows?.value ?? "[]") ||
      liveAllocation.definition !== allocation.definition ||
      liveAllocation.revisionFingerprint !== allocation.revisionFingerprint ||
      liveAllocation.income !== allocation.income ||
      liveAllocation.jobs !== allocation.jobs
    ) {
      return null;
    }

    const preview = await closingPreview(tx, branchId, period);
    if (
      !preview ||
      preview.isClosed ||
      preview.missingCompletionDate > 0 ||
      preview.totalJobs !== expected.totalJobs ||
      preview.totalIncome !== expected.totalIncome ||
      preview.totalExpense !== expected.totalExpense
    ) {
      return null;
    }

    const [branch] = await tx
      .select({ name: branches.name })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);

    const [closing] = await tx
      .insert(monthlyClosings)
      .values({
        branchId,
        period,
        branchNameSnapshot: branch?.name ?? null,
        detailSnapshotVersion: 2,
        totalJobs: preview.totalJobs,
        totalIncome: preview.totalIncome,
        totalExpense: preview.totalExpense,
        netProfit: preview.totalIncome - preview.totalExpense,
        closedBy: userId,
      })
      .returning();

    if (allocation.definition && allocationResult) {
      await tx.insert(allocationSnapshots).values({
        closingId: closing.id,
        definition: allocation.definition,
        result: allocationResult,
        configId: allocation.configId,
        configPeriod: allocation.configPeriod,
        configRevision: allocation.configRevision,
      });
    }

    await tx.execute(
      sql`UPDATE work_orders SET closing_payment_status = payment_status, closing_id = ${closing.id}
        WHERE branch_id = ${branchId} AND closing_id IS NULL AND work_status = 'DONE'
        AND to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = ${period}`,
    );

    await tx.execute(
      sql`INSERT INTO closing_work_order_snapshots
        (work_order_id, closing_id, client_id, client_name, showroom_name, plate_number, vehicle_info, description, completed_at, amount, payment_status)
        SELECT w.id, w.closing_id, w.client_id, c.name, c.showroom_name, w.plate_number, w.vehicle_info, w.description, w.completed_at, w.total_amount, w.closing_payment_status
        FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
        WHERE w.closing_id = ${closing.id}`,
    );

    const snapCheck = await queryFirst<{ count: number }>(
      tx,
      sql`SELECT count(*)::int AS count FROM closing_work_order_snapshots WHERE closing_id = ${closing.id}`,
    );
    if ((snapCheck?.count ?? 0) !== closing.totalJobs) {
      throw new Error("Closing snapshot count mismatch");
    }

    await tx.execute(
      sql`UPDATE expenses SET closing_id = ${closing.id}
        WHERE branch_id = ${branchId} AND closing_id IS NULL
        AND substring(coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')), 1, 7) = ${period}`,
    );

    await tx.execute(
      sql`UPDATE expenses SET
        closing_client_name = c.name,
        closing_showroom_name = c.showroom_name,
        closing_plate_number = w.plate_number,
        closing_vehicle_info = w.vehicle_info
        FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
        WHERE expenses.closing_id = ${closing.id} AND expenses.work_order_id = w.id`,
    );

    await tx.insert(auditLogs).values({
      userId: null,
      action: "CREATE",
      entity: "monthly_closings",
      entityId: closing.id,
      payload: JSON.stringify({
        actor: "SYSTEM",
        branchId: closing.branchId,
        period: closing.period,
        totalJobs: closing.totalJobs,
        totalIncome: closing.totalIncome,
        totalExpense: closing.totalExpense,
      }),
    });

    return {
      id: closing.id,
      branchId: closing.branchId,
      period: closing.period,
      totalJobs: closing.totalJobs,
      totalIncome: closing.totalIncome,
      totalExpense: closing.totalExpense,
      netProfit: closing.netProfit,
      closedBy: closing.closedBy,
      closedAt: closing.closedAt,
    };
  });
}
