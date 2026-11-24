import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  like,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { drizzle } from "drizzle-orm/d1";
import {
  buildPaginatedResponse,
  type ReceivableGroup,
  type ReceivablesPage,
} from "@bengkel/shared";
import {
  clients,
  auditLogs,
  expenses,
  users,
  userBranches,
  workOrderPhotos,
  workOrders,
} from "../db/schema";
import { logAudit } from "../lib/audit";
import {
  jakartaTodayDate,
  wibDateEndExclusiveUtc,
  wibDateStartUtc,
} from "../lib/jakarta-date";
import { buildPhotoKey, type StorageProvider } from "../lib/storage";
import { getBasePrice } from "./settings-service";

export type WorkOrderCreateInput = {
  branchId: number;
  clientId: number;
  plateNumber?: string | null;
  vehicleInfo?: string | null;
  description?: string | null;
  totalAmount?: number;
  assignedTo?: number | null;
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
};

export type WorkOrderCreateFiles = {
  before?: File;
  after?: File;
};

export type WorkOrderCreateContext = {
  userId: number;
  canAssign: boolean;
  canViewPrice: boolean;
  canEditPrice: boolean;
  requestKey?: string;
  requestHash?: string;
};

export async function countMyCompletedThisMonth(
  db: DrizzleD1Database,
  userId: number,
  canViewAllBranches: boolean,
  branchIds: number[],
  branchId?: number,
) {
  if (!canViewAllBranches && branchIds.length === 0) return { count: 0 };
  const today = jakartaTodayDate();
  const startDate = `${today.slice(0, 7)}-01`;
  const conditions = [
    eq(workOrders.assignedTo, userId),
    eq(workOrders.workStatus, "DONE"),
    gte(workOrders.completedAt, wibDateStartUtc(startDate)),
    lt(workOrders.completedAt, wibDateEndExclusiveUtc(today)),
  ];
  if (!canViewAllBranches)
    conditions.push(inArray(workOrders.branchId, branchIds));
  if (branchId) conditions.push(eq(workOrders.branchId, branchId));
  const [summary] = await db
    .select({ count: count() })
    .from(workOrders)
    .where(and(...conditions));
  return { count: summary.count };
}

export async function receivablesSummary(
  db: DrizzleD1Database,
  params: {
    branchId?: number;
    branchIds: number[];
    canViewAll: boolean;
    canViewPrice: boolean;
  },
) {
  if (!params.canViewAll && params.branchIds.length === 0)
    return { count: 0, total: params.canViewPrice ? 0 : null };
  const conditions = [
    eq(workOrders.workStatus, "DONE"),
    inArray(workOrders.paymentStatus, ["HUTANG", "NA"]),
  ];
  if (!params.canViewAll)
    conditions.push(inArray(workOrders.branchId, params.branchIds));
  if (params.branchId)
    conditions.push(eq(workOrders.branchId, params.branchId));
  const [summary] = await db
    .select({
      count: count(),
      total: sql<number>`coalesce(sum(${workOrders.totalAmount}), 0)`,
    })
    .from(workOrders)
    .where(and(...conditions));
  return {
    count: summary.count,
    total: params.canViewPrice ? summary.total : null,
  };
}

export async function listReceivables(
  db: DrizzleD1Database,
  params: {
    branchId?: number;
    branchIds: number[];
    canViewAll: boolean;
    canViewPrice: boolean;
    cursor?: string;
    limit: number;
  },
): Promise<ReceivablesPage> {
  if (!params.canViewAll && params.branchIds.length === 0)
    return { data: [], nextCursor: null, hasMore: false };
  const scope = [
    eq(workOrders.workStatus, "DONE"),
    inArray(workOrders.paymentStatus, ["HUTANG", "NA"]),
  ];
  if (!params.canViewAll)
    scope.push(inArray(workOrders.branchId, params.branchIds));
  if (params.branchId) scope.push(eq(workOrders.branchId, params.branchId));
  const scoped = db
    .select({
      id: workOrders.id,
      clientId: workOrders.clientId,
      clientName: clients.name,
      showroomName: clients.showroomName,
      plateNumber: workOrders.plateNumber,
      vehicleInfo: workOrders.vehicleInfo,
      paymentStatus: workOrders.paymentStatus,
      closingId: workOrders.closingId,
      completedAt: workOrders.completedAt,
      totalAmount: workOrders.totalAmount,
      groupKey: sql<number>`coalesce(${workOrders.clientId}, 0)`.as("group_key"),
      groupCount:
        sql<number>`count(*) over (partition by coalesce(${workOrders.clientId}, 0))`.as(
          "group_count",
        ),
      groupTotal:
        sql<number>`coalesce(sum(${workOrders.totalAmount}) over (partition by coalesce(${workOrders.clientId}, 0)), 0)`.as(
          "group_total",
        ),
    })
    .from(workOrders)
    .leftJoin(clients, eq(workOrders.clientId, clients.id))
    .where(and(...scope))
    .as("scoped_receivables");
  let cursorCondition;
  if (params.cursor) {
    const [clientKey, id] = params.cursor.split(":").map(Number);
    cursorCondition = or(
      gt(scoped.groupKey, clientKey),
      and(eq(scoped.groupKey, clientKey), lt(scoped.id, id)),
    );
  }
  const rows = await db
    .select()
    .from(scoped)
    .where(cursorCondition)
    .orderBy(asc(scoped.groupKey), desc(scoped.id))
    .limit(params.limit + 1);
  const hasMore = rows.length > params.limit;
  const page = rows.slice(0, params.limit);
  if (!page.length) return { data: [], nextCursor: null, hasMore: false };
  const groups = new Map<number, ReceivableGroup>();
  for (const row of page) {
    let group = groups.get(row.groupKey);
    if (!group) {
      group = {
        clientId: row.clientId,
        clientName: row.clientName,
        showroomName: row.showroomName,
        count: row.groupCount,
        total: params.canViewPrice ? row.groupTotal : null,
        workOrders: [],
      };
      groups.set(row.groupKey, group);
    }
    group.workOrders.push({
      id: row.id,
      clientId: row.clientId,
      clientName: row.clientName,
      showroomName: row.showroomName,
      plateNumber: row.plateNumber,
      vehicleInfo: row.vehicleInfo,
      paymentStatus: row.paymentStatus as "NA" | "HUTANG",
      closingId: row.closingId,
      completedAt: row.completedAt,
      totalAmount: params.canViewPrice ? row.totalAmount : null,
    });
  }
  const last = page[page.length - 1];
  return {
    data: [...groups.values()],
    nextCursor: hasMore ? `${last.groupKey}:${last.id}` : null,
    hasMore,
  };
}

export async function listWorkOrders(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    canViewPrice: boolean;
    canViewTeam: boolean;
    userId: number;
    id?: number;
    cursor?: number;
    limit: number;
    branchId?: number;
    clientId?: number;
    workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
    receivable?: boolean;
    assignedToId?: number;
    startDate?: string;
    endDate?: string;
    q?: string;
  },
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { data: [], nextCursor: null, hasMore: false };
  }

  const conditions = [];
  if (params.id) conditions.push(eq(workOrders.id, params.id));
  if (!params.canViewAll) {
    conditions.push(inArray(workOrders.branchId, params.userBranchIds));
  }
  if (!params.canViewTeam) {
    conditions.push(
      or(
        eq(workOrders.assignedTo, params.userId),
        eq(workOrders.createdBy, params.userId),
      )!,
    );
  }
  if (params.branchId)
    conditions.push(eq(workOrders.branchId, params.branchId));
  if (params.clientId)
    conditions.push(eq(workOrders.clientId, params.clientId));
  if (params.startDate?.trim()) {
    conditions.push(
      gte(workOrders.createdAt, `${params.startDate.trim()} 00:00:00`),
    );
  }
  if (params.endDate?.trim()) {
    conditions.push(
      lte(workOrders.createdAt, `${params.endDate.trim()} 23:59:59`),
    );
  }
  if (params.workStatus) {
    conditions.push(eq(workOrders.workStatus, params.workStatus));
  }
  if (params.paymentStatus) {
    conditions.push(eq(workOrders.paymentStatus, params.paymentStatus));
  }
  if (params.receivable) {
    conditions.push(eq(workOrders.workStatus, "DONE"));
    conditions.push(inArray(workOrders.paymentStatus, ["HUTANG", "NA"]));
  }
  if (params.assignedToId) {
    conditions.push(eq(workOrders.assignedTo, params.assignedToId));
  }
  if (params.q?.trim()) {
    const pattern = `%${params.q.trim()}%`;
    conditions.push(
      or(
        like(workOrders.plateNumber, pattern),
        like(workOrders.vehicleInfo, pattern),
        like(clients.name, pattern),
        like(clients.showroomName, pattern),
        like(users.name, pattern),
      ),
    );
  }
  if (params.cursor) conditions.push(lt(workOrders.id, params.cursor));

  const rows = await db
    .select({
      wo: workOrders,
      clientName: clients.name,
      showroomName: clients.showroomName,
      assignedToName: users.name,
    })
    .from(workOrders)
    .leftJoin(clients, eq(workOrders.clientId, clients.id))
    .leftJoin(users, eq(workOrders.assignedTo, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(workOrders.id))
    .limit(params.limit + 1);

  const ids = rows.map((r) => r.wo.id);
  const photoCounts = ids.length
    ? await db
        .select({
          workOrderId: workOrderPhotos.workOrderId,
          type: workOrderPhotos.type,
          total: count(),
        })
        .from(workOrderPhotos)
        .where(inArray(workOrderPhotos.workOrderId, ids))
        .groupBy(workOrderPhotos.workOrderId, workOrderPhotos.type)
    : [];

  const mapped = rows.map((r) => ({
    id: r.wo.id,
    branchId: r.wo.branchId,
    clientId: r.wo.clientId,
    clientName: r.clientName,
    showroomName: r.showroomName,
    assignedTo: r.wo.assignedTo,
    assignedToName: r.assignedToName,
    createdBy: r.wo.createdBy,
    closingId: r.wo.closingId,
    plateNumber: r.wo.plateNumber,
    vehicleInfo: r.wo.vehicleInfo,
    description: r.wo.description,
    totalAmount: params.canViewPrice ? r.wo.totalAmount : null,
    paymentStatus: r.wo.paymentStatus,
    workStatus: r.wo.workStatus,
    rejectReason: r.wo.rejectReason,
    completedAt: r.wo.completedAt,
    createdAt: r.wo.createdAt,
    updatedAt: r.wo.updatedAt,
    beforePhotoCount:
      photoCounts.find((p) => p.workOrderId === r.wo.id && p.type === "BEFORE")
        ?.total ?? 0,
    afterPhotoCount:
      photoCounts.find((p) => p.workOrderId === r.wo.id && p.type === "AFTER")
        ?.total ?? 0,
  }));

  return buildPaginatedResponse(mapped, params.limit);
}

export async function createWorkOrder(
  db: DrizzleD1Database,
  storage: StorageProvider,
  input: WorkOrderCreateInput,
  files: WorkOrderCreateFiles | undefined,
  ctx: WorkOrderCreateContext,
) {
  const assignedTo = input.assignedTo ?? ctx.userId;
  const isSelfReport = assignedTo === ctx.userId;

  if (!isSelfReport && !ctx.canAssign) {
    return { forbidden: true as const, data: null };
  }

  // Self-report = direct work report: it is DONE on creation and REQUIRES an
  // after photo. Assigned work starts as PENDING until the assignee accepts.
  if (isSelfReport && !files?.after) {
    return { missingAfterPhoto: true as const, data: null };
  }

  const findExisting = async () => {
    if (!ctx.requestKey) return undefined;
    const [row] = await db
      .select()
      .from(workOrders)
      .where(
        and(
          eq(workOrders.createdBy, ctx.userId),
          eq(workOrders.requestKey, ctx.requestKey),
        ),
      )
      .limit(1);
    return row;
  };
  const existing = await findExisting();
  if (existing)
    return existing.requestHash === ctx.requestHash
      ? { data: existing, replayed: true as const }
      : { requestConflict: true as const, data: null };

  // Price: users without wo-view_price never send prices — fill from CMS
  // base_price (branch override aware). Stored as a plain number snapshot.
  const basePrice = await getBasePrice(db, input.branchId);
  const totalAmount =
    ctx.canViewPrice && ctx.canEditPrice && input.totalAmount !== undefined
      ? input.totalAmount
      : basePrice;

  const insert = db
    .insert(workOrders)
    .values({
      branchId: input.branchId,
      clientId: input.clientId,
      createdBy: ctx.userId,
      requestKey: ctx.requestKey ?? null,
      requestHash: ctx.requestHash ?? null,
      assignedTo,
      plateNumber: input.plateNumber ?? null,
      vehicleInfo: input.vehicleInfo ?? null,
      description: input.description ?? null,
      totalAmount,
      paymentStatus: isSelfReport ? (input.paymentStatus ?? "NA") : "NA",
      workStatus: isSelfReport ? "DONE" : "PENDING",
      completedAt: isSelfReport ? sql`CURRENT_TIMESTAMP` : null,
    })
    .returning();

  const staged: {
    type: "BEFORE" | "AFTER";
    key: string;
    mimeType: string;
    sizeBytes: number;
  }[] = [];
  try {
    for (const [type, file] of [
      ["BEFORE", files?.before],
      ["AFTER", files?.after],
    ] as const) {
      if (!file) continue;
      const mimeType = file.type || "image/jpeg";
      const key = buildPhotoKey(0, type, mimeType);
      // Record the key before upload so a failed upload is also cleaned up.
      staged.push({ type, key, mimeType, sizeBytes: file.size });
      await storage.put(key, await file.arrayBuffer(), mimeType);
    }
  } catch (error) {
    await Promise.allSettled(staged.map(({ key }) => storage.delete(key)));
    throw error;
  }

  const auditPayload = JSON.stringify({
    branchId: input.branchId,
    clientId: input.clientId,
    plateNumber: input.plateNumber ?? null,
    assignedTo,
    workStatus: isSelfReport ? "DONE" : "PENDING",
    totalAmount,
    paymentStatus: isSelfReport ? (input.paymentStatus ?? "NA") : "NA",
  });
  // Resolve the WO by the first photo key after the first metadata insert,
  // because later inserts change SQLite's last_insert_rowid().
  const audit = (workOrderId: ReturnType<typeof sql>) =>
    db.insert(auditLogs).values({
      userId: ctx.userId,
      action: "CREATE",
      entity: "work_orders",
      entityId: workOrderId,
      payload: auditPayload,
    });
  const completionGuard = () =>
    db.insert(auditLogs).values({
      userId: ctx.userId,
      action: sql`CASE WHEN NOT EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ${input.branchId} AND period = strftime('%Y-%m', 'now', '+7 hours')) THEN 'CREATE_GUARD' ELSE NULL END`,
      entity: "work_orders",
      payload: auditPayload,
    });
  let created: typeof workOrders.$inferSelect;
  try {
    if (staged.length) {
      const first = staged[0];
      const firstPhoto = db.insert(workOrderPhotos).values({
        workOrderId: sql`last_insert_rowid()`,
        type: first.type,
        storageKey: first.key,
        mimeType: first.mimeType,
        sizeBytes: first.sizeBytes,
        uploadedBy: ctx.userId,
      });
      const woId = sql`(SELECT work_order_id FROM work_order_photos WHERE storage_key = ${staged[0].key} LIMIT 1)`;
      const second = staged[1];
      const secondPhoto =
        second &&
        db.insert(workOrderPhotos).values({
          workOrderId: woId,
          type: second.type,
          storageKey: second.key,
          mimeType: second.mimeType,
          sizeBytes: second.sizeBytes,
          uploadedBy: ctx.userId,
        });
      if (isSelfReport && input.paymentStatus === "LUNAS") {
        const income = db.insert(expenses).values({
          branchId: input.branchId,
          createdBy: ctx.userId,
          workOrderId: woId,
          type: "INCOME",
          title: input.plateNumber
            ? sql`'Pembayaran WO #' || ${woId} || ' (' || ${input.plateNumber} || ')'`
            : sql`'Pembayaran WO #' || ${woId}`,
          amount: totalAmount,
          transactionDate: sql`(SELECT date(completed_at, '+7 hours') FROM work_orders WHERE id = ${woId})`,
        });
        [created] = secondPhoto
          ? (
              await db.batch([
                completionGuard(),
                insert,
                firstPhoto,
                secondPhoto,
                income,
                audit(woId),
              ])
            )[1]
          : (
              await db.batch([
                completionGuard(),
                insert,
                firstPhoto,
                income,
                audit(woId),
              ])
            )[1];
      } else {
        [created] = isSelfReport
          ? secondPhoto
            ? (
                await db.batch([
                  completionGuard(),
                  insert,
                  firstPhoto,
                  secondPhoto,
                  audit(woId),
                ])
              )[1]
            : (
                await db.batch([
                  completionGuard(),
                  insert,
                  firstPhoto,
                  audit(woId),
                ])
              )[1]
          : secondPhoto
            ? (
                await db.batch([insert, firstPhoto, secondPhoto, audit(woId)])
              )[0]
            : (await db.batch([insert, firstPhoto, audit(woId)]))[0];
      }
    } else {
      [created] = (
        await db.batch([insert, audit(sql`last_insert_rowid()`)])
      )[0];
    }
  } catch (error) {
    // A batch response can be lost after commit. Only delete staged objects
    // once a fresh query confirms no committed photo references them.
    try {
      for (const photo of staged) {
        const [linked] = await db
          .select({ id: workOrderPhotos.id })
          .from(workOrderPhotos)
          .where(eq(workOrderPhotos.storageKey, photo.key))
          .limit(1);
        if (!linked) await storage.delete(photo.key);
      }
      const replay = await findExisting();
      if (replay)
        return replay.requestHash === ctx.requestHash
          ? { data: replay, replayed: true as const }
          : { requestConflict: true as const, data: null };
    } catch {
      // Keep staged objects if the database or storage cannot be reached.
    }
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return { closed: true as const, data: null };
    throw error;
  }

  return {
    forbidden: false as const,
    missingAfterPhoto: false as const,
    data: created,
  };
}

export async function updateWorkOrder(
  rawDb: D1Database,
  id: number,
  userId: number,
  canViewPrice: boolean,
  body: {
    plateNumber?: string | null;
    vehicleInfo?: string | null;
    description?: string | null;
    totalAmount?: number;
    workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  },
  expected: {
    workStatus: string;
    assignedTo: number | null;
    createdBy: number;
    paymentStatus: string;
  },
) {
  const db = drizzle(rawDb);
  // Marking DONE requires at least one AFTER photo.
  if (body.workStatus === "DONE") {
    const hasAfter = await hasPhoto(db, id, "AFTER");
    if (!hasAfter) return { missingAfterPhoto: true as const, data: null };
  }

  const [existing] = await db
    .select({ completedAt: workOrders.completedAt })
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!existing) return { notFound: true as const, data: null };

  const financialChange =
    body.paymentStatus !== undefined || body.totalAmount !== undefined;
  // A closed WO can have a later, still-open payment corrected without changing
  // any of the work or the immutable closing snapshot.
  const paymentOnly = body.paymentStatus !== undefined && Object.keys(body).every((key) => key === "paymentStatus");
  const now = new Date().toISOString();
  const assignments: string[] = ["updated_at = ?"];
  const values: (string | number | null)[] = [now];
  const fields = [
    ["plate_number", body.plateNumber],
    ["vehicle_info", body.vehicleInfo],
    ["description", body.description],
    ["total_amount", body.totalAmount],
    ["work_status", body.workStatus],
    ["payment_status", body.paymentStatus],
  ] as const;
  for (const [column, value] of fields)
    if (value !== undefined) {
      assignments.push(`${column} = ?`);
      values.push(value);
    }
  if (body.workStatus === "DONE") {
    assignments.push("completed_at = coalesce(completed_at, CURRENT_TIMESTAMP)");
  } else if (body.workStatus) assignments.push("completed_at = NULL");

  const guard = rawDb
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
    SELECT ?, CASE WHEN EXISTS (SELECT 1 FROM work_orders w WHERE w.id = ? AND (w.closing_id IS NULL OR ? = 1)
      AND w.work_status = ? AND w.assigned_to IS ? AND w.created_by = ? AND w.payment_status = ?
      AND (coalesce(?, w.payment_status) = 'NA' OR coalesce(?, w.work_status) = 'DONE')
      AND (? = 0 OR EXISTS (SELECT 1 FROM work_order_photos p WHERE p.work_order_id = w.id AND p.type = 'AFTER'))
      AND NOT (? = 1 AND EXISTS (SELECT 1 FROM monthly_closings c WHERE c.branch_id = w.branch_id AND c.period = strftime('%Y-%m', 'now', '+7 hours')))
      AND (? = 0 OR NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME' AND e.closing_id IS NOT NULL))
      AND NOT (? = 1 AND coalesce(?, w.payment_status) = 'LUNAS'
        AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME')
        AND EXISTS (SELECT 1 FROM monthly_closings c WHERE c.branch_id = w.branch_id AND c.period = strftime('%Y-%m', 'now', '+7 hours'))))
    THEN 'UPDATE' ELSE NULL END, 'work_orders', ?, ?`,
    )
    .bind(
      userId,
      id,
      paymentOnly ? 1 : 0,
      expected.workStatus,
      expected.assignedTo,
      expected.createdBy,
      expected.paymentStatus,
      body.paymentStatus ?? null,
      body.workStatus ?? null,
      body.workStatus === "DONE" ? 1 : 0,
      body.workStatus === "DONE" ? 1 : 0,
      financialChange ? 1 : 0,
      financialChange ? 1 : 0,
      body.paymentStatus ?? null,
      id,
      JSON.stringify(body),
    );
  const statements = [
    guard,
    rawDb
      .prepare(`UPDATE work_orders SET ${assignments.join(", ")} WHERE id = ?`)
      .bind(...values, id),
  ];
  if (financialChange) {
    statements.push(
      rawDb
        .prepare(
          `DELETE FROM expenses WHERE work_order_id = ? AND type = 'INCOME' AND closing_id IS NULL
      AND (SELECT payment_status FROM work_orders WHERE id = ?) <> 'LUNAS'`,
        )
        .bind(id, id),
    );
    statements.push(
      rawDb
        .prepare(
          `UPDATE expenses SET amount = (SELECT total_amount FROM work_orders WHERE id = ?),
      title = (SELECT CASE WHEN plate_number IS NOT NULL AND plate_number <> '' THEN 'Pembayaran WO #' || id || ' (' || plate_number || ')' ELSE 'Pembayaran WO #' || id END FROM work_orders WHERE id = ?)
      WHERE work_order_id = ? AND type = 'INCOME' AND closing_id IS NULL`,
        )
        .bind(id, id, id),
    );
    statements.push(
      rawDb
        .prepare(
          `INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date)
      SELECT branch_id, ?, id, 'INCOME', CASE WHEN plate_number IS NOT NULL AND plate_number <> '' THEN 'Pembayaran WO #' || id || ' (' || plate_number || ')' ELSE 'Pembayaran WO #' || id END, total_amount, CASE WHEN ? = 1 THEN date(completed_at, '+7 hours') ELSE date('now', '+7 hours') END FROM work_orders w
      WHERE id = ? AND payment_status = 'LUNAS' AND NOT EXISTS (SELECT 1 FROM expenses WHERE work_order_id = w.id AND type = 'INCOME')`,
        )
        .bind(userId, body.workStatus === "DONE" ? 1 : 0, id),
    );
  }
  try {
    await rawDb.batch(statements);
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return { conflict: true as const, data: null };
    throw error;
  }
  const [updated] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);

  return {
    notFound: false as const,
    missingAfterPhoto: false as const,
    data: {
      ...updated,
      totalAmount: canViewPrice ? updated.totalAmount : null,
    },
  };
}

export async function reassignWorkOrder(
  db: DrizzleD1Database,
  id: number,
  assignedTo: number,
  ctx: { userId: number; branchIds: number[]; canViewAll: boolean },
) {
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!wo) return { status: "not_found" as const };
  if (!ctx.canViewAll && !ctx.branchIds.includes(wo.branchId))
    return { status: "forbidden" as const };
  if (wo.workStatus !== "REJECTED" || wo.closingId !== null)
    return { status: "invalid_state" as const };
  if (wo.assignedTo === assignedTo) return { status: "same_assignee" as const };

  const [member] = await db
    .select({ id: users.id })
    .from(userBranches)
    .innerJoin(users, eq(userBranches.userId, users.id))
    .where(
      and(
        eq(userBranches.branchId, wo.branchId),
        eq(users.id, assignedTo),
        eq(users.isActive, true),
      ),
    )
    .limit(1);
  if (!member) return { status: "invalid_assignee" as const };

  const [updated] = await db
    .update(workOrders)
    .set({
      assignedTo,
      workStatus: "PENDING",
      rejectReason: null,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(workOrders.id, id),
        eq(workOrders.workStatus, "REJECTED"),
        isNull(workOrders.closingId),
        wo.assignedTo === null
          ? isNull(workOrders.assignedTo)
          : eq(workOrders.assignedTo, wo.assignedTo),
      ),
    )
    .returning({ id: workOrders.id });
  if (!updated) return { status: "invalid_state" as const };

  await logAudit(db, {
    userId: ctx.userId,
    action: "REASSIGN",
    entity: "work_orders",
    entityId: id,
    payload: {
      previousAssignedTo: wo.assignedTo,
      assignedTo,
      rejectReason: wo.rejectReason,
      workStatus: "PENDING",
    },
  });
  return { status: "ok" as const };
}

export async function acceptWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number,
) {
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);

  if (!wo) return { status: "not_found" as const };
  if (wo.assignedTo !== userId) return { status: "forbidden" as const };
  if (wo.workStatus !== "PENDING") return { status: "invalid_state" as const };

  const [updated] = await db
    .update(workOrders)
    .set({ workStatus: "DOING", updatedAt: new Date().toISOString() })
    .where(
      and(
        eq(workOrders.id, id),
        eq(workOrders.workStatus, "PENDING"),
        eq(workOrders.assignedTo, userId),
        isNull(workOrders.closingId),
      ),
    )
    .returning();
  if (!updated) return { status: "invalid_state" as const };

  await logAudit(db, {
    userId,
    action: "UPDATE",
    entity: "work_orders",
    entityId: id,
    payload: { workStatus: "DOING", acceptedBy: userId },
  });

  return { status: "ok" as const, data: updated };
}

export async function rejectWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number,
  reason: string,
) {
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);

  if (!wo) return { status: "not_found" as const };
  if (wo.assignedTo !== userId) return { status: "forbidden" as const };
  if (wo.workStatus !== "PENDING") return { status: "invalid_state" as const };

  const [updated] = await db
    .update(workOrders)
    .set({
      workStatus: "REJECTED",
      rejectReason: reason,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(workOrders.id, id),
        eq(workOrders.workStatus, "PENDING"),
        eq(workOrders.assignedTo, userId),
        isNull(workOrders.closingId),
      ),
    )
    .returning();
  if (!updated) return { status: "invalid_state" as const };

  await logAudit(db, {
    userId,
    action: "UPDATE",
    entity: "work_orders",
    entityId: id,
    payload: { workStatus: "REJECTED", rejectReason: reason },
  });

  return { status: "ok" as const, data: updated };
}

export async function addWorkOrderPhoto(
  db: DrizzleD1Database,
  storage: StorageProvider,
  id: number,
  userId: number,
  type: "BEFORE" | "AFTER",
  file: File,
  canManage = false,
) {
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);

  if (!wo) return { status: "not_found" as const };
  if (!canManage && wo.assignedTo !== userId && wo.createdBy !== userId) {
    return { status: "forbidden" as const };
  }
  if (wo.workStatus === "DONE" || wo.closingId !== null)
    return { status: "invalid_state" as const };

  const photo = await savePhoto(db, storage, id, type, file, userId);
  return { status: "ok" as const, data: photo };
}

export async function listWorkOrderPhotos(db: DrizzleD1Database, id: number) {
  return db
    .select({
      id: workOrderPhotos.id,
      type: workOrderPhotos.type,
      storageKey: workOrderPhotos.storageKey,
      mimeType: workOrderPhotos.mimeType,
      createdAt: workOrderPhotos.createdAt,
    })
    .from(workOrderPhotos)
    .where(eq(workOrderPhotos.workOrderId, id))
    .orderBy(desc(workOrderPhotos.id));
}

export async function deleteWorkOrder(
  db: DrizzleD1Database,
  storage: StorageProvider,
  id: number,
  userId: number,
) {
  const photos = await db
    .select({ storageKey: workOrderPhotos.storageKey })
    .from(workOrderPhotos)
    .where(eq(workOrderPhotos.workOrderId, id));

  const [deleted] = await db
    .delete(workOrders)
    .where(and(eq(workOrders.id, id), isNull(workOrders.closingId)))
    .returning();

  if (!deleted) return null;

  // Best-effort blob cleanup; WO rows cascade-delete photo metadata.
  await Promise.all(photos.map((p) => storage.delete(p.storageKey)));

  await logAudit(db, {
    userId,
    action: "DELETE",
    entity: "work_orders",
    entityId: id,
  });

  return deleted;
}

async function hasPhoto(
  db: DrizzleD1Database,
  workOrderId: number,
  type: "BEFORE" | "AFTER",
) {
  const [row] = await db
    .select({ total: count() })
    .from(workOrderPhotos)
    .where(
      and(
        eq(workOrderPhotos.workOrderId, workOrderId),
        eq(workOrderPhotos.type, type),
      ),
    );
  return (row?.total ?? 0) > 0;
}

async function savePhoto(
  db: DrizzleD1Database,
  storage: StorageProvider,
  workOrderId: number,
  type: "BEFORE" | "AFTER",
  file: File,
  userId: number,
) {
  const mimeType = file.type || "image/jpeg";
  const key = buildPhotoKey(workOrderId, type, mimeType);
  await storage.put(key, await file.arrayBuffer(), mimeType);

  const [photo] = await db
    .insert(workOrderPhotos)
    .values({
      workOrderId,
      type,
      storageKey: key,
      mimeType,
      sizeBytes: file.size,
      uploadedBy: userId,
    })
    .returning();

  return photo;
}

export async function bulkUpdatePayment(
  db: D1Database,
  ids: number[],
  paymentStatus: "HUTANG" | "LUNAS",
  userId: number,
  allBranches: boolean,
  branches: string,
  idJson: string,
  branchId: number,
) {
  // The first statement enforces eligibility within the same D1 batch transaction.
  // A NOT NULL violation rolls back the entire batch if any item is ineligible.
  const guard = db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity, payload)
    SELECT ?, CASE WHEN (SELECT count(*) FROM work_orders w
      WHERE w.id IN (SELECT value FROM json_each(?)) AND w.work_status = 'DONE' AND w.branch_id = ?
      AND w.closing_id IS NULL AND (? = 1 OR w.branch_id IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME' AND e.closing_id IS NOT NULL)
      AND NOT (? = 'LUNAS' AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME')
        AND EXISTS (SELECT 1 FROM monthly_closings c WHERE c.branch_id = w.branch_id AND c.period = strftime('%Y-%m', 'now', '+7 hours')))) = ?
      THEN 'BULK_PAYMENT' ELSE NULL END, 'work_orders', ?`,
    )
    .bind(
      userId,
      idJson,
      branchId,
      allBranches ? 1 : 0,
      branches,
      paymentStatus,
      ids.length,
      JSON.stringify({ ids, paymentStatus }),
    );
  const statements = [
    guard,
    db
      .prepare(
        "UPDATE work_orders SET payment_status = ?, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))",
      )
      .bind(paymentStatus, new Date().toISOString(), idJson),
  ];
  if (paymentStatus === "HUTANG") {
    statements.push(
      db
        .prepare(
          "DELETE FROM expenses WHERE type = 'INCOME' AND work_order_id IN (SELECT value FROM json_each(?))",
        )
        .bind(idJson),
    );
  } else {
    statements.push(
      db
        .prepare(
          `UPDATE expenses SET amount = (SELECT total_amount FROM work_orders WHERE id = expenses.work_order_id),
      title = (SELECT CASE WHEN plate_number IS NOT NULL AND plate_number <> '' THEN 'Pembayaran WO #' || id || ' (' || plate_number || ')' ELSE 'Pembayaran WO #' || id END FROM work_orders WHERE id = expenses.work_order_id)
      WHERE type = 'INCOME' AND work_order_id IN (SELECT value FROM json_each(?))`,
        )
        .bind(idJson),
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date)
      SELECT w.branch_id, ?, w.id, 'INCOME', CASE WHEN w.plate_number IS NOT NULL AND w.plate_number <> '' THEN 'Pembayaran WO #' || w.id || ' (' || w.plate_number || ')' ELSE 'Pembayaran WO #' || w.id END, w.total_amount, date('now', '+7 hours')
      FROM work_orders w WHERE w.id IN (SELECT value FROM json_each(?))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME')`,
        )
        .bind(userId, idJson),
    );
  }
  statements.push(
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
    SELECT ?, 'UPDATE', 'work_orders', id, ? FROM work_orders WHERE id IN (SELECT value FROM json_each(?))`,
      )
      .bind(userId, JSON.stringify({ paymentStatus }), idJson),
  );
  try {
    await db.batch(statements);
  } catch (error) {
    if (
      String(error).includes("NOT NULL constraint failed: audit_logs.action")
    ) {
      return false;
    }
    throw error;
  }
  return true;
}

export async function settleWorkOrder(
  db: D1Database,
  id: number,
  userId: number,
  canViewAll: boolean,
  branchIds: number[],
) {
  const branches = JSON.stringify(branchIds);
  const guard = db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
    SELECT ?, CASE WHEN EXISTS (SELECT 1 FROM work_orders w WHERE w.id = ? AND w.work_status = 'DONE' AND w.payment_status IN ('HUTANG', 'NA')
      AND (? = 1 OR w.branch_id IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (SELECT 1 FROM monthly_closings c WHERE c.branch_id = w.branch_id AND c.period = strftime('%Y-%m', 'now', '+7 hours'))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME'))
    THEN 'SETTLE' ELSE NULL END, 'work_orders', ?, ?`,
    )
    .bind(
      userId,
      id,
      canViewAll ? 1 : 0,
      branches,
      id,
      JSON.stringify({ paymentStatus: "LUNAS" }),
    );
  try {
    await db.batch([
      guard,
      db
        .prepare(
          "UPDATE work_orders SET payment_status = 'LUNAS', updated_at = ? WHERE id = ?",
        )
        .bind(new Date().toISOString(), id),
      db
        .prepare(
          `INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date)
        SELECT branch_id, ?, id, 'INCOME', CASE WHEN plate_number IS NOT NULL AND plate_number <> '' THEN 'Pelunasan WO #' || id || ' (' || plate_number || ')' ELSE 'Pelunasan WO #' || id END, total_amount, date('now', '+7 hours') FROM work_orders WHERE id = ?`,
        )
        .bind(userId, id),
    ]);
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return false;
    throw error;
  }
  return true;
}

export async function bulkSettleWorkOrders(
  db: D1Database,
  ids: number[],
  userId: number,
  canViewAll: boolean,
  branchIds: number[],
  branchId: number,
) {
  const idsJson = JSON.stringify(ids);
  const branchesJson = JSON.stringify(branchIds);
  const guard = db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity, payload)
    SELECT ?, CASE WHEN (SELECT count(*) FROM work_orders w
      WHERE w.id IN (SELECT value FROM json_each(?)) AND w.work_status = 'DONE' AND w.payment_status IN ('HUTANG', 'NA') AND w.branch_id = ?
      AND (? = 1 OR w.branch_id IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (SELECT 1 FROM monthly_closings c WHERE c.branch_id = w.branch_id AND c.period = strftime('%Y-%m', 'now', '+7 hours'))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME')) = ?
    THEN 'BULK_SETTLE' ELSE NULL END, 'work_orders', ?`,
    )
    .bind(
      userId,
      idsJson,
      branchId,
      canViewAll ? 1 : 0,
      branchesJson,
      ids.length,
      JSON.stringify({ ids, paymentStatus: "LUNAS" }),
    );
  try {
    await db.batch([
      guard,
      db
        .prepare(
          "UPDATE work_orders SET payment_status = 'LUNAS', updated_at = ? WHERE id IN (SELECT value FROM json_each(?))",
        )
        .bind(new Date().toISOString(), idsJson),
      db
        .prepare(
          `INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date)
        SELECT branch_id, ?, id, 'INCOME', CASE WHEN plate_number IS NOT NULL AND plate_number <> '' THEN 'Pelunasan WO #' || id || ' (' || plate_number || ')' ELSE 'Pelunasan WO #' || id END, total_amount, date('now', '+7 hours')
        FROM work_orders WHERE id IN (SELECT value FROM json_each(?))`,
        )
        .bind(userId, idsJson),
      db
        .prepare(
          `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
        SELECT ?, 'SETTLE', 'work_orders', id, ? FROM work_orders WHERE id IN (SELECT value FROM json_each(?))`,
        )
        .bind(userId, JSON.stringify({ paymentStatus: "LUNAS" }), idsJson),
    ]);
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return false;
    throw error;
  }
  return true;
}
