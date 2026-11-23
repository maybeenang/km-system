import type { BranchMember, PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type Branch = {
  id: number;
  name: string;
  sortOrder: number;
  createdAt: string;
};

export const branchService = {
  list: (cursor?: number, limit = 20) =>
    api
      .get<PaginatedResponse<Branch>>("/api/branches", {
        params: { cursor, limit },
      })
      .then((r) => r.data),
  create: (payload: { name: string }) =>
    api
      .post<{ data: Branch }>("/api/branches", payload)
      .then((r) => r.data.data),
  update: (id: number, payload: { name: string; sortOrder?: number }) =>
    api
      .patch<{ data: Branch }>(`/api/branches/${id}`, payload)
      .then((r) => r.data.data),
  remove: (id: number) => api.delete(`/api/branches/${id}`).then((r) => r.data),
  members: (branchId: number) =>
    api
      .get<{ data: BranchMember[] }>(`/api/branches/${branchId}/members`)
      .then((r) => r.data.data),
};
