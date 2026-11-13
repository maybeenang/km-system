import type { PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type WorkOrderItem = {
  id: number;
  branchId: number;
  clientId: number;
  createdBy: number;
  assignedTo: number | null;
  closingId: number | null;
  plateNumber: string;
  vehicleInfo: string | null;
  description: string | null;
  totalAmount: number;
  paymentStatus: "NA" | "HUTANG" | "LUNAS";
  workStatus: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  createdAt: string;
  updatedAt: string;
};

export const workOrderService = {
  list: (params: {
    branchId?: number;
    workStatus?: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
    q?: string;
    cursor?: number;
    limit?: number;
  }) =>
    api
      .get<PaginatedResponse<WorkOrderItem>>("/api/work-orders", { params })
      .then((r) => r.data),
  create: (payload: {
    branchId: number;
    clientId: number;
    plateNumber: string;
    vehicleInfo?: string | null;
    description?: string | null;
    totalAmount: number;
  }) =>
    api
      .post<{ data: WorkOrderItem }>("/api/work-orders", payload)
      .then((r) => r.data.data),
  update: (
    id: number,
    payload: {
      plateNumber?: string;
      vehicleInfo?: string | null;
      description?: string | null;
      totalAmount?: number;
      workStatus?: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
      paymentStatus?: "NA" | "HUTANG" | "LUNAS";
    }
  ) =>
    api
      .patch<{ data: WorkOrderItem }>(`/api/work-orders/${id}`, payload)
      .then((r) => r.data.data),
  remove: (id: number) =>
    api.delete(`/api/work-orders/${id}`).then((r) => r.data),
};
