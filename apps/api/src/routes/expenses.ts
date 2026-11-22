import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import {
  PERMISSIONS,
  paginationQuerySchema,
  financeRangeSchema,
  financeFeedQuerySchema,
  expenseInputSchema,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { requireBranchQuery } from "../middlewares/branch-query";
import { expenses } from "../db/schema";
import { getStorageProvider } from "../lib/storage";
import {
  createExpense,
  getProfitSummary,
  getCurrentCashFlow,
  listExpenses,
  listFinanceFeed,
} from "../services/expense-service";
import type { AppEnv } from "../types/env";

const expensesRoute = new Hono<AppEnv>();

expensesRoute.use("*", authMiddleware);

expensesRoute.get(
  "/cash-flow/current",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  requireBranchQuery,
  zValidator(
    "query",
    z.object({ branchId: z.coerce.number().int().positive() }),
  ),
  async (c) => {
    const user = c.get("user");
    return c.json({
      data: await getCurrentCashFlow(drizzle(c.env.DB), {
        branchId: c.req.valid("query").branchId,
        canViewAll:
          user.roleName === "super-admin" ||
          user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
        userBranchIds: user.branchIds,
        today: new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        }),
      }),
    });
  },
);

expensesRoute.get(
  "/feed",
  requirePermission(PERMISSIONS.EXP_VIEW_ALL),
  requireBranchQuery,
  zValidator("query", financeFeedQuerySchema),
  async (c) => {
    const user = c.get("user");
    return c.json(
      await listFinanceFeed(drizzle(c.env.DB), {
        ...c.req.valid("query"),
        canViewAll:
          user.roleName === "super-admin" ||
          user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
        canViewPrice:
          user.roleName === "super-admin" ||
          user.permissions.includes(PERMISSIONS.WO_VIEW_PRICE),
        userBranchIds: user.branchIds,
      }),
    );
  },
);

expensesRoute.get(
  "/",
  requirePermission(PERMISSIONS.EXP_VIEW_ALL),
  requireBranchQuery,
  zValidator(
    "query",
    financeRangeSchema.and(
      paginationQuerySchema.extend({
        branchId: z.coerce.number().int().positive(),
        type: z.enum(["INCOME", "EXPENSE"]).optional(),
      }),
    ),
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json(
      await listExpenses(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        ...query,
      }),
    );
  },
);

expensesRoute.post(
  "/",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("json", expenseInputSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
      !user.branchIds.includes(body.branchId)
    ) {
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    }
    const db = drizzle(c.env.DB);

    const key = c.req.header("Idempotency-Key");
    if (key && !z.string().uuid().safeParse(key).success)
      return c.json({ error: "Idempotency-Key harus berupa UUID" }, 400);
    const hash = key
      ? Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(JSON.stringify(body)),
            ),
          ),
          (b) => b.toString(16).padStart(2, "0"),
        ).join("")
      : undefined;
    const created = await createExpense(
      c.env.DB,
      Number(user.sub),
      body,
      key && hash ? { key, hash } : undefined,
    );
    if (created && "conflict" in created)
      return c.json(
        { error: "Kunci permintaan sudah dipakai untuk data berbeda" },
        409,
      );
    if (!created)
      return c.json({ error: "Periode transaksi sudah ditutup" }, 409);
    const [expense] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.id, created.id))
      .limit(1);
    return c.json(
      { data: expense },
      "replayed" in created && created.replayed ? 200 : 201,
    );
  },
);

expensesRoute.post(
  "/:id/receipt",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  zValidator(
    "form",
    z.object({
      photo: z
        .instanceof(File)
        .refine(
          (file) =>
            file.type.startsWith("image/") &&
            file.size > 0 &&
            file.size <= 5 * 1024 * 1024,
          "Struk harus berupa gambar maksimal 5 MB",
        ),
    }),
  ),
  async (c) => {
    const { id } = c.req.valid("param");
    const { photo } = c.req.valid("form");
    const user = c.get("user");
    const db = drizzle(c.env.DB);
    const [expense] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.id, id))
      .limit(1);
    if (!expense) return c.json({ error: "Pengeluaran tidak ditemukan" }, 404);
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
      !user.branchIds.includes(expense.branchId)
    )
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    if (
      expense.type !== "EXPENSE" ||
      expense.closingId !== null ||
      expense.receiptKey !== null
    )
      return c.json({ error: "Struk tidak dapat ditambahkan" }, 409);
    const key = `expenses/${id}/${crypto.randomUUID()}`;
    const storage = getStorageProvider(c.env);
    await storage.put(key, await photo.arrayBuffer(), photo.type);
    try {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
          SELECT ?, CASE WHEN EXISTS (SELECT 1 FROM expenses WHERE id = ? AND type = 'EXPENSE' AND closing_id IS NULL AND receipt_key IS NULL)
          THEN 'UPDATE' ELSE NULL END, 'expenses', ?, ?`,
        ).bind(Number(user.sub), id, id, JSON.stringify({ receiptKey: key })),
        c.env.DB.prepare(
          "UPDATE expenses SET receipt_key = ? WHERE id = ?",
        ).bind(key, id),
      ]);
    } catch (error) {
      await storage.delete(key);
      if (
        String(error).includes("NOT NULL constraint failed: audit_logs.action")
      )
        return c.json({ error: "Struk tidak dapat ditambahkan" }, 409);
      throw error;
    }
    return c.json({ data: { receiptKey: key } }, 201);
  },
);

expensesRoute.get(
  "/profit",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  requireBranchQuery,
  zValidator(
    "query",
    financeRangeSchema.and(
      z.object({ branchId: z.coerce.number().int().positive() }),
    ),
  ),
  async (c) => {
    const user = c.get("user");
    const {
      branchId: requestedBranchId,
      startDate,
      endDate,
    } = c.req.valid("query");
    const branchId = requestedBranchId ?? null;
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json({
      data: await getProfitSummary(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        branchId,
        startDate,
        endDate,
      }),
    });
  },
);

export default expensesRoute;
