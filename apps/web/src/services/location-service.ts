import type {
  EmployeeLocation,
  LocationPoint,
  PaginatedResponse,
} from "@bengkel/shared";
import { api } from "@/lib/api";

export const locationService = {
  record: (lat: number, lng: number) =>
    api.post("/api/locations", { lat, lng }),
  list: (branchId?: number, cursor?: number) =>
    api
      .get<PaginatedResponse<EmployeeLocation>>("/api/locations", {
        params: { branchId, cursor, limit: 50 },
      })
      .then((r) => r.data),
  history: (userId: number, date: string, branchId?: number, cursor?: number) =>
    api
      .get<PaginatedResponse<LocationPoint>>(
        `/api/locations/users/${userId}/history`,
        { params: { date, branchId, cursor, limit: 100 } },
      )
      .then((r) => r.data),
};
