import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { expenses } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const createExpenseSchema = z.object({
  branchId: z.number().int().positive(),
  type: z.enum(["INCOME", "EXPENSE"]).default("EXPENSE"),
  title: z.string().min(1),
  amount: z.number().int().positive(),
  notes: z.string().optional().nullable(),
});

const expensesRoute = new Hono<AppEnv>();

expensesRoute.use("*", authMiddleware);

expensesRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive().optional(),
      type: z.enum(["INCOME", "EXPENSE"]).optional(),
    })
  ),
  async (c) => {
    const user = c.get("user");
    const { cursor, limit, branchId, type } = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.permissions.includes(PERMISSIONS.EXP_VIEW_ALL) ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    if (!canViewAll && user.branchIds.length === 0) {
      return c.json({ data: [], nextCursor: null, hasMore: false });
    }

    const conditions = [];
    if (!canViewAll) conditions.push(inArray(expenses.branchId, user.branchIds));
    if (branchId) conditions.push(eq(expenses.branchId, branchId));
    if (type) conditions.push(eq(expenses.type, type));
    if (cursor) conditions.push(lt(expenses.id, cursor));

    const rows = await db
      .select()
      .from(expenses)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(expenses.id))
      .limit(limit + 1);

    return c.json(buildPaginatedResponse(rows, limit));
  }
);

expensesRoute.post(
  "/",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("json", createExpenseSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const [created] = await db
      .insert(expenses)
      .values({
        ...body,
        workOrderId: null,
        createdBy: Number(user.sub),
      })
      .returning();

    await logAudit(db, {
      userId: Number(user.sub),
      action: "CREATE",
      entity: "expenses",
      entityId: created.id,
      payload: body,
    });

    return c.json({ data: created }, 201);
  }
);

expensesRoute.get(
  "/profit",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  async (c) => {
    const user = c.get("user");
    const branchIdParam = c.req.query("branchId");
    const branchId = branchIdParam ? Number(branchIdParam) : null;
    const db = drizzle(c.env.DB);

    const canViewAll = user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    if (!canViewAll && user.branchIds.length === 0) {
      return c.json({ data: { totalIncome: 0, totalExpense: 0, netProfit: 0 } });
    }

    const conditions = [];
    if (!canViewAll) conditions.push(inArray(expenses.branchId, user.branchIds));
    if (branchId !== null && !Number.isNaN(branchId)) {
      conditions.push(eq(expenses.branchId, branchId));
    }

    const rows = await db
      .select({ type: expenses.type, amount: expenses.amount })
      .from(expenses)
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    let totalIncome = 0;
    let totalExpense = 0;
    for (const r of rows) {
      if (r.type === "INCOME") totalIncome += r.amount;
      else totalExpense += r.amount;
    }

    return c.json({
      data: {
        totalIncome,
        totalExpense,
        netProfit: totalIncome - totalExpense,
      },
    });
  }
);

export default expensesRoute;
