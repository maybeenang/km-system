import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import {
  PERMISSIONS,
  paginationQuerySchema,
  receivablesQuerySchema,
  bulkPaymentSchema,
  bulkSettleSchema,
  reassignWorkOrderSchema,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { requireBranchQuery } from "../middlewares/branch-query";
import { getStorageProvider } from "../lib/storage";
import { workOrders, userBranches, users } from "../db/schema";
import { workOrderAccess } from "../lib/work-order-access";
import { getDashboardWorkSummary } from "../services/dashboard-service";
import {
  bulkUpdatePayment,
  bulkSettleWorkOrders,
  acceptWorkOrder,
  addWorkOrderPhoto,
  createWorkOrder,
  countMyCompletedThisMonth,
  deleteWorkOrder,
  listWorkOrderPhotos,
  listWorkOrders,
  listReceivables,
  rejectWorkOrder,
  reassignWorkOrder,
  settleWorkOrder,
  receivablesSummary,
  updateWorkOrder,
} from "../services/work-order-service";
import type { AppEnv, JwtUserPayload } from "../types/env";

const createWoSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  clientId: z.coerce.number().int().positive(),
  plateNumber: z
    .string()
    .trim()
    .transform((value) => (value.length > 0 ? value : null))
    .optional()
    .nullable(),
  vehicleInfo: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  assignedTo: z.coerce.number().int().positive().optional().nullable(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
});

const updateWoSchema = z.object({
  plateNumber: z
    .string()
    .trim()
    .transform((value) => (value.length > 0 ? value : null))
    .optional()
    .nullable(),
  vehicleInfo: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  totalAmount: z.number().int().min(0).optional(),
  workStatus: z
    .enum(["PENDING", "ASSIGNED", "DOING", "REJECTED", "DONE"])
    .optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
});

const woRoute = new Hono<AppEnv>();

woRoute.use("*", authMiddleware);

function getWoUserFlags(user: JwtUserPayload) {
  return {
    canAssign:
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.WO_ASSIGN),
    canViewPrice:
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.WO_VIEW_PRICE),
    canEditPrice:
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.WO_EDIT_PRICE),
  };
}

woRoute.get(
  "/summary/me",
  requireBranchQuery,
  zValidator(
    "query",
    z.object({ branchId: z.coerce.number().int().positive() }),
  ),
  async (c) => {
    const access = workOrderAccess(c.get("user"));
    return c.json({
      data: await countMyCompletedThisMonth(
        drizzle(c.env.DB),
        access.userId,
        access.canViewAllBranches,
        c.get("user").branchIds,
        c.req.valid("query").branchId,
      ),
    });
  },
);

woRoute.get(
  "/summary/dashboard",
  requirePermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  requireBranchQuery,
  zValidator(
    "query",
    z.object({ branchId: z.coerce.number().int().positive() }),
  ),
  async (c) => {
    const user = c.get("user");
    const access = workOrderAccess(user);
    return c.json({
      data: await getDashboardWorkSummary(drizzle(c.env.DB), {
        today: new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        }),
        branchId: c.req.valid("query").branchId,
        branchIds: user.branchIds,
        canViewAllBranches: access.canViewAllBranches,
        canViewTeam: access.canViewTeam,
        userId: access.userId,
      }),
    });
  },
);

woRoute.get(
  "/receivables",
  requirePermission(PERMISSIONS.EXP_VIEW_ALL),
  requireBranchQuery,
  zValidator("query", receivablesQuerySchema),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    return c.json(
      await listReceivables(drizzle(c.env.DB), {
        ...query,
        branchIds: user.branchIds,
        canViewAll:
          user.roleName === "super-admin" ||
          user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
        canViewPrice: getWoUserFlags(user).canViewPrice,
      }),
    );
  },
);

woRoute.get(
  "/receivables/summary",
  requirePermission(PERMISSIONS.EXP_VIEW_ALL),
  requireBranchQuery,
  zValidator(
    "query",
    z.object({ branchId: z.coerce.number().int().positive() }),
  ),
  async (c) => {
    const user = c.get("user");
    return c.json({
      data: await receivablesSummary(drizzle(c.env.DB), {
        branchId: c.req.valid("query").branchId,
        branchIds: user.branchIds,
        canViewAll:
          user.roleName === "super-admin" ||
          user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
        canViewPrice: getWoUserFlags(user).canViewPrice,
      }),
    });
  },
);

woRoute.get(
  "/",
  requireBranchQuery,
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive(),
      clientId: z.coerce.number().int().positive().optional(),
      workStatus: z
        .enum(["PENDING", "ASSIGNED", "DOING", "REJECTED", "DONE"])
        .optional(),
      paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
      receivable: z.enum(["true"]).optional(),
      assignedTo: z.coerce.number().int().positive().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      q: z.string().optional(),
    }),
  ),
  async (c) => {
    const user = c.get("user");
    const query = c.req.valid("query");
    const db = drizzle(c.env.DB);
    const access = workOrderAccess(user);

    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

    return c.json(
      await listWorkOrders(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        canViewPrice: getWoUserFlags(user).canViewPrice,
        canViewTeam: access.canViewTeam,
        userId: access.userId,
        cursor: query.cursor,
        limit: query.limit,
        branchId: query.branchId,
        clientId: query.clientId,
        workStatus: query.workStatus,
        paymentStatus: query.paymentStatus,
        receivable: query.receivable === "true",
        assignedToId: query.assignedTo,
        startDate: query.startDate,
        endDate: query.endDate,
        q: query.q,
      }),
    );
  },
);

woRoute.get(
  "/:id",
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const user = c.get("user");
    const access = workOrderAccess(user);
    const result = await listWorkOrders(drizzle(c.env.DB), {
      id: c.req.valid("param").id,
      canViewAll:
        user.roleName === "super-admin" ||
        user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
      userBranchIds: user.branchIds,
      canViewPrice: getWoUserFlags(user).canViewPrice,
      canViewTeam: access.canViewTeam,
      userId: access.userId,
      limit: 1,
    });
    const workOrder = result.data[0];
    if (!workOrder) return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
    return c.json({ data: workOrder });
  },
);

woRoute.post("/", async (c) => {
  const user = c.get("user");
  const db = drizzle(c.env.DB);
  const storage = getStorageProvider(c.env);
  const contentType = c.req.header("content-type") ?? "";

  let input: z.infer<typeof createWoSchema>;
  let files: { before?: File; after?: File } | undefined;

  if (contentType.includes("multipart/form-data")) {
    const parsedBody = await c.req.parseBody();
    const asRecord: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsedBody)) {
      if (typeof v === "string") asRecord[k] = v;
      if (v instanceof File && v.size > 0) {
        if (k === "before") files = { ...files, before: v };
        if (k === "after") files = { ...files, after: v };
      }
    }
    const parsed = createWoSchema.safeParse(asRecord);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid input", issues: parsed.error.issues },
        400,
      );
    }
    input = parsed.data;
  } else {
    const raw = await c.req.json().catch(() => null);
    const parsed = createWoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid input", issues: parsed.error.issues },
        400,
      );
    }
    input = parsed.data;
  }

  if (
    !user.permissions.includes(PERMISSIONS.WO_CREATE) &&
    user.roleName !== "super-admin"
  ) {
    return c.json({ error: "Forbidden: wo-create required" }, 403);
  }

  for (const file of [files?.before, files?.after]) {
    if (
      file &&
      (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 10 * 1024 * 1024)
    )
      return c.json(
        {
          error: "Foto harus JPEG, PNG, atau WebP dengan ukuran maksimal 10 MB",
        },
        400,
      );
  }

  const access = workOrderAccess(user);
  const plateNumber = input.plateNumber ?? null;
  const isAssignFlow = Boolean(
    input.assignedTo && input.assignedTo !== access.userId,
  );
  if (!isAssignFlow && !plateNumber) {
    return c.json(
      { error: "Plat nomor wajib diisi untuk laporan langsung" },
      400,
    );
  }
  const normalizedInput = { ...input, plateNumber };
  if (input.paymentStatus && input.paymentStatus !== "NA") {
    if (input.assignedTo && input.assignedTo !== access.userId)
      return c.json(
        {
          error: "Status pembayaran hanya dapat dipilih untuk laporan sendiri",
        },
        400,
      );
    const permission =
      input.paymentStatus === "LUNAS"
        ? PERMISSIONS.WO_STATUS_LUNAS
        : PERMISSIONS.WO_STATUS_HUTANG;
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(permission)
    )
      return c.json({ error: `Forbidden: ${permission} required` }, 403);
  }
  if (!access.canViewAllBranches && !user.branchIds.includes(input.branchId))
    return c.json({ error: "Cabang di luar akses Anda" }, 403);
  if (input.assignedTo && input.assignedTo !== access.userId) {
    if (!access.canManage)
      return c.json({ error: "Forbidden: wo-assign required" }, 403);
    const [member] = await db
      .select({ id: users.id })
      .from(userBranches)
      .innerJoin(users, eq(users.id, userBranches.userId))
      .where(
        and(
          eq(userBranches.branchId, input.branchId),
          eq(users.id, input.assignedTo),
          eq(users.isActive, true),
        ),
      )
      .limit(1);
    if (!member)
      return c.json(
        { error: "Karyawan harus aktif dan terdaftar di cabang pekerjaan" },
        400,
      );
  }

  const requestKey = c.req.header("Idempotency-Key");
  if (requestKey && !z.string().uuid().safeParse(requestKey).success)
    return c.json({ error: "Idempotency-Key harus berupa UUID" }, 400);
  let requestHash: string | undefined;
  if (requestKey) {
    const hash = async (data: ArrayBuffer) =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
    const photoHashes = await Promise.all(
      [files?.before, files?.after].map(async (file) =>
        file
          ? { type: file.type, hash: await hash(await file.arrayBuffer()) }
          : null,
      ),
    );
    requestHash = await hash(
      new TextEncoder().encode(JSON.stringify({ input: normalizedInput, photoHashes }))
        .buffer as ArrayBuffer,
    );
  }

  const res = await createWorkOrder(db, storage, normalizedInput, files, {
    userId: Number(user.sub),
    ...getWoUserFlags(user),
    requestKey,
    requestHash,
  });

  if (res.requestConflict)
    return c.json(
      { error: "Kunci permintaan sudah dipakai untuk data berbeda" },
      409,
    );
  if (res.closed)
    return c.json({ error: "Periode pekerjaan sudah ditutup" }, 409);

  if (res.forbidden) {
    return c.json({ error: "Forbidden: wo-assign required" }, 403);
  }
  if (res.missingAfterPhoto) {
    return c.json(
      { error: "Laporan langsung wajib menyertakan foto after" },
      400,
    );
  }
  return c.json({ data: res.data }, res.replayed ? 200 : 201);
});

woRoute.post(
  "/bulk-settle",
  requirePermission(PERMISSIONS.WO_STATUS_LUNAS),
  zValidator("json", bulkSettleSchema),
  async (c) => {
    const user = c.get("user");
    const { ids, branchId } = c.req.valid("json");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const ok = await bulkSettleWorkOrders(
      c.env.DB,
      ids,
      Number(user.sub),
      canViewAll,
      user.branchIds,
      branchId,
    );
    if (!ok)
      return c.json(
        {
          error:
            "Sebagian piutang tidak lagi valid, sudah lunas, atau di luar cabang Anda. Muat ulang daftar.",
        },
        409,
      );
    return c.json({ updated: ids.length });
  },
);

woRoute.patch(
  "/bulk-payment",
  zValidator("json", bulkPaymentSchema),
  async (c) => {
    const user = c.get("user");
    const { ids, paymentStatus, branchId } = c.req.valid("json");
    const permission =
      paymentStatus === "LUNAS"
        ? PERMISSIONS.WO_STATUS_LUNAS
        : PERMISSIONS.WO_STATUS_HUTANG;
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(permission)
    ) {
      return c.json(
        { error: "Tidak memiliki izin mengubah status pembayaran" },
        403,
      );
    }
    const allBranches =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const idJson = JSON.stringify(ids);
    const branches = JSON.stringify(user.branchIds);
    const updated = await bulkUpdatePayment(
      c.env.DB,
      ids,
      paymentStatus,
      Number(user.sub),
      allBranches,
      branches,
      idJson,
      branchId,
    );
    if (!updated)
      return c.json(
        {
          error:
            "Pilihan tidak lagi valid, di luar cabang Anda, atau sudah ditutup. Muat ulang daftar.",
        },
        409,
      );
    return c.json({ updated: ids.length });
  },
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
      return c.json({ error: "Forbidden: wo-edit_price required" }, 403);
    }
    if (
      body.paymentStatus === "HUTANG" &&
      !user.permissions.includes(PERMISSIONS.WO_STATUS_HUTANG)
    ) {
      return c.json({ error: "Forbidden: wo-status_hutang required" }, 403);
    }
    if (
      body.paymentStatus === "LUNAS" &&
      !user.permissions.includes(PERMISSIONS.WO_STATUS_LUNAS)
    ) {
      return c.json({ error: "Forbidden: wo-status_lunas required" }, 403);
    }
  }

  const db = drizzle(c.env.DB);
  const [existing] = await db
    .select({
      branchId: workOrders.branchId,
      closingId: workOrders.closingId,
      assignedTo: workOrders.assignedTo,
      createdBy: workOrders.createdBy,
      plateNumber: workOrders.plateNumber,
      workStatus: workOrders.workStatus,
      paymentStatus: workOrders.paymentStatus,
    })
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!existing) return c.json({ error: "Work order not found" }, 404);
  const nextPlateNumber =
    body.plateNumber !== undefined ? body.plateNumber : existing.plateNumber;
  if (body.workStatus === "DONE" && !nextPlateNumber) {
    return c.json(
      { error: "Plat nomor wajib diisi untuk menyelesaikan pekerjaan" },
      400,
    );
  }
  if (
    existing.workStatus === "DONE" &&
    existing.plateNumber &&
    body.plateNumber === null
  ) {
    return c.json({ error: "Plat nomor wajib diisi" }, 400);
  }
  if (
    user.roleName !== "super-admin" &&
    !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
    !user.branchIds.includes(existing.branchId)
  )
    return c.json({ error: "Cabang di luar akses Anda" }, 403);
  const paymentOnly = body.paymentStatus !== undefined && Object.keys(body).every((key) => key === "paymentStatus");
  if (existing.closingId !== null && !paymentOnly)
    return c.json({ error: "Pekerjaan sudah masuk tutup buku" }, 409);
  if (
    (body.paymentStatus ?? existing.paymentStatus) !== "NA" &&
    (body.workStatus ?? existing.workStatus) !== "DONE"
  )
    return c.json(
      {
        error:
          "Status pembayaran hanya dapat ditetapkan setelah pekerjaan selesai",
      },
      409,
    );
  const access = workOrderAccess(user);
  const changesWorkData =
    body.plateNumber !== undefined ||
    body.vehicleInfo !== undefined ||
    body.description !== undefined ||
    body.workStatus !== undefined;
  if (
    !access.canView(existing) ||
    (changesWorkData && !access.canEdit(existing))
  )
    return c.json({ error: "Tidak berhak mengubah pekerjaan ini" }, 403);
  if (
    body.paymentStatus === "NA" &&
    existing.paymentStatus !== "NA" &&
    user.roleName !== "super-admin" &&
    !user.permissions.includes(PERMISSIONS.WO_STATUS_HUTANG) &&
    !user.permissions.includes(PERMISSIONS.WO_STATUS_LUNAS)
  )
    return c.json(
      { error: "Tidak memiliki izin mengubah status pembayaran" },
      403,
    );
  if (
    body.workStatus &&
    body.workStatus !== existing.workStatus &&
    (existing.workStatus !== "DOING" ||
      body.workStatus !== "DONE" ||
      existing.assignedTo !== access.userId)
  )
    return c.json({ error: "Perubahan status pekerjaan tidak diizinkan" }, 409);
  const res = await updateWorkOrder(
    c.env.DB,
    id,
    Number(user.sub),
    getWoUserFlags(user).canViewPrice,
    body,
    {
      workStatus: existing.workStatus,
      assignedTo: existing.assignedTo,
      createdBy: existing.createdBy,
      paymentStatus: existing.paymentStatus,
    },
  );

  if (res.notFound) return c.json({ error: "Work order not found" }, 404);
  if (res.conflict)
    return c.json(
      { error: "Pekerjaan atau transaksi terkait sudah ditutup atau berubah" },
      409,
    );
  if (res.missingAfterPhoto) {
    return c.json(
      { error: "Foto after wajib diisi sebelum menandai selesai" },
      400,
    );
  }
  return c.json({ data: res.data });
});

woRoute.post(
  "/:id/settle",
  requirePermission(PERMISSIONS.WO_STATUS_LUNAS),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const user = c.get("user");
    const canViewAll =
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    const ok = await settleWorkOrder(
      c.env.DB,
      c.req.valid("param").id,
      Number(user.sub),
      canViewAll,
      user.branchIds,
    );
    if (!ok)
      return c.json(
        { error: "Piutang tidak tersedia atau sudah dilunasi" },
        409,
      );
    return c.json({ ok: true });
  },
);

woRoute.post(
  "/:id/reassign",
  requirePermission(PERMISSIONS.WO_ASSIGN),
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  zValidator("json", reassignWorkOrderSchema),
  async (c) => {
    const user = c.get("user");
    const { id } = c.req.valid("param");
    const { assignedTo } = c.req.valid("json");
    const res = await reassignWorkOrder(drizzle(c.env.DB), id, assignedTo, {
      userId: Number(user.sub),
      branchIds: user.branchIds,
      canViewAll:
        user.roleName === "super-admin" ||
        user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
    });
    if (res.status === "not_found")
      return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
    if (res.status === "forbidden")
      return c.json({ error: "Pekerjaan di luar cabang Anda" }, 403);
    if (res.status === "invalid_state")
      return c.json(
        { error: "Pekerjaan tidak lagi dapat ditugaskan ulang" },
        409,
      );
    if (res.status === "same_assignee")
      return c.json({ error: "Pilih karyawan lain" }, 400);
    if (res.status === "invalid_assignee")
      return c.json(
        { error: "Karyawan harus aktif dan terdaftar di cabang pekerjaan" },
        400,
      );
    return c.json({ ok: true });
  },
);

woRoute.post("/:id/accept", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const user = c.get("user");
  const db = drizzle(c.env.DB);
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!wo || !workOrderAccess(user).canView(wo))
    return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
  const res = await acceptWorkOrder(db, id, Number(user.sub));

  if (res.status === "not_found") {
    return c.json({ error: "Work order not found" }, 404);
  }
  if (res.status === "forbidden") {
    return c.json({ error: "Hanya penerima tugas yang dapat menerima" }, 403);
  }
  if (res.status === "invalid_state") {
    return c.json({ error: "Work order tidak dalam status PENDING" }, 400);
  }
  return c.json({ data: res.data });
});

woRoute.post(
  "/:id/reject",
  zValidator(
    "json",
    z.object({ reason: z.string().min(1, "Alasan wajib diisi") }),
  ),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const { reason } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);
    const [wo] = await db
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1);
    if (!wo || !workOrderAccess(user).canView(wo))
      return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
    const res = await rejectWorkOrder(db, id, Number(user.sub), reason);

    if (res.status === "not_found") {
      return c.json({ error: "Work order not found" }, 404);
    }
    if (res.status === "forbidden") {
      return c.json({ error: "Hanya penerima tugas yang dapat menolak" }, 403);
    }
    if (res.status === "invalid_state") {
      return c.json({ error: "Work order tidak dalam status PENDING" }, 400);
    }
    return c.json({ data: res.data });
  },
);

woRoute.post(
  "/:id/photos",
  zValidator("form", z.object({ type: z.enum(["BEFORE", "AFTER"]) })),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const { type } = c.req.valid("form");
    const body = await c.req.parseBody();
    const file = body.photo;

    if (!(file instanceof File) || file.size === 0) {
      return c.json({ error: "Foto wajib diunggah" }, 400);
    }
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      return c.json(
        {
          error: "Foto harus JPEG, PNG, atau WebP dengan ukuran maksimal 10 MB",
        },
        400,
      );
    }

    const user = c.get("user");
    const db = drizzle(c.env.DB);
    const [wo] = await db
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1);
    if (!wo || !workOrderAccess(user).canView(wo))
      return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
    const storage = getStorageProvider(c.env);
    const res = await addWorkOrderPhoto(
      db,
      storage,
      id,
      Number(user.sub),
      type,
      file,
      workOrderAccess(user).canManage,
    );

    if (res.status === "not_found") {
      return c.json({ error: "Work order not found" }, 404);
    }
    if (res.status === "forbidden") {
      return c.json(
        { error: "Tidak berhak mengunggah foto untuk WO ini" },
        403,
      );
    }
    if (res.status === "invalid_state") {
      return c.json({ error: "Work order sudah selesai" }, 400);
    }
    return c.json({ data: res.data }, 201);
  },
);

woRoute.get("/:id/photos", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const db = drizzle(c.env.DB);
  const [wo] = await db
    .select()
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!wo || !workOrderAccess(c.get("user")).canView(wo))
    return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
  return c.json({ data: await listWorkOrderPhotos(db, id) });
});

woRoute.delete("/:id", requirePermission(PERMISSIONS.WO_DELETE), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const user = c.get("user");
  const db = drizzle(c.env.DB);
  const storage = getStorageProvider(c.env);

  const [existing] = await db
    .select({ branchId: workOrders.branchId, closingId: workOrders.closingId })
    .from(workOrders)
    .where(eq(workOrders.id, id))
    .limit(1);
  if (!existing) return c.json({ error: "Work order not found" }, 404);
  if (
    user.roleName !== "super-admin" &&
    !user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) &&
    !user.branchIds.includes(existing.branchId)
  )
    return c.json({ error: "Cabang di luar akses Anda" }, 403);
  if (existing.closingId !== null)
    return c.json({ error: "Pekerjaan sudah masuk tutup buku" }, 409);

  const deleted = await deleteWorkOrder(db, storage, id, Number(user.sub));
  if (!deleted) return c.json({ error: "Work order not found" }, 404);

  return c.json({ ok: true });
});

export default woRoute;
