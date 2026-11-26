import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import {
  PERMISSIONS,
  paginationQuerySchema,
  financeRangeSchema,
  financeFeedQuerySchema,
  expenseInputSchema,
  expenseUpdateSchema,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { optionalBranchQuery } from "../middlewares/branch-query";
import { auditLogs, expenses } from "../db/schema";
import { getStorageProvider } from "../lib/storage";
import {
  createExpense,
  deleteExpense,
  getExpenseById,
  getProfitSummary,
  getCurrentCashFlow,
  listExpenses,
  listFinanceFeed,
  updateExpense,
} from "../services/expense-service";
import type { AppEnv } from "../types/env";

const expensesRoute = new Hono<AppEnv>();
const expenseIdParamSchema = z.object({ id: z.coerce.number().int().positive() });

expensesRoute.use("*", authMiddleware);

expensesRoute.get(
  "/cash-flow/current",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  optionalBranchQuery,
  zValidator(
    "query",
    z.object({ branchId: z.coerce.number().int().positive().optional() }),
  ),
  async (c) => {
    const user = c.get("user");
    return c.json({
      data: await getCurrentCashFlow(c.get("db"), {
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
  optionalBranchQuery,
  zValidator("query", financeFeedQuerySchema),
  async (c) => {
    const user = c.get("user");
    return c.json(
      await listFinanceFeed(c.get("db"), {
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
  optionalBranchQuery,
  zValidator(
    "query",
    financeRangeSchema.and(
      paginationQuerySchema.extend({
        branchId: z.coerce.number().int().positive().optional(),
        type: z.enum(["INCOME", "EXPENSE"]).optional(),
        category: z.string().trim().max(100).optional(),
        q: z.string().trim().max(100).optional(),
      }),
    ),
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const db = c.get("db");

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
    const db = c.get("db");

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
      db,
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
            file.size <= 10 * 1024 * 1024,
          "Struk harus berupa gambar maksimal 10 MB",
        ),
    }),
  ),
  async (c) => {
    const { id } = c.req.valid("param");
    const { photo } = c.req.valid("form");
    const user = c.get("user");
    const db = c.get("db");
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
    if (expense.type !== "EXPENSE" || expense.closingId !== null)
      return c.json({ error: "Struk tidak dapat diubah" }, 409);

    const key = `expenses/${id}/${crypto.randomUUID()}`;
    const storage = getStorageProvider(c.env, db);
    await storage.put(key, await photo.arrayBuffer(), photo.type);
    let oldReceiptKey: string | null = null;
    try {
      const updated = await db.transaction(async (tx) => {
        const [locked] = await tx
          .select({
            id: expenses.id,
            type: expenses.type,
            closingId: expenses.closingId,
            receiptKey: expenses.receiptKey,
          })
          .from(expenses)
          .where(eq(expenses.id, id))
          .limit(1)
          .for("update");
        if (!locked || locked.type !== "EXPENSE" || locked.closingId !== null) {
          return false;
        }
        oldReceiptKey = locked.receiptKey;
        const [row] = await tx
          .update(expenses)
          .set({ receiptKey: key })
          .where(
            and(
              eq(expenses.id, id),
              eq(expenses.type, "EXPENSE"),
              isNull(expenses.closingId),
            ),
          )
          .returning({ id: expenses.id });
        if (!row) return false;
        await tx.insert(auditLogs).values({
          userId: Number(user.sub),
          action: "UPDATE",
          entity: "expenses",
          entityId: id,
          payload: JSON.stringify({
            receiptKey: key,
            replacedReceiptKey: oldReceiptKey,
          }),
        });
        return true;
      });
      if (!updated) {
        await storage.delete(key).catch(() => {});
        return c.json({ error: "Struk tidak dapat diubah" }, 409);
      }
      if (oldReceiptKey) {
        await storage.delete(oldReceiptKey).catch(() => {});
      }
    } catch (error) {
      await storage.delete(key).catch(() => {});
      throw error;
    }
    return c.json({ data: { receiptKey: key } }, 201);
  },
);

expensesRoute.delete(
  "/:id/receipt",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const { id } = c.req.valid("param");
    const user = c.get("user");
    const db = c.get("db");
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
    if (expense.type !== "EXPENSE" || expense.closingId !== null)
      return c.json({ error: "Struk tidak dapat dihapus" }, 409);

    const outcome = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({
          id: expenses.id,
          type: expenses.type,
          closingId: expenses.closingId,
          receiptKey: expenses.receiptKey,
        })
        .from(expenses)
        .where(eq(expenses.id, id))
        .limit(1)
        .for("update");
      if (!locked || locked.type !== "EXPENSE" || locked.closingId !== null) {
        return { ok: false as const, oldKey: null };
      }
      await tx
        .update(expenses)
        .set({ receiptKey: null })
        .where(eq(expenses.id, id));
      await tx.insert(auditLogs).values({
        userId: Number(user.sub),
        action: "UPDATE",
        entity: "expenses",
        entityId: id,
        payload: JSON.stringify({
          receiptKey: null,
          removedReceiptKey: locked.receiptKey,
        }),
      });
      return { ok: true as const, oldKey: locked.receiptKey };
    });

    if (!outcome.ok) return c.json({ error: "Struk tidak dapat dihapus" }, 409);
    if (outcome.oldKey) {
      const storage = getStorageProvider(c.env, db);
      await storage.delete(outcome.oldKey).catch(() => {});
    }
    return c.json({ ok: true });
  },
);

expensesRoute.get(
  "/profit",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  optionalBranchQuery,
  zValidator(
    "query",
    financeRangeSchema.and(
      z.object({ branchId: z.coerce.number().int().positive().optional() }),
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
    const db = c.get("db");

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

expensesRoute.get(
  "/:id",
  requirePermission(PERMISSIONS.EXP_VIEW_ALL),
  zValidator("param", expenseIdParamSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const user = c.get("user");
    const expense = await getExpenseById(c.get("db"), id);
    if (!expense) {
      return c.json({ error: "Transaksi tidak ditemukan" }, 404);
    }
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    if (!canViewAll && !user.branchIds.includes(expense.branchId)) {
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    }
    return c.json({ data: expense });
  },
);

expensesRoute.patch(
  "/:id",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("param", expenseIdParamSchema),
  zValidator("json", expenseUpdateSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const user = c.get("user");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const result = await updateExpense(c.get("db"), {
      id,
      userId: Number(user.sub),
      canViewAll,
      userBranchIds: user.branchIds,
      body,
    });
    if (result.status === "not_found") {
      return c.json({ error: "Transaksi tidak ditemukan" }, 404);
    }
    if (result.status === "forbidden") {
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    }
    if (result.status === "invalid_branch") {
      return c.json({ error: "Cabang tidak ditemukan" }, 404);
    }
    if (result.status === "work_order_linked") {
      return c.json(
        {
          error:
            "Transaksi dari pekerjaan hanya dapat diubah melalui detail pekerjaan",
        },
        409,
      );
    }
    if (result.status === "closed") {
      return c.json(
        {
          error:
            "Transaksi pada periode yang sudah ditutup tidak dapat diubah",
        },
        409,
      );
    }
    if (result.status === "target_period_closed") {
      return c.json({ error: "Periode transaksi sudah ditutup" }, 409);
    }
    return c.json({ data: result.data });
  },
);

expensesRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.EXP_CREATE),
  zValidator("param", expenseIdParamSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const user = c.get("user");
    const db = c.get("db");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const result = await deleteExpense(db, {
      id,
      userId: Number(user.sub),
      canViewAll,
      userBranchIds: user.branchIds,
    });
    if (result.status === "not_found") {
      return c.json({ error: "Transaksi tidak ditemukan" }, 404);
    }
    if (result.status === "forbidden") {
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    }
    if (result.status === "work_order_linked") {
      return c.json(
        {
          error:
            "Transaksi dari pekerjaan hanya dapat dihapus melalui detail pekerjaan",
        },
        409,
      );
    }
    if (result.status === "closed") {
      return c.json(
        {
          error:
            "Transaksi pada periode yang sudah ditutup tidak dapat dihapus",
        },
        409,
      );
    }
    if (result.receiptKey) {
      await getStorageProvider(c.env, db)
        .delete(result.receiptKey)
        .catch(() => {});
    }
    return c.json({ ok: true });
  },
);

export default expensesRoute;
