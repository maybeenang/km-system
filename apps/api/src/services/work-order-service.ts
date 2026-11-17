import { and, count, desc, eq, gte, inArray, isNull, like, lt, lte, or } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import {
  clients,
  expenses,
  users,
  userBranches,
  workOrderPhotos,
  workOrders,
} from "../db/schema";
import { logAudit } from "../lib/audit";
import { buildPhotoKey, type StorageProvider } from "../lib/storage";
import { getBasePrice } from "./settings-service";

export type WorkOrderCreateInput = {
  branchId: number;
  clientId: number;
  plateNumber: string;
  vehicleInfo?: string | null;
  description?: string | null;
  totalAmount?: number;
  assignedTo?: number | null;
};

export type WorkOrderCreateFiles = {
  before?: File;
  after?: File;
};

export type WorkOrderCreateContext = {
  userId: number;
  canAssign: boolean;
  canViewPrice: boolean;
};

export async function listWorkOrders(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    canViewPrice: boolean;
    cursor?: number;
    limit: number;
    branchId?: number;
    workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
    assignedToId?: number;
    startDate?: string;
    endDate?: string;
    q?: string;
  }
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { data: [], nextCursor: null, hasMore: false };
  }

  const conditions = [];
  if (!params.canViewAll) {
    conditions.push(inArray(workOrders.branchId, params.userBranchIds));
  }
  if (params.branchId) conditions.push(eq(workOrders.branchId, params.branchId));
  if (params.startDate?.trim()) {
    conditions.push(
      gte(workOrders.createdAt, `${params.startDate.trim()} 00:00:00`)
    );
  }
  if (params.endDate?.trim()) {
    conditions.push(
      lte(workOrders.createdAt, `${params.endDate.trim()} 23:59:59`)
    );
  }
  if (params.workStatus) {
    conditions.push(eq(workOrders.workStatus, params.workStatus));
  }
  if (params.paymentStatus) {
    conditions.push(eq(workOrders.paymentStatus, params.paymentStatus));
  }
  if (params.assignedToId) {
    conditions.push(eq(workOrders.assignedTo, params.assignedToId));
  }
  if (params.q?.trim()) {
    const pattern = `%${params.q.trim()}%`;
    conditions.push(
      or(
        like(workOrders.plateNumber, pattern),
        like(workOrders.vehicleInfo, pattern)
      )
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
    beforePhotoCount: photoCounts.find(
      (p) => p.workOrderId === r.wo.id && p.type === "BEFORE"
    )?.total ?? 0,
    afterPhotoCount: photoCounts.find(
      (p) => p.workOrderId === r.wo.id && p.type === "AFTER"
    )?.total ?? 0,
  }));

  return buildPaginatedResponse(mapped, params.limit);
}

export async function createWorkOrder(
  db: DrizzleD1Database,
  storage: StorageProvider,
  input: WorkOrderCreateInput,
  files: WorkOrderCreateFiles | undefined,
  ctx: WorkOrderCreateContext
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

  // Price: users without wo-view_price never send prices — fill from CMS
  // base_price (branch override aware). Stored as a plain number snapshot.
  const basePrice = await getBasePrice(db, input.branchId);
  const totalAmount =
    ctx.canViewPrice && input.totalAmount ? input.totalAmount : basePrice;

  const [created] = await db
    .insert(workOrders)
    .values({
      branchId: input.branchId,
      clientId: input.clientId,
      createdBy: ctx.userId,
      assignedTo,
      plateNumber: input.plateNumber,
      vehicleInfo: input.vehicleInfo ?? null,
      description: input.description ?? null,
      totalAmount,
      workStatus: isSelfReport ? "DONE" : "PENDING",
      completedAt: isSelfReport ? new Date().toISOString() : null,
    })
    .returning();

  if (files?.before) {
    await savePhoto(db, storage, created.id, "BEFORE", files.before, ctx.userId);
  }
  if (files?.after) {
    await savePhoto(db, storage, created.id, "AFTER", files.after, ctx.userId);
  }

  await logAudit(db, {
    userId: ctx.userId,
    action: "CREATE",
    entity: "work_orders",
    entityId: created.id,
    payload: {
      branchId: input.branchId,
      clientId: input.clientId,
      plateNumber: input.plateNumber,
      assignedTo,
      workStatus: created.workStatus,
      totalAmount,
    },
  });

  return { forbidden: false as const, missingAfterPhoto: false as const, data: created };
}

export async function updateWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number,
  canViewPrice: boolean,
  body: {
    plateNumber?: string;
    vehicleInfo?: string | null;
    description?: string | null;
    totalAmount?: number;
    workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  }
) {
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

  const [updated] = await db
    .update(workOrders)
    .set({
      ...body,
      ...(body.workStatus === "DONE" && !existing.completedAt
        ? { completedAt: new Date().toISOString() }
        : {}),
      ...(body.workStatus && body.workStatus !== "DONE"
        ? { completedAt: null }
        : {}),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(workOrders.id, id))
    .returning();

  if (!updated) return { notFound: true as const, data: null };

  if (body.paymentStatus === "LUNAS") {
    const [existingIncome] = await db
      .select({ id: expenses.id })
      .from(expenses)
      .where(and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")))
      .limit(1);

    const title = `Pembayaran WO #${updated.id} (${updated.plateNumber})`;
    if (existingIncome) {
      await db
        .update(expenses)
        .set({ amount: updated.totalAmount, title })
        .where(eq(expenses.id, existingIncome.id));
    } else {
      await db.insert(expenses).values({
        branchId: updated.branchId,
        createdBy: userId,
        workOrderId: updated.id,
        type: "INCOME",
        title,
        amount: updated.totalAmount,
      });
    }
  } else if (body.paymentStatus !== undefined) {
    await db
      .delete(expenses)
      .where(and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME")));
  }

  await logAudit(db, {
    userId,
    action: "UPDATE",
    entity: "work_orders",
    entityId: id,
    payload: body,
  });

  return {
    notFound: false as const,
    missingAfterPhoto: false as const,
    data: { ...updated, totalAmount: canViewPrice ? updated.totalAmount : null },
  };
}

export async function reassignWorkOrder(
  db: DrizzleD1Database,
  id: number,
  assignedTo: number,
  ctx: { userId: number; branchIds: number[]; canViewAll: boolean },
) {
  const [wo] = await db.select().from(workOrders).where(eq(workOrders.id, id)).limit(1);
  if (!wo) return { status: "not_found" as const };
  if (!ctx.canViewAll && !ctx.branchIds.includes(wo.branchId)) return { status: "forbidden" as const };
  if (wo.workStatus !== "REJECTED" || wo.closingId !== null) return { status: "invalid_state" as const };
  if (wo.assignedTo === assignedTo) return { status: "same_assignee" as const };

  const [member] = await db.select({ id: users.id }).from(userBranches)
    .innerJoin(users, eq(userBranches.userId, users.id))
    .where(and(eq(userBranches.branchId, wo.branchId), eq(users.id, assignedTo), eq(users.isActive, true)))
    .limit(1);
  if (!member) return { status: "invalid_assignee" as const };

  const [updated] = await db.update(workOrders).set({
    assignedTo,
    workStatus: "PENDING",
    rejectReason: null,
    updatedAt: new Date().toISOString(),
  }).where(and(
    eq(workOrders.id, id),
    eq(workOrders.workStatus, "REJECTED"),
    isNull(workOrders.closingId),
    wo.assignedTo === null ? isNull(workOrders.assignedTo) : eq(workOrders.assignedTo, wo.assignedTo),
  )).returning({ id: workOrders.id });
  if (!updated) return { status: "invalid_state" as const };

  await logAudit(db, {
    userId: ctx.userId,
    action: "REASSIGN",
    entity: "work_orders",
    entityId: id,
    payload: { previousAssignedTo: wo.assignedTo, assignedTo, rejectReason: wo.rejectReason, workStatus: "PENDING" },
  });
  return { status: "ok" as const };
}

export async function acceptWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number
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
    .where(eq(workOrders.id, id))
    .returning();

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
  reason: string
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
    .where(eq(workOrders.id, id))
    .returning();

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
  file: File
) {
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);

  if (!wo) return { status: "not_found" as const };
  if (wo.assignedTo !== userId && wo.createdBy !== userId) {
    return { status: "forbidden" as const };
  }
  if (wo.workStatus === "DONE") return { status: "invalid_state" as const };

  const photo = await savePhoto(db, storage, id, type, file, userId);
  return { status: "ok" as const, data: photo };
}

export async function listWorkOrderPhotos(
  db: DrizzleD1Database,
  id: number
) {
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
  userId: number
) {
  const photos = await db
    .select({ storageKey: workOrderPhotos.storageKey })
    .from(workOrderPhotos)
    .where(eq(workOrderPhotos.workOrderId, id));

  const [deleted] = await db
    .delete(workOrders)
    .where(eq(workOrders.id, id))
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
  type: "BEFORE" | "AFTER"
) {
  const [row] = await db
    .select({ total: count() })
    .from(workOrderPhotos)
    .where(
      and(eq(workOrderPhotos.workOrderId, workOrderId), eq(workOrderPhotos.type, type))
    );
  return (row?.total ?? 0) > 0;
}

async function savePhoto(
  db: DrizzleD1Database,
  storage: StorageProvider,
  workOrderId: number,
  type: "BEFORE" | "AFTER",
  file: File,
  userId: number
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
  db: D1Database, ids: number[], paymentStatus: "HUTANG" | "LUNAS",
  userId: number, allBranches: boolean, branches: string, idJson: string
) {

  // The first statement enforces eligibility within the same D1 batch transaction.
  // A NOT NULL violation rolls back the entire batch if any item is ineligible.
  const guard = db.prepare(`INSERT INTO audit_logs (user_id, action, entity, payload)
    SELECT ?, CASE WHEN (SELECT count(*) FROM work_orders w
      WHERE w.id IN (SELECT value FROM json_each(?)) AND w.work_status = 'DONE'
      AND w.closing_id IS NULL AND (? = 1 OR w.branch_id IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME' AND e.closing_id IS NOT NULL)) = ?
      THEN 'BULK_PAYMENT' ELSE NULL END, 'work_orders', ?`)
    .bind(userId, idJson, allBranches ? 1 : 0, branches, ids.length, JSON.stringify({ ids, paymentStatus }));
  const statements = [guard,
    db.prepare("UPDATE work_orders SET payment_status = ?, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))")
      .bind(paymentStatus, new Date().toISOString(), idJson),
  ];
  if (paymentStatus === "HUTANG") {
    statements.push(db.prepare("DELETE FROM expenses WHERE type = 'INCOME' AND work_order_id IN (SELECT value FROM json_each(?))").bind(idJson));
  } else {
    statements.push(db.prepare(`UPDATE expenses SET amount = (SELECT total_amount FROM work_orders WHERE id = expenses.work_order_id),
      title = (SELECT 'Pembayaran WO #' || id || ' (' || plate_number || ')' FROM work_orders WHERE id = expenses.work_order_id)
      WHERE type = 'INCOME' AND work_order_id IN (SELECT value FROM json_each(?))`).bind(idJson));
    statements.push(db.prepare(`INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount)
      SELECT w.branch_id, ?, w.id, 'INCOME', 'Pembayaran WO #' || w.id || ' (' || w.plate_number || ')', w.total_amount
      FROM work_orders w WHERE w.id IN (SELECT value FROM json_each(?))
      AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.work_order_id = w.id AND e.type = 'INCOME')`).bind(userId, idJson));
  }
  statements.push(db.prepare(`INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
    SELECT ?, 'UPDATE', 'work_orders', id, ? FROM work_orders WHERE id IN (SELECT value FROM json_each(?))`)
    .bind(userId, JSON.stringify({ paymentStatus }), idJson));
  try {
    await db.batch(statements);
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action")) {
      return false;
    }
    throw error;
  }
  return true;
}
