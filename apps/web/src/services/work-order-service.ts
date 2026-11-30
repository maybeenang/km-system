import type { PaginatedResponse } from "@bengkel/shared";
import type {
  BulkDeleteReceivablesInput,
  BulkMarkHutangInput,
  BulkPaymentInput,
  BulkSettleInput,
  ReassignWorkOrderInput,
  ReceivablesPage,
  CompletedWorkOrdersSummary,
  DashboardWorkSummary,
} from "@bengkel/shared";
import { api } from "@/lib/api";
import { compressImage } from "@/lib/image";
import { useAuthStore } from "@/stores/auth-store";

async function creationKey(
  payload: WorkOrderCreatePayload,
  files?: { before?: File; after?: File },
) {
  const digest = async (data: ArrayBuffer) =>
    Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  const photos = await Promise.all(
    [files?.before, files?.after].map(async (file) =>
      file ? await digest(await file.arrayBuffer()) : null,
    ),
  );
  const fingerprint = await digest(
    new TextEncoder().encode(JSON.stringify({ payload, photos }))
      .buffer as ArrayBuffer,
  );
  const storageKey = `work-order-request:${useAuthStore.getState().user?.id}:${fingerprint}`;
  const fallback = crypto.randomUUID();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as {
      key: string;
      createdAt: number;
    } | null;
    const key =
      saved && Date.now() - saved.createdAt < 7 * 86400_000
        ? saved.key
        : fallback;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        key,
        createdAt: saved?.key === key ? saved.createdAt : Date.now(),
      }),
    );
    return { key, storageKey };
  } catch {
    return { key: fallback, storageKey: null };
  }
}

export type WorkOrderItem = {
  id: number;
  branchId: number;
  clientId: number | null;
  clientName: string | null;
  showroomName: string | null;
  assignedTo: number | null;
  assignedToName: string | null;
  createdBy: number;
  closingId: number | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
  description: string | null;
  /** `null` when the caller lacks `wo-view_price`. */
  totalAmount: number | null;
  paymentStatus: "NA" | "HUTANG" | "LUNAS";
  workStatus: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  rejectReason: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  beforePhotoCount: number;
  afterPhotoCount: number;
};

export type WorkOrderPhoto = {
  id: number;
  type: "BEFORE" | "AFTER";
  storageKey: string;
  mimeType: string;
  createdAt: string;
};

export type WorkOrderCreatePayload = {
  branchId: number;
  clientId: number;
  plateNumber?: string | null;
  vehicleInfo?: string | null;
  description?: string | null;
  totalAmount?: number;
  assignedTo?: number | null;
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
};

export type WorkOrderUpdatePayload = {
  plateNumber?: string | null;
  vehicleInfo?: string | null;
  description?: string | null;
  totalAmount?: number;
  workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
};

export const workOrderService = {
  dashboardSummary: (branchId?: number) =>
    api
      .get<{ data: DashboardWorkSummary }>(
        "/api/work-orders/summary/dashboard",
        { params: { branchId } },
      )
      .then((r) => r.data.data),
  myCompletedSummary: (branchId?: number) =>
    api
      .get<{ data: CompletedWorkOrdersSummary }>(
        "/api/work-orders/summary/me",
        { params: { branchId } },
      )
      .then((r) => r.data.data),
  receivables: (params: {
    branchId?: number;
    startDate?: string;
    endDate?: string;
    paymentStatus?: "NA" | "HUTANG";
    clientId?: number;
    q?: string;
    cursor?: string;
    limit?: number;
  }) =>
    api
      .get<ReceivablesPage>("/api/work-orders/receivables", { params })
      .then((r) => r.data),
  detail: (id: number) =>
    api
      .get<{ data: WorkOrderItem }>(`/api/work-orders/${id}`)
      .then((r) => r.data.data),
  receivablesSummary: (branchId?: number) =>
    api
      .get<{ data: { count: number; total: number | null } }>(
        "/api/work-orders/receivables/summary",
        { params: { branchId } },
      )
      .then((r) => r.data.data),
  bulkPayment: (payload: BulkPaymentInput) =>
    api
      .patch<{ updated: number }>("/api/work-orders/bulk-payment", payload)
      .then((r) => r.data),
  bulkMarkReceivablesHutang: (payload: BulkMarkHutangInput) =>
    api
      .post<{ updated: number }>(
        "/api/work-orders/receivables/bulk-hutang",
        payload,
      )
      .then((r) => r.data),
  bulkDeleteReceivables: (payload: BulkDeleteReceivablesInput) =>
    api
      .post<{ deleted: number }>(
        "/api/work-orders/receivables/bulk-delete",
        payload,
      )
      .then((r) => r.data),
  bulkSettle: (payload: BulkSettleInput) =>
    api
      .post<{ updated: number }>("/api/work-orders/bulk-settle", payload)
      .then((r) => r.data),
  list: (params: {
    branchId?: number;
    clientId?: number;
    workStatus?: WorkOrderItem["workStatus"];
    paymentStatus?: WorkOrderItem["paymentStatus"];
    receivable?: boolean;
    assignedTo?: number;
    startDate?: string;
    endDate?: string;
    q?: string;
    cursor?: number;
    limit?: number;
  }) =>
    api
      .get<PaginatedResponse<WorkOrderItem>>("/api/work-orders", { params })
      .then((r) => r.data),

  /** JSON = assign flow (PENDING). With files = self report (DONE, after required). */
  create: async (
    payload: WorkOrderCreatePayload,
    files?: { before?: File; after?: File },
  ) => {
    const request = await creationKey(payload, files);
    let response;
    if (files?.before || files?.after) {
      const form = new FormData();
      form.append("branchId", String(payload.branchId));
      form.append("clientId", String(payload.clientId));
      if (payload.plateNumber) form.append("plateNumber", payload.plateNumber);
      if (payload.vehicleInfo) form.append("vehicleInfo", payload.vehicleInfo);
      if (payload.description) form.append("description", payload.description);
      if (payload.totalAmount !== undefined)
        form.append("totalAmount", String(payload.totalAmount));
      if (payload.assignedTo)
        form.append("assignedTo", String(payload.assignedTo));
      if (payload.paymentStatus)
        form.append("paymentStatus", payload.paymentStatus);
      if (files.before)
        form.append("before", await compressImage(files.before));
      if (files.after) form.append("after", await compressImage(files.after));
      // Override the instance default `application/json`: axios would otherwise
      // serialize the FormData into JSON and drop the File blobs.
      response = await api
        .post<{ data: WorkOrderItem }>("/api/work-orders", form, {
          headers: {
            "Content-Type": "multipart/form-data",
            "Idempotency-Key": request.key,
          },
        })
        .then((r) => r.data.data);
    } else
      response = await api
        .post<{ data: WorkOrderItem }>("/api/work-orders", payload, {
          headers: { "Idempotency-Key": request.key },
        })
        .then((r) => r.data.data);
    if (request.storageKey) {
      try {
        localStorage.removeItem(request.storageKey);
      } catch {
        /* Storage may be unavailable. */
      }
    }
    return response;
  },

  update: (id: number, payload: WorkOrderUpdatePayload) =>
    api
      .patch<{ data: WorkOrderItem }>(`/api/work-orders/${id}`, payload)
      .then((r) => r.data.data),

  accept: (id: number) =>
    api
      .post<{ data: WorkOrderItem }>(`/api/work-orders/${id}/accept`)
      .then((r) => r.data.data),

  reject: (id: number, reason: string) =>
    api
      .post<{ data: WorkOrderItem }>(`/api/work-orders/${id}/reject`, {
        reason,
      })
      .then((r) => r.data.data),

  reassign: (id: number, payload: ReassignWorkOrderInput) =>
    api
      .post<{ ok: true }>(`/api/work-orders/${id}/reassign`, payload)
      .then((r) => r.data),

  settle: (id: number) =>
    api.post<{ ok: true }>(`/api/work-orders/${id}/settle`).then((r) => r.data),

  uploadPhoto: async (id: number, type: "BEFORE" | "AFTER", file: File) => {
    const form = new FormData();
    form.append("type", type);
    form.append("photo", await compressImage(file));
    return api
      .post<{ data: WorkOrderPhoto }>(`/api/work-orders/${id}/photos`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data.data);
  },

  deletePhoto: (workOrderId: number, photoId: number) =>
    api
      .delete<{ ok: true }>(`/api/work-orders/${workOrderId}/photos/${photoId}`)
      .then((r) => r.data),

  remove: (id: number) =>
    api.delete(`/api/work-orders/${id}`).then((r) => r.data),

  photos: (id: number) =>
    api
      .get<{ data: WorkOrderPhoto[] }>(`/api/work-orders/${id}/photos`)
      .then((r) => r.data.data),
};

export function workOrderPhotoUrl(storageKey: string): string {
  return `${api.defaults.baseURL}/api/files/${storageKey}`;
}
