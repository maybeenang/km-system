import type { PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type ClientItem = {
  id: number;
  name: string;
  showroomName: string | null;
  phone: string | null;
  address: string | null;
  createdAt: string;
};

export const clientService = {
  detail: (id: number) =>
    api
      .get<{ data: ClientItem }>(`/api/clients/${id}`)
      .then((r) => r.data.data),
  list: (params: { q?: string; cursor?: number; limit?: number }) =>
    api
      .get<PaginatedResponse<ClientItem>>("/api/clients", { params })
      .then((r) => r.data),
  create: (payload: {
    name: string;
    showroomName?: string | null;
    phone?: string | null;
    address?: string | null;
  }) =>
    api
      .post<{ data: ClientItem }>("/api/clients", payload)
      .then((r) => r.data.data),
  update: (
    id: number,
    payload: {
      name?: string;
      showroomName?: string | null;
      phone?: string | null;
      address?: string | null;
    },
  ) =>
    api
      .patch<{ data: ClientItem }>(`/api/clients/${id}`, payload)
      .then((r) => r.data.data),
  remove: (id: number) => api.delete(`/api/clients/${id}`).then((r) => r.data),
};
