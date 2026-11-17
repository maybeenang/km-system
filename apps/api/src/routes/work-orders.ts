import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS, paginationQuerySchema, bulkPaymentSchema, reassignWorkOrderSchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { getStorageProvider } from "../lib/storage";
import {
  bulkUpdatePayment,
  acceptWorkOrder,
  addWorkOrderPhoto,
  createWorkOrder,
  deleteWorkOrder,
  listWorkOrderPhotos,
  listWorkOrders,
  rejectWorkOrder,
  reassignWorkOrder,
  updateWorkOrder,
} from "../services/work-order-service";
import type { AppEnv, JwtUserPayload } from "../types/env";

const createWoSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  clientId: z.coerce.number().int().positive(),
  plateNumber: z.string(),
  vehicleInfo: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  assignedTo: z.coerce.number().int().positive().optional().nullable(),
});

const updateWoSchema = z.object({
  plateNumber: z.string().min(1).optional(),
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
  };
}

woRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      branchId: z.coerce.number().int().positive().optional(),
      workStatus: z
        .enum(["PENDING", "ASSIGNED", "DOING", "REJECTED", "DONE"])
        .optional(),
      paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]).optional(),
      assignedTo: z.coerce.number().int().positive().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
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

    return c.json(
      await listWorkOrders(db, {
        canViewAll,
        userBranchIds: user.branchIds,
        canViewPrice: getWoUserFlags(user).canViewPrice,
        cursor: query.cursor,
        limit: query.limit,
        branchId: query.branchId,
        workStatus: query.workStatus,
        paymentStatus: query.paymentStatus,
        assignedToId: query.assignedTo,
        startDate: query.startDate,
        endDate: query.endDate,
        q: query.q,
      })
    );
  }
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
      return c.json({ error: "Invalid input", issues: parsed.error.issues }, 400);
    }
    input = parsed.data;
  } else {
    const raw = await c.req.json().catch(() => null);
    const parsed = createWoSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: "Invalid input", issues: parsed.error.issues }, 400);
    }
    input = parsed.data;
  }

  if (!user.permissions.includes(PERMISSIONS.WO_CREATE) && user.roleName !== "super-admin") {
    return c.json({ error: "Forbidden: wo-create required" }, 403);
  }

  const res = await createWorkOrder(
    db,
    storage,
    input,
    files,
    { userId: Number(user.sub), ...getWoUserFlags(user) }
  );

  if (res.forbidden) {
    return c.json({ error: "Forbidden: wo-assign required" }, 403);
  }
  if (res.missingAfterPhoto) {
    return c.json(
      { error: "Laporan langsung wajib menyertakan foto after" },
      400
    );
  }
  return c.json({ data: res.data }, 201);
});

woRoute.patch("/bulk-payment", zValidator("json", bulkPaymentSchema), async (c) => {
  const user = c.get("user");
  const { ids, paymentStatus } = c.req.valid("json");
  const permission = paymentStatus === "LUNAS" ? PERMISSIONS.WO_STATUS_LUNAS : PERMISSIONS.WO_STATUS_HUTANG;
  if (user.roleName !== "super-admin" && !user.permissions.includes(permission)) {
    return c.json({ error: "Tidak memiliki izin mengubah status pembayaran" }, 403);
  }
  const allBranches = user.roleName === "super-admin" || user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
  const idJson = JSON.stringify(ids);
  const branches = JSON.stringify(user.branchIds);
  const updated = await bulkUpdatePayment(c.env.DB, ids, paymentStatus, Number(user.sub), allBranches, branches, idJson);
  if (!updated) return c.json({ error: "Pilihan tidak lagi valid, di luar cabang Anda, atau sudah ditutup. Muat ulang daftar." }, 409);
  return c.json({ updated: ids.length });
});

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
  const res = await updateWorkOrder(
    db,
    id,
    Number(user.sub),
    getWoUserFlags(user).canViewPrice,
    body
  );

  if (res.notFound) return c.json({ error: "Work order not found" }, 404);
  if (res.missingAfterPhoto) {
    return c.json(
      { error: "Foto after wajib diisi sebelum menandai selesai" },
      400
    );
  }
  return c.json({ data: res.data });
});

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
      canViewAll: user.roleName === "super-admin" || user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
    });
    if (res.status === "not_found") return c.json({ error: "Pekerjaan tidak ditemukan" }, 404);
    if (res.status === "forbidden") return c.json({ error: "Pekerjaan di luar cabang Anda" }, 403);
    if (res.status === "invalid_state") return c.json({ error: "Pekerjaan tidak lagi dapat ditugaskan ulang" }, 409);
    if (res.status === "same_assignee") return c.json({ error: "Pilih karyawan lain" }, 400);
    if (res.status === "invalid_assignee") return c.json({ error: "Karyawan harus aktif dan terdaftar di cabang pekerjaan" }, 400);
    return c.json({ ok: true });
  },
);

woRoute.post("/:id/accept", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const user = c.get("user");
  const db = drizzle(c.env.DB);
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
  zValidator("json", z.object({ reason: z.string().min(1, "Alasan wajib diisi") })),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const { reason } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);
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
  }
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
    if (!file.type.startsWith("image/")) {
      return c.json({ error: "File harus berupa gambar" }, 400);
    }

    const user = c.get("user");
    const db = drizzle(c.env.DB);
    const storage = getStorageProvider(c.env);
    const res = await addWorkOrderPhoto(
      db,
      storage,
      id,
      Number(user.sub),
      type,
      file
    );

    if (res.status === "not_found") {
      return c.json({ error: "Work order not found" }, 404);
    }
    if (res.status === "forbidden") {
      return c.json({ error: "Tidak berhak mengunggah foto untuk WO ini" }, 403);
    }
    if (res.status === "invalid_state") {
      return c.json({ error: "Work order sudah selesai" }, 400);
    }
    return c.json({ data: res.data }, 201);
  }
);

woRoute.get("/:id/photos", async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const db = drizzle(c.env.DB);
  return c.json({ data: await listWorkOrderPhotos(db, id) });
});

woRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.WO_DELETE),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const user = c.get("user");
    const db = drizzle(c.env.DB);
    const storage = getStorageProvider(c.env);

    const deleted = await deleteWorkOrder(db, storage, id, Number(user.sub));
    if (!deleted) return c.json({ error: "Work order not found" }, 404);

    return c.json({ ok: true });
  }
);

export default woRoute;
