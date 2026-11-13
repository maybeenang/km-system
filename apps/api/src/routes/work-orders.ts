import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, inArray, like, lt, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { workOrders, expenses } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const createWoSchema = z.object({
  branchId: z.number().int().positive(),
  clientId: z.number().int().positive(),
  plateNumber: z.string().min(1),
  vehicleInfo: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  totalAmount: z.number().int().min(0).default(0),
});

const updateWoSchema = z.object({
  plateNumber: z.string().min(1).optional(),
  vehicleInfo: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  totalAmount: z.number().int().min(0).optional(),
  workStatus: z.enum(["ASSIGNED", "DOING", "REJECTED", "DONE"]).optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
});

const woRoute = new Hono<AppEnv>();

woRoute.use("*", authMiddleware);

woRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive().optional(),
      workStatus: z.enum(["ASSIGNED", "DOING", "REJECTED", "DONE"]).optional(),
      paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
      q: z.string().optional(),
    })
  ),
  async (c) => {
    const user = c.get("user");
    const { cursor, limit, branchId, workStatus, paymentStatus, q } =
      c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll = user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    if (!canViewAll && user.branchIds.length === 0) {
      return c.json({ data: [], nextCursor: null, hasMore: false });
    }

    const conditions = [];
    if (!canViewAll) conditions.push(inArray(workOrders.branchId, user.branchIds));
    if (branchId) conditions.push(eq(workOrders.branchId, branchId));
    if (workStatus) conditions.push(eq(workOrders.workStatus, workStatus));
    if (paymentStatus) conditions.push(eq(workOrders.paymentStatus, paymentStatus));
    if (q?.trim()) {
      const pattern = `%${q.trim()}%`;
      conditions.push(
        or(
          like(workOrders.plateNumber, pattern),
          like(workOrders.vehicleInfo, pattern)
        )
      );
    }
    if (cursor) conditions.push(lt(workOrders.id, cursor));

    const rows = await db
      .select()
      .from(workOrders)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(workOrders.id))
      .limit(limit + 1);

    return c.json(buildPaginatedResponse(rows, limit));
  }
);

woRoute.post(
  "/",
  requirePermission(PERMISSIONS.WO_CREATE),
  zValidator("json", createWoSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const [created] = await db
      .insert(workOrders)
      .values({
        ...body,
        createdBy: Number(user.sub),
      })
      .returning();

    await logAudit(db, {
      userId: Number(user.sub),
      action: "CREATE",
      entity: "work_orders",
      entityId: created.id,
      payload: body,
    });

    return c.json({ data: created }, 201);
  }
);

woRoute.patch("/:id", zValidator("json", updateWoSchema), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const body = c.req.valid("json");
  const user = c.get("user");

  if (
    body.totalAmount !== undefined &&
    !user.permissions.includes(PERMISSIONS.WO_EDIT_PRICE)
  ) {
    return c.json({ error: "Forbidden: wo.edit_price required" }, 403);
  }
  if (
    body.paymentStatus === "HUTANG" &&
    !user.permissions.includes(PERMISSIONS.WO_STATUS_HUTANG)
  ) {
    return c.json({ error: "Forbidden: wo.status_hutang required" }, 403);
  }
  if (
    body.paymentStatus === "LUNAS" &&
    !user.permissions.includes(PERMISSIONS.WO_STATUS_LUNAS)
  ) {
    return c.json({ error: "Forbidden: wo.status_lunas required" }, 403);
  }

  const db = drizzle(c.env.DB);

  const [updated] = await db
    .update(workOrders)
    .set({
      ...body,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(workOrders.id, id))
    .returning();

  if (!updated) return c.json({ error: "Work order not found" }, 404);

  if (body.paymentStatus === "LUNAS") {
    const [existingIncome] = await db
      .select({ id: expenses.id })
      .from(expenses)
      .where(
        and(eq(expenses.workOrderId, id), eq(expenses.type, "INCOME"))
      )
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
        createdBy: Number(user.sub),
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
    userId: Number(user.sub),
    action: "UPDATE",
    entity: "work_orders",
    entityId: id,
    payload: body,
  });

  return c.json({ data: updated });
});

woRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.WO_DELETE),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const [deleted] = await db
      .delete(workOrders)
      .where(eq(workOrders.id, id))
      .returning();

    if (!deleted) return c.json({ error: "Work order not found" }, 404);

    await logAudit(db, {
      userId: Number(user.sub),
      action: "DELETE",
      entity: "work_orders",
      entityId: id,
    });

    return c.json({ ok: true });
  }
);

export default woRoute;
