import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import {
  buildPaginatedResponse,
  type FinanceFeedItem,
  type FinanceFeedPage,
} from "@bengkel/shared";
import { clients, expenses, workOrders } from "../db/schema";
import { wibDateEndExclusiveUtc, wibDateStartUtc } from "../lib/jakarta-date";

const expenseDate = sql<string>`coalesce(${expenses.transactionDate}, date(${expenses.createdAt}, '+7 hours'))`;

function expenseDateRangeCondition(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined;
  const txConds = [];
  const fallbackConds = [isNull(expenses.transactionDate)];
  if (startDate) {
    txConds.push(gte(expenses.transactionDate, startDate));
    fallbackConds.push(gte(expenses.createdAt, wibDateStartUtc(startDate)));
  }
  if (endDate) {
    txConds.push(lte(expenses.transactionDate, endDate));
    fallbackConds.push(lt(expenses.createdAt, wibDateEndExclusiveUtc(endDate)));
  }
  return or(and(...txConds), and(...fallbackConds))!;
}

export async function listFinanceFeed(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    canViewPrice: boolean;
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    startDate?: string;
    endDate?: string;
    cursor?: string;
    limit: number;
  },
): Promise<FinanceFeedPage> {
  if (!params.canViewAll && params.userBranchIds.length === 0)
    return { data: [], nextCursor: null, hasMore: false };
  const branchList = sql.join(
    params.userBranchIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const expenseScope = params.canViewAll
    ? sql`1=1`
    : sql`e.branch_id IN (${branchList})`;
  const woScope = params.canViewAll
    ? sql`1=1`
    : sql`w.branch_id IN (${branchList})`;
  const expenseTxRange = [];
  const expenseFallbackRange = [sql`e.transaction_date IS NULL`];
  const woCompRange = [];
  const woFallbackRange = [sql`w.completed_at IS NULL`];
  if (params.startDate) {
    const startUtc = wibDateStartUtc(params.startDate);
    expenseTxRange.push(sql`e.transaction_date >= ${params.startDate}`);
    expenseFallbackRange.push(sql`e.created_at >= ${startUtc}`);
    woCompRange.push(sql`w.completed_at >= ${startUtc}`);
    woFallbackRange.push(sql`w.created_at >= ${startUtc}`);
  }
  if (params.endDate) {
    const endUtc = wibDateEndExclusiveUtc(params.endDate);
    expenseTxRange.push(sql`e.transaction_date <= ${params.endDate}`);
    expenseFallbackRange.push(sql`e.created_at < ${endUtc}`);
    woCompRange.push(sql`w.completed_at < ${endUtc}`);
    woFallbackRange.push(sql`w.created_at < ${endUtc}`);
  }
  const hasDateRange = Boolean(params.startDate || params.endDate);
  const expenseDateFilter = hasDateRange
    ? sql`AND ((${sql.join(expenseTxRange, sql` AND `)}) OR (${sql.join(expenseFallbackRange, sql` AND `)}))`
    : sql``;
  const woDateFilter = hasDateRange
    ? sql`AND ((${sql.join(woCompRange, sql` AND `)}) OR (${sql.join(woFallbackRange, sql` AND `)}))`
    : sql``;

  const expensesQuery = sql`SELECT e.id AS id, 'expense' AS source, e.branch_id AS branchId, e.work_order_id AS workOrderId,
    e.type AS type, NULL AS paymentStatus, e.title AS title, e.amount AS amount, e.notes AS notes, e.category AS category,
    e.receipt_key AS receiptKey, c.name AS clientName, c.showroom_name AS showroomName, w.plate_number AS plateNumber,
    w.vehicle_info AS vehicleInfo, e.created_at AS createdAt,
    coalesce(e.transaction_date, date(e.created_at, '+7 hours')) AS transactionDate,
    coalesce(datetime(e.created_at), '0001-01-01 00:00:00') AS sortTime
    FROM expenses e LEFT JOIN work_orders w ON w.id = e.work_order_id LEFT JOIN clients c ON c.id = w.client_id
    WHERE ${expenseScope} ${params.branchId ? sql`AND e.branch_id = ${params.branchId}` : sql``}
    ${params.type ? sql`AND e.type = ${params.type}` : sql``}
    ${expenseDateFilter}`;
  const receivablesQuery = sql`SELECT w.id AS id, 'receivable' AS source, w.branch_id AS branchId, w.id AS workOrderId,
    'RECEIVABLE' AS type, w.payment_status AS paymentStatus, '' AS title, ${params.canViewPrice ? sql`w.total_amount` : sql`NULL`} AS amount,
    NULL AS notes, NULL AS category, NULL AS receiptKey, c.name AS clientName, c.showroom_name AS showroomName,
    w.plate_number AS plateNumber, w.vehicle_info AS vehicleInfo, coalesce(w.completed_at, w.created_at) AS createdAt,
    date(coalesce(w.completed_at, w.created_at), '+7 hours') AS transactionDate,
    coalesce(datetime(coalesce(w.completed_at, w.created_at)), '0001-01-01 00:00:00') AS sortTime
    FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
    WHERE ${woScope} AND w.work_status = 'DONE' AND w.payment_status IN ('HUTANG', 'NA')
    ${params.branchId ? sql`AND w.branch_id = ${params.branchId}` : sql``}
    ${woDateFilter}`;
  const sources = params.type
    ? expensesQuery
    : sql`${expensesQuery} UNION ALL ${receivablesQuery}`;
  const [day, time, source, id] = params.cursor?.split("~") ?? [];
  const rows = await db.all<
    FinanceFeedItem & { sortTime: string }
  >(sql`SELECT * FROM (${sources}) AS feed WHERE 1=1
    ${params.cursor ? sql`AND (transactionDate, sortTime, source, id) < (${day}, ${time}, ${source}, ${Number(id)})` : sql``}
    ORDER BY transactionDate DESC, sortTime DESC, source DESC, id DESC LIMIT ${params.limit + 1}`);
  const hasMore = rows.length > params.limit;
  const page = rows.slice(0, params.limit);
  const last = page.at(-1);
  return {
    data: page.map(({ sortTime: _sortTime, ...item }) => item),
    hasMore,
    nextCursor:
      hasMore && last
        ? `${last.transactionDate}~${last.sortTime}~${last.source}~${last.id}`
        : null,
  };
}

export async function listExpenses(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    startDate?: string;
    endDate?: string;
  },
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
  const dateRange = expenseDateRangeCondition(params.startDate, params.endDate);
  if (dateRange) conditions.push(dateRange);
  if (params.cursor) conditions.push(lt(expenses.id, params.cursor));

  const rows = await db
    .select({
      expense: expenses,
      clientName: clients.name,
      showroomName: clients.showroomName,
      plateNumber: workOrders.plateNumber,
      vehicleInfo: workOrders.vehicleInfo,
    })
    .from(expenses)
    .leftJoin(workOrders, eq(expenses.workOrderId, workOrders.id))
    .leftJoin(clients, eq(workOrders.clientId, clients.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(expenses.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(
    rows.map(({ expense, ...details }) => ({ ...expense, ...details })),
    params.limit,
  );
}

export async function createExpense(
  db: D1Database,
  userId: number,
  body: {
    branchId: number;
    type: "INCOME" | "EXPENSE";
    title: string;
    amount: number;
    notes?: string | null;
    category?: string | null;
    transactionDate?: string | null;
    receiptKey?: string | null;
  },
  request?: { key: string; hash: string },
) {
  const findExisting = async () =>
    request
      ? db
          .prepare(
            "SELECT id, request_hash AS requestHash FROM expenses WHERE created_by = ? AND request_key = ?",
          )
          .bind(userId, request.key)
          .first<{ id: number; requestHash: string }>()
      : null;
  const existing = await findExisting();
  if (existing)
    return existing.requestHash === request?.hash
      ? { id: existing.id, replayed: true }
      : { conflict: true };
  const date =
    body.transactionDate ??
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  try {
    const results = await db.batch([
      db
        .prepare(
          `INSERT INTO audit_logs (user_id, action, entity, payload)
        SELECT ?, CASE WHEN NOT EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ? AND period = ?) THEN 'EXPENSE_GUARD' ELSE NULL END, 'expenses', ?`,
        )
        .bind(userId, body.branchId, date.slice(0, 7), JSON.stringify(body)),
      db
        .prepare(
          `INSERT INTO expenses (branch_id, created_by, type, title, amount, notes, category, transaction_date, request_key, request_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        )
        .bind(
          body.branchId,
          userId,
          body.type,
          body.title,
          body.amount,
          body.notes ?? null,
          body.category ?? null,
          date,
          request?.key ?? null,
          request?.hash ?? null,
        ),
      db
        .prepare(
          `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload) VALUES (?, 'CREATE', 'expenses', last_insert_rowid(), ?)`,
        )
        .bind(userId, JSON.stringify(body)),
    ]);
    return (results[1].results[0] as { id: number } | undefined) ?? null;
  } catch (error) {
    const replay = await findExisting();
    if (replay)
      return replay.requestHash === request?.hash
        ? { id: replay.id, replayed: true }
        : { conflict: true };
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return null;
    throw error;
  }
}

export async function getProfitSummary(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    branchId: number | null;
    startDate?: string;
    endDate?: string;
  },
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
  const dateRange = expenseDateRangeCondition(params.startDate, params.endDate);
  if (dateRange) conditions.push(dateRange);

  const [summary] = await db
    .select({
      totalIncome: sql<number>`coalesce(sum(case when ${expenses.type} = 'INCOME' then ${expenses.amount} else 0 end), 0)`,
      totalExpense: sql<number>`coalesce(sum(case when ${expenses.type} = 'EXPENSE' then ${expenses.amount} else 0 end), 0)`,
    })
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  const totalIncome = summary?.totalIncome ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  return {
    totalIncome,
    totalExpense,
    netProfit: totalIncome - totalExpense,
  };
}

export async function getCurrentCashFlow(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    branchId?: number;
    today: string;
  },
) {
  const startDate = `${params.today.slice(0, 7)}-01`;
  if (!params.canViewAll && params.userBranchIds.length === 0)
    return { startDate, endDate: params.today, days: [] };
  const conditions = [expenseDateRangeCondition(startDate, params.today)!];
  if (!params.canViewAll)
    conditions.push(inArray(expenses.branchId, params.userBranchIds));
  if (params.branchId) conditions.push(eq(expenses.branchId, params.branchId));
  const days = await db
    .select({
      date: expenseDate,
      totalIncome: sql<number>`coalesce(sum(case when ${expenses.type} = 'INCOME' then ${expenses.amount} else 0 end), 0)`,
      totalExpense: sql<number>`coalesce(sum(case when ${expenses.type} = 'EXPENSE' then ${expenses.amount} else 0 end), 0)`,
    })
    .from(expenses)
    .where(and(...conditions))
    .groupBy(expenseDate)
    .orderBy(expenseDate);
  return { startDate, endDate: params.today, days };
}
