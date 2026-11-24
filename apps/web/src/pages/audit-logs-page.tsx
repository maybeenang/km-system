import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AuditLogItem } from "@/services/audit-log-service";
import { useAuditLogsInfiniteQuery } from "@/hooks/use-audit-logs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { AuditDetailSheet } from "@/components/audit-logs/audit-detail-sheet";
import { formatDateTime } from "@/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";

export function AuditLogsPage() {
  const { params, setFilters } = useUrlFilters();
  const startDate = params.get("startDate") ?? "";
  const endDate = params.get("endDate") ?? "";
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const {
    data,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useAuditLogsInfiniteQuery({
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  });

  const logs = data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="space-y-1">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Audit log
          </h1>
          <p className="text-sm text-muted-foreground">
            Catatan permanen. Tidak ada yang bisa mengubah atau menghapusnya.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="startDate" className="text-xs text-muted-foreground">
              Dari tanggal
            </Label>
            <Input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setFilters({ startDate: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="endDate" className="text-xs text-muted-foreground">
              Sampai tanggal
            </Label>
            <Input
              id="endDate"
              type="date"
              value={endDate}
              onChange={(e) => setFilters({ endDate: e.target.value })}
            />
          </div>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat audit log...
          </p>
        ) : logs.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Belum ada catatan audit log.
          </SurfaceCard>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {logs.map((log) => (
              <button
                key={log.id}
                type="button"
                onClick={() => setSelectedLog(log)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                      {log.action}
                    </span>
                    <span className="truncate text-sm font-bold text-foreground">
                      {log.entity}
                      {log.entityId !== null ? ` #${log.entityId}` : ""}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {log.userName ?? "Sistem"} · {formatDateTime(log.createdAt)} WIB
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </SurfaceCard>
        )}

        {hasNextPage && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={isFetchingNextPage}
            onClick={() => fetchNextPage()}
          >
            {isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
          </Button>
        )}

        <AuditDetailSheet
          log={selectedLog}
          onClose={() => setSelectedLog(null)}
        />
      </div>
    </div>
  );
}
