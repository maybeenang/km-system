import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createExpense,
  getProfitSummary,
  listExpenses,
} from "../services/expense-service";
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
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.EXP_VIEW_ALL) ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json(
      await listExpenses(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        ...query,
      })
    );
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

    const created = await createExpense(db, Number(user.sub), body);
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

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json({
      data: await getProfitSummary(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        branchId,
      }),
    });
  }
);

export default expensesRoute;
