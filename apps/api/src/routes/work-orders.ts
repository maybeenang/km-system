import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createWorkOrder,
  deleteWorkOrder,
  listWorkOrders,
  updateWorkOrder,
} from "../services/work-order-service";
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
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    const result = await listWorkOrders(db, {
      canViewAll,
      userBranchIds: user.branchIds,
      ...query,
    });

    return c.json(result);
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

    const created = await createWorkOrder(db, Number(user.sub), body);
    return c.json({ data: created }, 201);
  }
);

woRoute.patch("/:id", zValidator("json", updateWoSchema), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const body = c.req.valid("json");
  const user = c.get("user");

  if (user.roleName !== "super-admin") {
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
  }

  const db = drizzle(c.env.DB);
  const updated = await updateWorkOrder(db, id, Number(user.sub), body);
  if (!updated) return c.json({ error: "Work order not found" }, 404);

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

    const deleted = await deleteWorkOrder(db, id, Number(user.sub));
    if (!deleted) return c.json({ error: "Work order not found" }, 404);

    return c.json({ ok: true });
  }
);

export default woRoute;
