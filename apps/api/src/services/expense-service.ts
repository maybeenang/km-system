import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  buildPaginatedResponse,
  type ExpenseDetail,
  type ExpenseUpdateInput,
  type FinanceFeedItem,
  type FinanceFeedPage,
} from "@bengkel/shared";
import { getPgErrorCode, queryRows, type AppDb } from "../db/client";
import {
  auditLogs,
  branches,
  clients,
  expenses,
  monthlyClosings,
  users,
  workOrders,
} from "../db/schema";
import {
  jakartaTodayDate,
  wibDateEndExclusiveUtc,
  wibDateStartUtc,
} from "../lib/jakarta-date";

const expenseDate = sql<string>`coalesce(${expenses.transactionDate}, to_char(${expenses.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'))`;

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
  db: AppDb,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    canViewPrice: boolean;
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    category?: string;
    q?: string;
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
  const trimmedQ = params.q?.trim();
  const qPattern = trimmedQ ? `%${trimmedQ}%` : undefined;
  const expenseSearchFilter = qPattern
    ? sql`AND (e.title ILIKE ${qPattern} OR coalesce(e.notes, '') ILIKE ${qPattern} OR coalesce(e.category, '') ILIKE ${qPattern} OR coalesce(c.name, '') ILIKE ${qPattern} OR coalesce(c.showroom_name, '') ILIKE ${qPattern} OR coalesce(w.plate_number, '') ILIKE ${qPattern} OR coalesce(w.vehicle_info, '') ILIKE ${qPattern})`
    : sql``;
  const woSearchFilter = qPattern
    ? sql`AND (coalesce(c.name, '') ILIKE ${qPattern} OR coalesce(c.showroom_name, '') ILIKE ${qPattern} OR coalesce(w.plate_number, '') ILIKE ${qPattern} OR coalesce(w.vehicle_info, '') ILIKE ${qPattern} OR coalesce(w.description, '') ILIKE ${qPattern})`
    : sql``;

  const expensesQuery = sql`SELECT e.id AS id, 'expense' AS source, e.branch_id AS "branchId", e.work_order_id AS "workOrderId", e.closing_id AS "closingId",
    e.type AS type, NULL::text AS "paymentStatus", e.title AS title, e.amount::bigint AS amount, e.notes AS notes, e.category AS category,
    e.receipt_key AS "receiptKey", c.name AS "clientName", c.showroom_name AS "showroomName", w.plate_number AS "plateNumber",
    w.vehicle_info AS "vehicleInfo", e.created_at AS "createdAt",
    coalesce(e.transaction_date, to_char(e.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')) AS "transactionDate",
    coalesce(to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'), '0001-01-01 00:00:00') AS "sortTime"
    FROM expenses e LEFT JOIN work_orders w ON w.id = e.work_order_id LEFT JOIN clients c ON c.id = w.client_id
    WHERE ${expenseScope} ${params.branchId ? sql`AND e.branch_id = ${params.branchId}` : sql``}
    ${params.type ? sql`AND e.type = ${params.type}` : sql``}
    ${params.category ? sql`AND e.category = ${params.category}` : sql``}
    ${expenseDateFilter}
    ${expenseSearchFilter}`;
  const receivablesQuery = sql`SELECT w.id AS id, 'receivable' AS source, w.branch_id AS "branchId", w.id AS "workOrderId", w.closing_id AS "closingId",
    'RECEIVABLE' AS type, w.payment_status AS "paymentStatus", '' AS title, ${params.canViewPrice ? sql`w.total_amount::bigint` : sql`NULL::bigint`} AS amount,
    NULL::text AS notes, NULL::text AS category, NULL::text AS "receiptKey", c.name AS "clientName", c.showroom_name AS "showroomName",
    w.plate_number AS "plateNumber", w.vehicle_info AS "vehicleInfo", coalesce(w.completed_at, w.created_at) AS "createdAt",
    to_char(coalesce(w.completed_at, w.created_at) AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS "transactionDate",
    coalesce(to_char(coalesce(w.completed_at, w.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'), '0001-01-01 00:00:00') AS "sortTime"
    FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
    WHERE ${woScope} AND w.work_status = 'DONE' AND w.payment_status IN ('HUTANG', 'NA')
    ${params.branchId ? sql`AND w.branch_id = ${params.branchId}` : sql``}
    ${woDateFilter}
    ${woSearchFilter}`;
  const sources =
    params.type || params.category
      ? expensesQuery
      : sql`${expensesQuery} UNION ALL ${receivablesQuery}`;
  const [day, time, source, id] = params.cursor?.split("~") ?? [];
  const rows = await queryRows<FinanceFeedItem & { sortTime: string }>(
    db,
    sql`SELECT * FROM (${sources}) AS feed WHERE 1=1
      ${params.cursor ? sql`AND ("transactionDate", "sortTime", source, id) < (${day}, ${time}, ${source}, ${Number(id)})` : sql``}
      ORDER BY "transactionDate" DESC, "sortTime" DESC, source DESC, id DESC LIMIT ${params.limit + 1}`,
  );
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
  db: AppDb,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    category?: string;
    q?: string;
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
  if (params.category) conditions.push(eq(expenses.category, params.category));
  const trimmedQ = params.q?.trim();
  if (trimmedQ) {
    const pattern = `%${trimmedQ}%`;
    conditions.push(
      or(
        ilike(expenses.title, pattern),
        ilike(expenses.notes, pattern),
        ilike(expenses.category, pattern),
        ilike(clients.name, pattern),
        ilike(clients.showroomName, pattern),
        ilike(workOrders.plateNumber, pattern),
        ilike(workOrders.vehicleInfo, pattern),
      )!,
    );
  }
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
  db: AppDb,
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
  const findExisting = async () => {
    if (!request) return null;
    const [row] = await db
      .select({ id: expenses.id, requestHash: expenses.requestHash })
      .from(expenses)
      .where(
        and(eq(expenses.createdBy, userId), eq(expenses.requestKey, request.key)),
      )
      .limit(1);
    return row ?? null;
  };
  const existing = await findExisting();
  if (existing)
    return existing.requestHash === request?.hash
      ? { id: existing.id, replayed: true }
      : { conflict: true };
  const date = body.transactionDate ?? jakartaTodayDate();

  try {
    return await db.transaction(async (tx) => {
      const [closed] = await tx
        .select({ id: monthlyClosings.id })
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.branchId, body.branchId),
            eq(monthlyClosings.period, date.slice(0, 7)),
          ),
        )
        .limit(1);
      if (closed) return null;

      const [inserted] = await tx
        .insert(expenses)
        .values({
          branchId: body.branchId,
          createdBy: userId,
          type: body.type,
          title: body.title,
          amount: body.amount,
          notes: body.notes ?? null,
          category: body.category ?? null,
          transactionDate: date,
          requestKey: request?.key ?? null,
          requestHash: request?.hash ?? null,
        })
        .returning({ id: expenses.id });

      await tx.insert(auditLogs).values({
        userId,
        action: "CREATE",
        entity: "expenses",
        entityId: inserted.id,
        payload: JSON.stringify(body),
      });

      return inserted;
    });
  } catch (error) {
    const replay = await findExisting();
    if (replay)
      return replay.requestHash === request?.hash
        ? { id: replay.id, replayed: true }
        : { conflict: true };
    if (getPgErrorCode(error) === "23505") {
      return { conflict: true };
    }
    throw error;
  }
}

export async function getProfitSummary(
  db: AppDb,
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
      totalIncome: sql<number>`coalesce(sum(case when ${expenses.type} = 'INCOME' then ${expenses.amount} else 0 end), 0)::bigint`,
      totalExpense: sql<number>`coalesce(sum(case when ${expenses.type} = 'EXPENSE' then ${expenses.amount} else 0 end), 0)::bigint`,
    })
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  const totalIncome = Number(summary?.totalIncome ?? 0);
  const totalExpense = Number(summary?.totalExpense ?? 0);
  return {
    totalIncome,
    totalExpense,
    netProfit: totalIncome - totalExpense,
  };
}

export async function getCurrentCashFlow(
  db: AppDb,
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
      totalIncome: sql<number>`coalesce(sum(case when ${expenses.type} = 'INCOME' then ${expenses.amount} else 0 end), 0)::bigint`,
      totalExpense: sql<number>`coalesce(sum(case when ${expenses.type} = 'EXPENSE' then ${expenses.amount} else 0 end), 0)::bigint`,
    })
    .from(expenses)
    .where(and(...conditions))
    .groupBy(expenseDate)
    .orderBy(expenseDate);
  return {
    startDate,
    endDate: params.today,
    days: days.map((d) => ({
      date: d.date,
      totalIncome: Number(d.totalIncome),
      totalExpense: Number(d.totalExpense),
    })),
  };
}

export async function getExpenseById(
  db: AppDb,
  id: number,
): Promise<ExpenseDetail | null> {
  const [row] = await db
    .select({
      expense: expenses,
      branchName: branches.name,
      createdByName: users.name,
      transactionDate: expenseDate,
      clientName: clients.name,
      showroomName: clients.showroomName,
      plateNumber: workOrders.plateNumber,
      vehicleInfo: workOrders.vehicleInfo,
    })
    .from(expenses)
    .leftJoin(branches, eq(expenses.branchId, branches.id))
    .leftJoin(users, eq(expenses.createdBy, users.id))
    .leftJoin(workOrders, eq(expenses.workOrderId, workOrders.id))
    .leftJoin(clients, eq(workOrders.clientId, clients.id))
    .where(eq(expenses.id, id))
    .limit(1);

  if (!row) return null;

  return {
    id: row.expense.id,
    branchId: row.expense.branchId,
    branchName: row.branchName,
    createdBy: row.expense.createdBy,
    createdByName: row.createdByName,
    workOrderId: row.expense.workOrderId,
    closingId: row.expense.closingId,
    type: row.expense.type,
    title: row.expense.title,
    amount: Number(row.expense.amount),
    notes: row.expense.notes,
    category: row.expense.category,
    transactionDate: row.transactionDate,
    receiptKey: row.expense.receiptKey,
    clientName: row.clientName,
    showroomName: row.showroomName,
    plateNumber: row.plateNumber,
    vehicleInfo: row.vehicleInfo,
    createdAt: row.expense.createdAt,
  };
}

export async function updateExpense(
  db: AppDb,
  params: {
    id: number;
    userId: number;
    canViewAll: boolean;
    userBranchIds: number[];
    body: ExpenseUpdateInput;
  },
) {
  const { id, userId, canViewAll, userBranchIds, body } = params;
  const result = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: expenses.id,
        branchId: expenses.branchId,
        workOrderId: expenses.workOrderId,
        closingId: expenses.closingId,
        type: expenses.type,
        title: expenses.title,
        amount: expenses.amount,
        notes: expenses.notes,
        category: expenses.category,
        receiptKey: expenses.receiptKey,
        currentDate: expenseDate,
      })
      .from(expenses)
      .where(eq(expenses.id, id))
      .limit(1)
      .for("update");

    if (!locked) return { status: "not_found" as const };

    if (!canViewAll && !userBranchIds.includes(locked.branchId)) {
      return { status: "forbidden" as const };
    }

    if (body.branchId !== undefined) {
      if (!canViewAll && !userBranchIds.includes(body.branchId)) {
        return { status: "forbidden" as const };
      }
      const [targetBranch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.id, body.branchId))
        .limit(1);
      if (!targetBranch) {
        return { status: "invalid_branch" as const };
      }
    }

    if (locked.workOrderId !== null) {
      return { status: "work_order_linked" as const };
    }

    if (locked.closingId !== null) {
      return { status: "closed" as const };
    }

    const [currentPeriodClosed] = await tx
      .select({ id: monthlyClosings.id })
      .from(monthlyClosings)
      .where(
        and(
          eq(monthlyClosings.branchId, locked.branchId),
          eq(monthlyClosings.period, locked.currentDate.slice(0, 7)),
        ),
      )
      .limit(1);
    if (currentPeriodClosed) {
      return { status: "closed" as const };
    }

    const nextBranchId = body.branchId ?? locked.branchId;
    const nextTitle = body.title ?? locked.title;
    const nextAmount = body.amount ?? Number(locked.amount);
    const nextNotes =
      body.notes === undefined
        ? locked.notes
        : body.notes?.trim()
          ? body.notes.trim()
          : null;
    const nextCategory =
      locked.type === "INCOME"
        ? null
        : body.category === undefined
          ? locked.category
          : body.category?.trim()
            ? body.category.trim()
            : null;
    const nextDate = body.transactionDate ?? locked.currentDate;

    if (
      nextBranchId !== locked.branchId ||
      nextDate.slice(0, 7) !== locked.currentDate.slice(0, 7)
    ) {
      const [targetClosed] = await tx
        .select({ id: monthlyClosings.id })
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.branchId, nextBranchId),
            eq(monthlyClosings.period, nextDate.slice(0, 7)),
          ),
        )
        .limit(1);
      if (targetClosed) {
        return { status: "target_period_closed" as const };
      }
    }

    await tx
      .update(expenses)
      .set({
        branchId: nextBranchId,
        title: nextTitle,
        amount: nextAmount,
        notes: nextNotes,
        category: nextCategory,
        transactionDate: nextDate,
      })
      .where(eq(expenses.id, id));

    await tx.insert(auditLogs).values({
      userId,
      action: "UPDATE",
      entity: "expenses",
      entityId: id,
      payload: JSON.stringify({
        before: {
          branchId: locked.branchId,
          title: locked.title,
          amount: Number(locked.amount),
          notes: locked.notes,
          category: locked.category,
          transactionDate: locked.currentDate,
        },
        after: {
          branchId: nextBranchId,
          title: nextTitle,
          amount: nextAmount,
          notes: nextNotes,
          category: nextCategory,
          transactionDate: nextDate,
        },
      }),
    });

    return { status: "ok" as const };
  });

  if (result.status !== "ok") return result;
  const detail = await getExpenseById(db, id);
  return { status: "ok" as const, data: detail! };
}

export async function deleteExpense(
  db: AppDb,
  params: {
    id: number;
    userId: number;
    canViewAll: boolean;
    userBranchIds: number[];
  },
) {
  const { id, userId, canViewAll, userBranchIds } = params;
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: expenses.id,
        branchId: expenses.branchId,
        workOrderId: expenses.workOrderId,
        closingId: expenses.closingId,
        type: expenses.type,
        title: expenses.title,
        amount: expenses.amount,
        notes: expenses.notes,
        category: expenses.category,
        receiptKey: expenses.receiptKey,
        currentDate: expenseDate,
      })
      .from(expenses)
      .where(eq(expenses.id, id))
      .limit(1)
      .for("update");

    if (!locked) return { status: "not_found" as const };

    if (!canViewAll && !userBranchIds.includes(locked.branchId)) {
      return { status: "forbidden" as const };
    }

    if (locked.workOrderId !== null) {
      return { status: "work_order_linked" as const };
    }

    if (locked.closingId !== null) {
      return { status: "closed" as const };
    }

    const [currentPeriodClosed] = await tx
      .select({ id: monthlyClosings.id })
      .from(monthlyClosings)
      .where(
        and(
          eq(monthlyClosings.branchId, locked.branchId),
          eq(monthlyClosings.period, locked.currentDate.slice(0, 7)),
        ),
      )
      .limit(1);
    if (currentPeriodClosed) {
      return { status: "closed" as const };
    }

    await tx.delete(expenses).where(eq(expenses.id, id));

    await tx.insert(auditLogs).values({
      userId,
      action: "DELETE",
      entity: "expenses",
      entityId: id,
      payload: JSON.stringify({
        branchId: locked.branchId,
        type: locked.type,
        title: locked.title,
        amount: Number(locked.amount),
        notes: locked.notes,
        category: locked.category,
        transactionDate: locked.currentDate,
        receiptKey: locked.receiptKey,
      }),
    });

    return { status: "ok" as const, receiptKey: locked.receiptKey };
  });
}
