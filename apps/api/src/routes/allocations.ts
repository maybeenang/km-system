import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { eq } from "drizzle-orm";
import {
  PERMISSIONS,
  validateAllocation,
  type AllocationConfiguration,
} from "@bengkel/shared";
import { branches } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  calculatePeriod,
  getAllocationEditor,
  getAllocationInputs,
  getAllocationReport,
  jakartaToday,
  saveAllocationConfiguration,
} from "../services/allocation-service";
import type { AppEnv, JwtUserPayload } from "../types/env";

const route = new Hono<AppEnv>();
const branchSchema = z.object({ branchId: z.coerce.number().int().positive() });
const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const definitionSchema = z
  .unknown()
  .superRefine((value, ctx) => {
    try {
      validateAllocation(value as AllocationConfiguration);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          error instanceof Error ? error.message : "Konfigurasi tidak valid",
      });
    }
  })
  .transform((value) => value as AllocationConfiguration);
const canAccess = (user: JwtUserPayload, branchId: number) =>
  user.roleName === "super-admin" ||
  user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) ||
  user.branchIds.includes(branchId);

route.use("*", authMiddleware);
route.get(
  "/editor",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator("query", branchSchema),
  async (c) => {
    const { branchId } = c.req.valid("query");
    if (!canAccess(c.get("user"), branchId))
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const db = c.get("db");
    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return c.json({ error: "Cabang tidak ditemukan" }, 404);
    return c.json({ data: await getAllocationEditor(db, branchId) });
  },
);
route.get(
  "/",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator("query", branchSchema.extend({ period: periodSchema })),
  async (c) => {
    const { branchId, period } = c.req.valid("query");
    if (!canAccess(c.get("user"), branchId))
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    if (period > jakartaToday().slice(0, 7))
      return c.json({ error: "Periode belum tersedia" }, 400);
    const db = c.get("db");
    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return c.json({ error: "Cabang tidak ditemukan" }, 404);
    return c.json({
      data: await getAllocationReport(db, branchId, period),
    });
  },
);
route.put(
  "/",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  zValidator(
    "json",
    branchSchema.extend({
      configuration: definitionSchema,
      expectedRevision: z.number().int().positive().nullable(),
    }),
  ),
  async (c) => {
    const { branchId, configuration, expectedRevision } = c.req.valid("json");
    const user = c.get("user");
    if (!canAccess(user, branchId))
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const db = c.get("db");
    const today = jakartaToday();
    const period = today.slice(0, 7);
    const inputs = await getAllocationInputs(db, branchId, period);
    try {
      calculatePeriod(
        period,
        configuration,
        inputs.income,
        inputs.jobs,
        `${period}-31`,
      );
    } catch (error) {
      return c.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Konfigurasi tidak dapat dihitung",
        },
        400,
      );
    }
    const saved = await saveAllocationConfiguration(
      db,
      branchId,
      Number(user.sub),
      configuration,
      expectedRevision,
    );
    if (!saved)
      return c.json(
        {
          error:
            "Konfigurasi berubah atau periode sudah ditutup. Muat ulang dan coba lagi.",
        },
        409,
      );
    return c.json({ data: await getAllocationEditor(db, branchId) });
  },
);
route.post(
  "/simulate",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  zValidator("json", branchSchema.extend({ configuration: definitionSchema })),
  async (c) => {
    const { branchId, configuration } = c.req.valid("json");
    if (!canAccess(c.get("user"), branchId))
      return c.json({ error: "Cabang di luar akses Anda" }, 403);
    const db = c.get("db");
    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return c.json({ error: "Cabang tidak ditemukan" }, 404);
    const today = jakartaToday();
    const inputs = await getAllocationInputs(db, branchId, today.slice(0, 7));
    try {
      return c.json({
        data: calculatePeriod(
          today.slice(0, 7),
          configuration,
          inputs.income,
          inputs.jobs,
          today,
        ),
      });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : "Simulasi gagal" },
        400,
      );
    }
  },
);
export default route;
