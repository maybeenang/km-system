import { useInfiniteQuery } from "@tanstack/react-query";
import {
  auditLogService,
  type AuditLogFilters,
} from "@/services/audit-log-service";

export function useAuditLogsInfiniteQuery(
  filters: AuditLogFilters,
  limit = 20
) {
  return useInfiniteQuery({
    queryKey: ["audit-logs", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      auditLogService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
