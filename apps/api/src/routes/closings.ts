import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { branches } from "../db/schema";
import {
  PERMISSIONS,
  paginationQuerySchema,
  closingTransactionsQuerySchema,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  closeMonthlyPeriod,
  closingPreview,
  listClosings,
  getClosingDetail,
  listClosingTransactions,
} from "../services/closing-service";
import type { AppEnv } from "../types/env";

const closingsRoute = new Hono<AppEnv>();
const periodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format periode YYYY-MM");

closingsRoute.use("*", authMiddleware);

closingsRoute.get(
  "/",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive().optional(),
    }),
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    const result = await listClosings(db, {
      canViewAll,
      userBranchIds: user.branchIds,
      ...query,
    });

    return c.json(result);
  },
);

closingsRoute.get(
  "/preview",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator(
    "query",
    z.object({
      branchId: z.coerce.number().int().positive(),
      period: periodSchema,
    }),
  ),
  async (c) => {
    const { branchId, period } = c.req.valid("query");
    const user = c.get("user");
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
      !user.branchIds.includes(branchId)
    )
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const [branch] = await drizzle(c.env.DB)
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return c.json({ error: "Cabang tidak ditemukan" }, 404);
    return c.json({ data: await closingPreview(c.env.DB, branchId, period) });
  },
);

closingsRoute.get(
  "/:id/transactions",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  zValidator("query", closingTransactionsQuerySchema),
  async (c) => {
    const user = c.get("user");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const db = drizzle(c.env.DB);
    const id = c.req.valid("param").id;
    const closing = await getClosingDetail(db, id, canViewAll, user.branchIds);
    if (!closing) return c.json({ error: "Rekapan tidak ditemukan" }, 404);
    const { cursor, limit } = c.req.valid("query");
    return c.json(
      await listClosingTransactions(db, id, closing.branchId, cursor, limit),
    );
  },
);

closingsRoute.get(
  "/:id",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const user = c.get("user");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const detail = await getClosingDetail(
      drizzle(c.env.DB),
      c.req.valid("param").id,
      canViewAll,
      user.branchIds,
    );
    if (!detail) return c.json({ error: "Rekapan tidak ditemukan" }, 404);
    return c.json({ data: detail });
  },
);

closingsRoute.post(
  "/",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator(
    "json",
    z.object({
      branchId: z.number().int().positive(),
      period: periodSchema,
      expected: z.object({
        totalJobs: z.number().int().nonnegative(),
        totalIncome: z.number().int().nonnegative(),
        totalExpense: z.number().int().nonnegative(),
      }),
    }),
  ),
  async (c) => {
    const { branchId, period, expected } = c.req.valid("json");
    const user = c.get("user");
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
      !user.branchIds.includes(branchId)
    )
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const [branch] = await drizzle(c.env.DB)
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return c.json({ error: "Cabang tidak ditemukan" }, 404);
    const currentPeriod = new Date()
      .toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })
      .slice(0, 7);
    if (period >= currentPeriod)
      return c.json({ error: "Bulan belum berakhir" }, 400);

    const created = await closeMonthlyPeriod(c.env.DB, {
      branchId,
      period,
      userId: Number(user.sub),
      expected,
    });

    if (!created)
      return c.json(
        {
          error:
            "Periode sudah ditutup, ada pekerjaan tanpa tanggal selesai, atau ringkasan berubah. Muat ulang.",
        },
        409,
      );

    return c.json({ data: created }, 201);
  },
);

export default closingsRoute;
