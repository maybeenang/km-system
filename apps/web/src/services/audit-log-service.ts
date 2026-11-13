import type { PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type AuditLogItem = {
  id: number;
  userId: number | null;
  userName: string | null;
  action: string;
  entity: string;
  entityId: number | null;
  payload: string | null;
  createdAt: string;
};

export type AuditLogFilters = {
  startDate?: string;
  endDate?: string;
};

export const auditLogService = {
  list: (filters: AuditLogFilters & { cursor?: number; limit?: number }) =>
    api
      .get<PaginatedResponse<AuditLogItem>>("/api/audit-logs", {
        params: filters,
      })
      .then((r) => r.data),
};
