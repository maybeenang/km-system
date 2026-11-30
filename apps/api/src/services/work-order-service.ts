import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  buildPaginatedResponse,
  type ReceivableGroup,
  type ReceivablesPage,
} from "@bengkel/shared";
import type { AppDb } from "../db/client";
import {
  clients,
  closingWorkOrderSnapshots,
  auditLogs,
  expenses,
  monthlyClosings,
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

function paymentTitle(
  prefix: "Pembayaran" | "Pelunasan",
  id: number,
  plateNumber: string | null,
) {
  return plateNumber ? `${prefix} WO #${id} (${plateNumber})` : `${prefix} WO #${id}`;
}

export async function countMyCompletedThisMonth(
  db: AppDb,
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
    .select({ count: sql<number>`count(*)::int` })
    .from(workOrders)
    .where(and(...conditions));
  return { count: Number(summary?.count ?? 0) };
}

export async function receivablesSummary(
  db: AppDb,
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
      count: sql<number>`count(*)::int`,
      total: sql<number>`coalesce(sum(${workOrders.totalAmount}), 0)::bigint`,
    })
    .from(workOrders)
    .where(and(...conditions));
  return {
    count: Number(summary?.count ?? 0),
    total: params.canViewPrice ? Number(summary?.total ?? 0) : null,
  };
}

export async function listReceivables(
  db: AppDb,
  params: {
    branchId?: number;
    branchIds: number[];
    canViewAll: boolean;
    canViewPrice: boolean;
    startDate?: string;
    endDate?: string;
    paymentStatus?: "NA" | "HUTANG";
    clientId?: number;
    q?: string;
    cursor?: string;
    limit: number;
  },
): Promise<ReceivablesPage> {
  if (!params.canViewAll && params.branchIds.length === 0)
    return { data: [], nextCursor: null, hasMore: false };
  const scope = [
    eq(workOrders.workStatus, "DONE"),
    params.paymentStatus
      ? eq(workOrders.paymentStatus, params.paymentStatus)
      : inArray(workOrders.paymentStatus, ["HUTANG", "NA"]),
  ];
  if (!params.canViewAll)
    scope.push(inArray(workOrders.branchId, params.branchIds));
  if (params.branchId) scope.push(eq(workOrders.branchId, params.branchId));
  if (params.clientId) scope.push(eq(workOrders.clientId, params.clientId));
  if (params.startDate || params.endDate) {
    const compConds = [isNotNull(workOrders.completedAt)];
    const createdConds = [isNull(workOrders.completedAt)];
    if (params.startDate) {
      const startUtc = wibDateStartUtc(params.startDate);
      compConds.push(gte(workOrders.completedAt, startUtc));
      createdConds.push(gte(workOrders.createdAt, startUtc));
    }
    if (params.endDate) {
      const endUtc = wibDateEndExclusiveUtc(params.endDate);
      compConds.push(lt(workOrders.completedAt, endUtc));
      createdConds.push(lt(workOrders.createdAt, endUtc));
    }
    scope.push(or(and(...compConds), and(...createdConds))!);
  }
  const trimmedQ = params.q?.trim();
  if (trimmedQ) {
    const pattern = `%${trimmedQ}%`;
    scope.push(
      or(
        ilike(clients.name, pattern),
        ilike(clients.showroomName, pattern),
        ilike(workOrders.plateNumber, pattern),
        ilike(workOrders.vehicleInfo, pattern),
        ilike(workOrders.description, pattern),
      )!,
    );
  }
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
      groupKey: sql<number>`coalesce(${workOrders.clientId}, 0)::int`.as(
        "group_key",
      ),
      groupCount:
        sql<number>`count(*) over (partition by coalesce(${workOrders.clientId}, 0))::int`.as(
          "group_count",
        ),
      groupTotal:
        sql<number>`coalesce(sum(${workOrders.totalAmount}) over (partition by coalesce(${workOrders.clientId}, 0)), 0)::bigint`.as(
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
        count: Number(row.groupCount),
        total: params.canViewPrice ? Number(row.groupTotal) : null,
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
      totalAmount: params.canViewPrice ? Number(row.totalAmount) : null,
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
  db: AppDb,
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
      gte(workOrders.createdAt, wibDateStartUtc(params.startDate.trim())),
    );
  }
  if (params.endDate?.trim()) {
    conditions.push(
      lt(workOrders.createdAt, wibDateEndExclusiveUtc(params.endDate.trim())),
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
        ilike(workOrders.plateNumber, pattern),
        ilike(workOrders.vehicleInfo, pattern),
        ilike(clients.name, pattern),
        ilike(clients.showroomName, pattern),
        ilike(users.name, pattern),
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
          total: sql<number>`count(*)::int`,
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
    totalAmount: params.canViewPrice ? Number(r.wo.totalAmount) : null,
    paymentStatus: r.wo.paymentStatus,
    workStatus: r.wo.workStatus,
    rejectReason: r.wo.rejectReason,
    completedAt: r.wo.completedAt,
    createdAt: r.wo.createdAt,
    updatedAt: r.wo.updatedAt,
    beforePhotoCount: Number(
      photoCounts.find((p) => p.workOrderId === r.wo.id && p.type === "BEFORE")
        ?.total ?? 0,
    ),
    afterPhotoCount: Number(
      photoCounts.find((p) => p.workOrderId === r.wo.id && p.type === "AFTER")
        ?.total ?? 0,
    ),
  }));

  return buildPaginatedResponse(mapped, params.limit);
}

export async function createWorkOrder(
  db: AppDb,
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

  const effectivePaymentStatus = isSelfReport
    ? (input.paymentStatus ?? "HUTANG")
    : "NA";
  if (
    isSelfReport &&
    effectivePaymentStatus === "LUNAS" &&
    !ctx.canAssign &&
    !files?.before
  ) {
    return { missingPaymentProof: true as const, data: null };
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
    paymentStatus: effectivePaymentStatus,
  });
  const today = jakartaTodayDate();

  try {
    const result = await db.transaction(async (tx) => {
      if (isSelfReport) {
        const [closed] = await tx
          .select({ id: monthlyClosings.id })
          .from(monthlyClosings)
          .where(
            and(
              eq(monthlyClosings.branchId, input.branchId),
              eq(monthlyClosings.period, today.slice(0, 7)),
            ),
          )
          .limit(1);
        if (closed) return { closed: true as const };
      }

      const [created] = await tx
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
          paymentStatus: effectivePaymentStatus,
          workStatus: isSelfReport ? "DONE" : "PENDING",
          completedAt: isSelfReport ? sql`now()` : null,
        })
        .returning();

      if (staged.length) {
        await tx.insert(workOrderPhotos).values(
          staged.map((photo) => ({
            workOrderId: created.id,
            type: photo.type,
            storageKey: photo.key,
            mimeType: photo.mimeType,
            sizeBytes: photo.sizeBytes,
            uploadedBy: ctx.userId,
          })),
        );
      }

      if (isSelfReport && effectivePaymentStatus === "LUNAS") {
        await tx.insert(expenses).values({
          branchId: input.branchId,
          createdBy: ctx.userId,
          workOrderId: created.id,
          type: "INCOME",
          title: paymentTitle("Pembayaran", created.id, input.plateNumber ?? null),
          amount: totalAmount,
          transactionDate: today,
        });
      }

      await tx.insert(auditLogs).values({
        userId: ctx.userId,
        action: "CREATE",
        entity: "work_orders",
        entityId: created.id,
        payload: auditPayload,
      });

      return { closed: false as const, created };
    });

    if (result.closed) {
      await Promise.allSettled(staged.map(({ key }) => storage.delete(key)));
      return { closed: true as const, data: null };
    }

    return {
      forbidden: false as const,
      missingAfterPhoto: false as const,
      missingPaymentProof: false as const,
      data: result.created,
    };
  } catch (error) {
    // Only delete staged objects once a fresh query confirms no committed photo references them.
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
    throw error;
  }
}

export async function updateWorkOrder(
  db: AppDb,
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
  canAssign = true,
) {
  if (body.workStatus === "DONE") {
    const hasAfter = await hasPhoto(db, id, "AFTER");
    if (!hasAfter)
      return {
        notFound: false as const,
        conflict: false as const,
        missingAfterPhoto: true as const,
        missingPaymentProof: false as const,
        data: null,
      };
  }

  const effectivePaymentStatus =
    body.paymentStatus ??
    (expected.workStatus !== "DONE" && body.workStatus === "DONE"
      ? ("HUTANG" as const)
      : undefined);

  const financialChange =
    effectivePaymentStatus !== undefined || body.totalAmount !== undefined;
  // A closed WO can have a later, still-open payment corrected without changing
  // any of the work or the immutable closing snapshot.
  const paymentOnly =
    body.paymentStatus !== undefined &&
    Object.keys(body).every((key) => key === "paymentStatus");
  const today = jakartaTodayDate();
  const currentPeriod = today.slice(0, 7);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1)
      .for("update");
    if (!existing) return { notFound: true as const, data: null };

    const nextWorkStatus = body.workStatus ?? existing.workStatus;
    const nextPaymentStatus = effectivePaymentStatus ?? existing.paymentStatus;

    if (
      (existing.closingId !== null && !paymentOnly) ||
      existing.workStatus !== expected.workStatus ||
      existing.assignedTo !== expected.assignedTo ||
      existing.createdBy !== expected.createdBy ||
      existing.paymentStatus !== expected.paymentStatus ||
      (nextPaymentStatus !== "NA" && nextWorkStatus !== "DONE")
    ) {
      return { conflict: true as const, data: null };
    }

    if (body.workStatus === "DONE") {
      if (!(await hasPhoto(tx, id, "AFTER"))) {
        return { missingAfterPhoto: true as const, data: null };
      }
      const [closedPeriod] = await tx
        .select({ id: monthlyClosings.id })
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.branchId, existing.branchId),
            eq(monthlyClosings.period, currentPeriod),
          ),
        )
        .limit(1);
      if (closedPeriod) return { conflict: true as const, data: null };
    }

    if (nextPaymentStatus === "LUNAS" && !canAssign) {
      if (!(await hasPhoto(tx, id, "BEFORE"))) {
        return {
          notFound: false as const,
          conflict: false as const,
          missingAfterPhoto: false as const,
          missingPaymentProof: true as const,
          data: null,
        };
      }
    }

    if (financialChange) {
      const [closedIncome] = await tx
        .select({ id: expenses.id })
        .from(expenses)
        .where(
          and(
            eq(expenses.workOrderId, id),
            eq(expenses.type, "INCOME"),
            isNotNull(expenses.closingId),
          ),
        )
        .limit(1);
      if (closedIncome) return { conflict: true as const, data: null };

      if (nextPaymentStatus === "LUNAS") {
        const [existingIncome] = await tx
          .select({ id: expenses.id })
          .from(expenses)
          .where(and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")))
          .limit(1);
        if (!existingIncome) {
          const [closedPeriod] = await tx
            .select({ id: monthlyClosings.id })
            .from(monthlyClosings)
            .where(
              and(
                eq(monthlyClosings.branchId, existing.branchId),
                eq(monthlyClosings.period, currentPeriod),
              ),
            )
            .limit(1);
          if (closedPeriod) return { conflict: true as const, data: null };
        }
      }
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (body.plateNumber !== undefined) patch.plateNumber = body.plateNumber;
    if (body.vehicleInfo !== undefined) patch.vehicleInfo = body.vehicleInfo;
    if (body.description !== undefined) patch.description = body.description;
    if (body.totalAmount !== undefined) patch.totalAmount = body.totalAmount;
    if (body.workStatus !== undefined) patch.workStatus = body.workStatus;
    if (effectivePaymentStatus !== undefined)
      patch.paymentStatus = effectivePaymentStatus;
    if (body.workStatus === "DONE") {
      patch.completedAt = sql`coalesce(${workOrders.completedAt}, now())`;
    } else if (body.workStatus) {
      patch.completedAt = null;
    }

    const [updated] = await tx
      .update(workOrders)
      .set(patch)
      .where(eq(workOrders.id, id))
      .returning();

    if (financialChange) {
      if (updated.paymentStatus !== "LUNAS") {
        await tx
          .delete(expenses)
          .where(
            and(
              eq(expenses.workOrderId, id),
              eq(expenses.type, "INCOME"),
              isNull(expenses.closingId),
            ),
          );
      } else {
        const title = paymentTitle("Pembayaran", id, updated.plateNumber);
        const updatedIncome = await tx
          .update(expenses)
          .set({ amount: updated.totalAmount, title })
          .where(
            and(
              eq(expenses.workOrderId, id),
              eq(expenses.type, "INCOME"),
              isNull(expenses.closingId),
            ),
          )
          .returning({ id: expenses.id });

        if (updatedIncome.length === 0) {
          const [anyIncome] = await tx
            .select({ id: expenses.id })
            .from(expenses)
            .where(
              and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")),
            )
            .limit(1);
          if (!anyIncome) {
            const txDate =
              body.workStatus === "DONE" && updated.completedAt
                ? new Date(updated.completedAt).toLocaleDateString("en-CA", {
                    timeZone: "Asia/Jakarta",
                  })
                : today;
            await tx.insert(expenses).values({
              branchId: updated.branchId,
              createdBy: userId,
              workOrderId: id,
              type: "INCOME",
              title,
              amount: updated.totalAmount,
              transactionDate: txDate,
            });
          }
        }
      }
    }

    await tx.insert(auditLogs).values({
      userId,
      action: "UPDATE",
      entity: "work_orders",
      entityId: id,
      payload: JSON.stringify({
        ...body,
        ...(effectivePaymentStatus !== undefined && body.paymentStatus === undefined
          ? { paymentStatus: effectivePaymentStatus }
          : {}),
      }),
    });

    return {
      notFound: false as const,
      missingAfterPhoto: false as const,
      missingPaymentProof: false as const,
      data: {
        ...updated,
        totalAmount: canViewPrice ? Number(updated.totalAmount) : null,
      },
    };
  });
}

export async function reassignWorkOrder(
  db: AppDb,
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
  db: AppDb,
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
  db: AppDb,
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
  db: AppDb,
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
  if (wo.closingId !== null) return { status: "closed" as const };

  const mimeType = file.type || "image/jpeg";
  const key = buildPhotoKey(id, type, mimeType);
  await storage.put(key, await file.arrayBuffer(), mimeType);

  let oldKeys: string[] = [];
  try {
    const res = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({
          id: workOrders.id,
          closingId: workOrders.closingId,
          assignedTo: workOrders.assignedTo,
          createdBy: workOrders.createdBy,
        })
        .from(workOrders)
        .where(eq(workOrders.id, id))
        .limit(1)
        .for("update");
      if (!locked) return { status: "not_found" as const };
      if (
        !canManage &&
        locked.assignedTo !== userId &&
        locked.createdBy !== userId
      ) {
        return { status: "forbidden" as const };
      }
      if (locked.closingId !== null) return { status: "closed" as const };

      const existingPhotos = await tx
        .select({ id: workOrderPhotos.id, storageKey: workOrderPhotos.storageKey })
        .from(workOrderPhotos)
        .where(
          and(eq(workOrderPhotos.workOrderId, id), eq(workOrderPhotos.type, type)),
        );
      oldKeys = existingPhotos.map((p) => p.storageKey);

      if (existingPhotos.length > 0) {
        await tx
          .delete(workOrderPhotos)
          .where(
            and(
              eq(workOrderPhotos.workOrderId, id),
              eq(workOrderPhotos.type, type),
            ),
          );
      }

      const [photo] = await tx
        .insert(workOrderPhotos)
        .values({
          workOrderId: id,
          type,
          storageKey: key,
          mimeType,
          sizeBytes: file.size,
          uploadedBy: userId,
        })
        .returning();

      await tx.insert(auditLogs).values({
        userId,
        action: "UPDATE",
        entity: "work_order_photos",
        entityId: id,
        payload: JSON.stringify({
          type,
          storageKey: key,
          replacedKeys: oldKeys,
        }),
      });

      return { status: "ok" as const, data: photo };
    });

    if (res.status !== "ok") {
      await storage.delete(key).catch(() => {});
      return res;
    }

    if (oldKeys.length > 0) {
      await Promise.allSettled(oldKeys.map((k) => storage.delete(k)));
    }
    return res;
  } catch (error) {
    await storage.delete(key).catch(() => {});
    throw error;
  }
}

export async function deleteWorkOrderPhoto(
  db: AppDb,
  storage: StorageProvider,
  workOrderId: number,
  photoId: number,
  userId: number,
  canManage = false,
) {
  const res = await db.transaction(async (tx) => {
    const [wo] = await tx
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, workOrderId))
      .limit(1)
      .for("update");
    if (!wo) return { status: "not_found" as const };
    if (!canManage && wo.assignedTo !== userId && wo.createdBy !== userId) {
      return { status: "forbidden" as const };
    }
    if (wo.closingId !== null) return { status: "closed" as const };

    const [photo] = await tx
      .select()
      .from(workOrderPhotos)
      .where(
        and(
          eq(workOrderPhotos.id, photoId),
          eq(workOrderPhotos.workOrderId, workOrderId),
        ),
      )
      .limit(1);
    if (!photo) return { status: "photo_not_found" as const };

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(workOrderPhotos)
      .where(
        and(
          eq(workOrderPhotos.workOrderId, workOrderId),
          eq(workOrderPhotos.type, photo.type),
        ),
      );
    const remainingSameType = Number(countRow?.total ?? 0) - 1;
    if (remainingSameType <= 0) {
      if (photo.type === "AFTER" && wo.workStatus === "DONE") {
        return { status: "required_after" as const };
      }
      if (
        photo.type === "BEFORE" &&
        wo.paymentStatus === "LUNAS" &&
        !canManage
      ) {
        return { status: "required_payment_proof" as const };
      }
    }

    await tx.delete(workOrderPhotos).where(eq(workOrderPhotos.id, photoId));
    await tx.insert(auditLogs).values({
      userId,
      action: "DELETE",
      entity: "work_order_photos",
      entityId: workOrderId,
      payload: JSON.stringify({
        photoId,
        type: photo.type,
        storageKey: photo.storageKey,
      }),
    });

    return { status: "ok" as const, storageKey: photo.storageKey };
  });

  if (res.status === "ok") {
    await storage.delete(res.storageKey).catch(() => {});
  }
  return res;
}

export async function listWorkOrderPhotos(db: AppDb, id: number) {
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
  db: AppDb,
  storage: StorageProvider,
  id: number,
  userId: number,
) {
  const outcome = await db.transaction(async (tx) => {
    const [wo] = await tx
      .select({ id: workOrders.id, closingId: workOrders.closingId })
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1)
      .for("update");
    if (!wo || wo.closingId !== null) return null;

    const photos = await tx
      .select({ storageKey: workOrderPhotos.storageKey })
      .from(workOrderPhotos)
      .where(eq(workOrderPhotos.workOrderId, id));

    const deletedIncomes = await tx
      .delete(expenses)
      .where(
        and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")),
      )
      .returning({ id: expenses.id });

    const [deleted] = await tx
      .delete(workOrders)
      .where(and(eq(workOrders.id, id), isNull(workOrders.closingId)))
      .returning();
    if (!deleted) return null;

    await tx.insert(auditLogs).values({
      userId,
      action: "DELETE",
      entity: "work_orders",
      entityId: id,
      payload: JSON.stringify({
        deletedIncomeIds: deletedIncomes.map((row) => row.id),
      }),
    });

    return { deleted, photos };
  });

  if (!outcome) return null;

  // Best-effort blob cleanup; WO rows cascade-delete photo metadata.
  await Promise.allSettled(
    outcome.photos.map((p) => storage.delete(p.storageKey)),
  );

  return outcome.deleted;
}

async function hasPhoto(
  db: AppDb,
  workOrderId: number,
  type: "BEFORE" | "AFTER",
) {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(workOrderPhotos)
    .where(
      and(
        eq(workOrderPhotos.workOrderId, workOrderId),
        eq(workOrderPhotos.type, type),
      ),
    );
  return Number(row?.total ?? 0) > 0;
}

export async function bulkUpdatePayment(
  db: AppDb,
  ids: number[],
  paymentStatus: "HUTANG" | "LUNAS",
  userId: number,
  allBranches: boolean,
  branchIds: number[],
  branchId?: number,
  onlyFromNa = false,
) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return false;
  if (branchId !== undefined && !allBranches && !branchIds.includes(branchId))
    return false;

  const today = jakartaTodayDate();
  const currentPeriod = today.slice(0, 7);

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: workOrders.id,
        branchId: workOrders.branchId,
        plateNumber: workOrders.plateNumber,
        totalAmount: workOrders.totalAmount,
        workStatus: workOrders.workStatus,
        paymentStatus: workOrders.paymentStatus,
        closingId: workOrders.closingId,
      })
      .from(workOrders)
      .where(inArray(workOrders.id, uniqueIds))
      .for("update");

    if (rows.length !== uniqueIds.length) return false;
    if (
      rows.some(
        (w) =>
          w.workStatus !== "DONE" ||
          (onlyFromNa && w.paymentStatus !== "NA") ||
          (w.closingId !== null && paymentStatus !== "HUTANG") ||
          (branchId !== undefined
            ? w.branchId !== branchId
            : !allBranches && !branchIds.includes(w.branchId)),
      )
    ) {
      return false;
    }

    const existingIncomes = await tx
      .select({
        id: expenses.id,
        workOrderId: expenses.workOrderId,
        closingId: expenses.closingId,
      })
      .from(expenses)
      .where(
        and(
          inArray(expenses.workOrderId, uniqueIds),
          eq(expenses.type, "INCOME"),
        ),
      );

    if (existingIncomes.some((e) => e.closingId !== null)) return false;

    const existingWoIds = new Set(existingIncomes.map((e) => e.workOrderId));
    if (paymentStatus === "LUNAS" && rows.some((w) => !existingWoIds.has(w.id))) {
      const involvedBranchIds = [...new Set(rows.map((w) => w.branchId))];
      const [closed] = await tx
        .select({ id: monthlyClosings.id })
        .from(monthlyClosings)
        .where(
          and(
            inArray(monthlyClosings.branchId, involvedBranchIds),
            eq(monthlyClosings.period, currentPeriod),
          ),
        )
        .limit(1);
      if (closed) return false;
    }

    await tx
      .update(workOrders)
      .set({ paymentStatus, updatedAt: new Date().toISOString() })
      .where(inArray(workOrders.id, uniqueIds));

    if (paymentStatus === "HUTANG") {
      await tx
        .delete(expenses)
        .where(
          and(
            eq(expenses.type, "INCOME"),
            inArray(expenses.workOrderId, uniqueIds),
          ),
        );
    } else {
      for (const w of rows) {
        const title = paymentTitle("Pembayaran", w.id, w.plateNumber);
        if (existingWoIds.has(w.id)) {
          await tx
            .update(expenses)
            .set({ amount: w.totalAmount, title })
            .where(
              and(eq(expenses.workOrderId, w.id), eq(expenses.type, "INCOME")),
            );
        } else {
          await tx.insert(expenses).values({
            branchId: w.branchId,
            createdBy: userId,
            workOrderId: w.id,
            type: "INCOME",
            title,
            amount: w.totalAmount,
            transactionDate: today,
          });
        }
      }
    }

    await tx.insert(auditLogs).values(
      uniqueIds.map((woId) => ({
        userId,
        action: "UPDATE",
        entity: "work_orders",
        entityId: woId,
        payload: JSON.stringify({ paymentStatus }),
      })),
    );
    return true;
  });
}

export async function settleWorkOrder(
  db: AppDb,
  id: number,
  userId: number,
  canViewAll: boolean,
  branchIds: number[],
) {
  const today = jakartaTodayDate();
  const currentPeriod = today.slice(0, 7);

  return db.transaction(async (tx) => {
    const [wo] = await tx
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1)
      .for("update");
    if (
      !wo ||
      wo.workStatus !== "DONE" ||
      !["HUTANG", "NA"].includes(wo.paymentStatus) ||
      (!canViewAll && !branchIds.includes(wo.branchId))
    ) {
      return false;
    }

    const [closedPeriod] = await tx
      .select({ id: monthlyClosings.id })
      .from(monthlyClosings)
      .where(
        and(
          eq(monthlyClosings.branchId, wo.branchId),
          eq(monthlyClosings.period, currentPeriod),
        ),
      )
      .limit(1);
    if (closedPeriod) return false;

    const [existingIncome] = await tx
      .select({ id: expenses.id })
      .from(expenses)
      .where(and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")))
      .limit(1);
    if (existingIncome) return false;

    await tx
      .update(workOrders)
      .set({ paymentStatus: "LUNAS", updatedAt: new Date().toISOString() })
      .where(eq(workOrders.id, id));

    await tx.insert(expenses).values({
      branchId: wo.branchId,
      createdBy: userId,
      workOrderId: id,
      type: "INCOME",
      title: paymentTitle("Pelunasan", id, wo.plateNumber),
      amount: wo.totalAmount,
      transactionDate: today,
    });

    await tx.insert(auditLogs).values({
      userId,
      action: "SETTLE",
      entity: "work_orders",
      entityId: id,
      payload: JSON.stringify({ paymentStatus: "LUNAS" }),
    });
    return true;
  });
}

export async function bulkSettleWorkOrders(
  db: AppDb,
  ids: number[],
  userId: number,
  canViewAll: boolean,
  branchIds: number[],
  branchId?: number,
) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return false;
  if (branchId !== undefined && !canViewAll && !branchIds.includes(branchId))
    return false;

  const today = jakartaTodayDate();
  const currentPeriod = today.slice(0, 7);

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: workOrders.id,
        branchId: workOrders.branchId,
        plateNumber: workOrders.plateNumber,
        totalAmount: workOrders.totalAmount,
        workStatus: workOrders.workStatus,
        paymentStatus: workOrders.paymentStatus,
      })
      .from(workOrders)
      .where(inArray(workOrders.id, uniqueIds))
      .for("update");

    if (rows.length !== uniqueIds.length) return false;
    if (
      rows.some(
        (w) =>
          w.workStatus !== "DONE" ||
          !["HUTANG", "NA"].includes(w.paymentStatus) ||
          (branchId !== undefined
            ? w.branchId !== branchId
            : !canViewAll && !branchIds.includes(w.branchId)),
      )
    ) {
      return false;
    }

    const involvedBranchIds = [...new Set(rows.map((w) => w.branchId))];
    const [closedPeriod] = await tx
      .select({ id: monthlyClosings.id })
      .from(monthlyClosings)
      .where(
        and(
          inArray(monthlyClosings.branchId, involvedBranchIds),
          eq(monthlyClosings.period, currentPeriod),
        ),
      )
      .limit(1);
    if (closedPeriod) return false;

    const [existingIncome] = await tx
      .select({ id: expenses.id })
      .from(expenses)
      .where(
        and(
          inArray(expenses.workOrderId, uniqueIds),
          eq(expenses.type, "INCOME"),
        ),
      )
      .limit(1);
    if (existingIncome) return false;

    await tx
      .update(workOrders)
      .set({ paymentStatus: "LUNAS", updatedAt: new Date().toISOString() })
      .where(inArray(workOrders.id, uniqueIds));

    await tx.insert(expenses).values(
      rows.map((w) => ({
        branchId: w.branchId,
        createdBy: userId,
        workOrderId: w.id,
        type: "INCOME" as const,
        title: paymentTitle("Pelunasan", w.id, w.plateNumber),
        amount: w.totalAmount,
        transactionDate: today,
      })),
    );

    await tx.insert(auditLogs).values(
      rows.map((w) => ({
        userId,
        action: "SETTLE",
        entity: "work_orders",
        entityId: w.id,
        payload: JSON.stringify({ paymentStatus: "LUNAS" }),
      })),
    );
    return true;
  });
}

export async function bulkDeleteReceivables(
  db: AppDb,
  storage: StorageProvider,
  ids: number[],
  userId: number,
  canViewAll: boolean,
  branchIds: number[],
  branchId?: number,
) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return null;
  if (branchId !== undefined && !canViewAll && !branchIds.includes(branchId))
    return null;

  const outcome = await db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: workOrders.id,
        branchId: workOrders.branchId,
        workStatus: workOrders.workStatus,
        paymentStatus: workOrders.paymentStatus,
        closingId: workOrders.closingId,
      })
      .from(workOrders)
      .where(inArray(workOrders.id, uniqueIds))
      .for("update");

    if (rows.length !== uniqueIds.length) return null;
    if (
      rows.some(
        (w) =>
          w.workStatus !== "DONE" ||
          !["HUTANG", "NA"].includes(w.paymentStatus) ||
          (branchId !== undefined
            ? w.branchId !== branchId
            : !canViewAll && !branchIds.includes(w.branchId)),
      )
    ) {
      return null;
    }

    const photos = await tx
      .select({ storageKey: workOrderPhotos.storageKey })
      .from(workOrderPhotos)
      .where(inArray(workOrderPhotos.workOrderId, uniqueIds));

    const deletedSnapshots = await tx
      .delete(closingWorkOrderSnapshots)
      .where(inArray(closingWorkOrderSnapshots.workOrderId, uniqueIds))
      .returning({ workOrderId: closingWorkOrderSnapshots.workOrderId });
    const deletedSnapshotIds = new Set(
      deletedSnapshots.map((row) => row.workOrderId),
    );

    const deletedIncomes = await tx
      .delete(expenses)
      .where(
        and(
          inArray(expenses.workOrderId, uniqueIds),
          eq(expenses.type, "INCOME"),
        ),
      )
      .returning({ id: expenses.id, workOrderId: expenses.workOrderId });

    const deleted = await tx
      .delete(workOrders)
      .where(inArray(workOrders.id, uniqueIds))
      .returning({ id: workOrders.id });

    if (deleted.length !== uniqueIds.length) return null;

    const deletedIncomeIdsByWo = new Map<number, number[]>();
    for (const income of deletedIncomes) {
      if (income.workOrderId === null) continue;
      const list = deletedIncomeIdsByWo.get(income.workOrderId) ?? [];
      list.push(income.id);
      deletedIncomeIdsByWo.set(income.workOrderId, list);
    }

    await tx.insert(auditLogs).values(
      rows.map((w) => ({
        userId,
        action: "DELETE",
        entity: "work_orders",
        entityId: w.id,
        payload: JSON.stringify({
          source: "receivables_bulk_delete",
          closingId: w.closingId,
          deletedClosingSnapshot: deletedSnapshotIds.has(w.id),
          deletedIncomeIds: deletedIncomeIdsByWo.get(w.id) ?? [],
        }),
      })),
    );

    return { deletedCount: deleted.length, photos };
  });

  if (!outcome) return null;

  await Promise.allSettled(
    outcome.photos.map((p) => storage.delete(p.storageKey)),
  );

  return outcome.deletedCount;
}
