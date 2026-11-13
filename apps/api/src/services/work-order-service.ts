import { and, desc, eq, inArray, like, lt, or } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { expenses, workOrders } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listWorkOrders(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
    branchId?: number;
    workStatus?: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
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
  if (params.workStatus) {
    conditions.push(eq(workOrders.workStatus, params.workStatus));
  }
  if (params.paymentStatus) {
    conditions.push(eq(workOrders.paymentStatus, params.paymentStatus));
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
    .select()
    .from(workOrders)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(workOrders.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}

export async function createWorkOrder(
  db: DrizzleD1Database,
  userId: number,
  body: {
    branchId: number;
    clientId: number;
    plateNumber: string;
    vehicleInfo?: string | null;
    description?: string | null;
    totalAmount: number;
  }
) {
  const [created] = await db
    .insert(workOrders)
    .values({ ...body, createdBy: userId })
    .returning();

  await logAudit(db, {
    userId,
    action: "CREATE",
    entity: "work_orders",
    entityId: created.id,
    payload: body,
  });

  return created;
}

export async function updateWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number,
  body: {
    plateNumber?: string;
    vehicleInfo?: string | null;
    description?: string | null;
    totalAmount?: number;
    workStatus?: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  }
) {
  const [updated] = await db
    .update(workOrders)
    .set({ ...body, updatedAt: new Date().toISOString() })
    .where(eq(workOrders.id, id))
    .returning();

  if (!updated) return null;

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

  return updated;
}

export async function deleteWorkOrder(
  db: DrizzleD1Database,
  id: number,
  userId: number
) {
  const [deleted] = await db
    .delete(workOrders)
    .where(eq(workOrders.id, id))
    .returning();

  if (!deleted) return null;

  await logAudit(db, {
    userId,
    action: "DELETE",
    entity: "work_orders",
    entityId: id,
  });

  return deleted;
}
