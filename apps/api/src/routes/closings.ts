import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { automaticClosingJobs, branches } from "../db/schema";
import {
  PERMISSIONS,
  paginationQuerySchema,
  closingTransactionsQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { requireBranchQuery } from "../middlewares/branch-query";
import {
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
  "/issues",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  requireBranchQuery,
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive(),
    }),
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    if (!canViewAll && user.branchIds.length === 0)
      return c.json({ data: [], nextCursor: null, hasMore: false });
    const conditions = [eq(automaticClosingJobs.status, "PENDING")];
    if (!canViewAll)
      conditions.push(inArray(automaticClosingJobs.branchId, user.branchIds));
    if (query.branchId)
      conditions.push(eq(automaticClosingJobs.branchId, query.branchId));
    if (query.cursor)
      conditions.push(lt(automaticClosingJobs.id, query.cursor));
    const rows = await drizzle(c.env.DB)
      .select()
      .from(automaticClosingJobs)
      .where(and(...conditions))
      .orderBy(desc(automaticClosingJobs.id))
      .limit(query.limit + 1);
    return c.json(buildPaginatedResponse(rows, query.limit));
  },
);

closingsRoute.get(
  "/",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  requireBranchQuery,
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive(),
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

export default closingsRoute;
