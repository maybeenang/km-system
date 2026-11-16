import { useMemo, useState, useDeferredValue } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatRupiah } from "@/lib/format";
import type { WorkOrderItem } from "@/services/work-order-service";
import {
  useAcceptWorkOrderMutation,
  useWorkOrdersInfiniteQuery,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { CreateWorkOrderSheet } from "@/components/work-orders/create-work-order-sheet";
import { WoDetailSheet } from "@/components/work-orders/wo-detail-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { WoFilterSheet } from "@/components/work-orders/wo-filter-sheet";
import { woClientTitle } from "@/components/work-orders/wo-title";
import type { WorkOrderFilters } from "@/hooks/use-work-orders";

export function WorkOrdersPage() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreate = hasPermission(PERMISSIONS.WO_CREATE);
  const userId = user ? Number(user.id ?? 0) : 0;

  const [searchInput, setSearchInput] = useState("");
  const deferredSearch = useDeferredValue(searchInput);
  const [filters, setFilters] = useState<WorkOrderFilters>({});
  const [showFilter, setShowFilter] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [completingWo, setCompletingWo] = useState<WorkOrderItem | null>(null);
  const [rejectingWo, setRejectingWo] = useState<WorkOrderItem | null>(null);
  const acceptWoMutation = useAcceptWorkOrderMutation();
  // Track by id and derive the fresh object from list data so the detail
  // sheet behind the edit sheet updates right after a successful edit.
  const [detailWoId, setDetailWoId] = useState<number | null>(null);

  const activeFilterCount = [
    filters.branchId,
    filters.assignedTo,
    filters.paymentStatus,
    filters.startDate,
    filters.endDate,
  ].filter((v) => v !== undefined).length;

  const queryFilters = useMemo(
    () => ({
      ...filters,
      q: deferredSearch.trim() ? deferredSearch.trim() : undefined,
    }),
    [filters, deferredSearch],
  );

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useWorkOrdersInfiniteQuery(queryFilters, 20);

  const workOrders = data?.pages.flatMap((p) => p.data) ?? [];
  const detailWo =
    detailWoId !== null
      ? (workOrders.find((w) => w.id === detailWoId) ?? null)
      : null;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Semua pekerjaan
          </h1>
        </div>

        {/* Search + filter button */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari plat nomor, kendaraan..."
              className="h-12 rounded-2xl bg-card pl-11"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilter(true)}
            aria-label="Filter pekerjaan"
            className={cn(
              "relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-foreground text-card transition-colors cursor-pointer",
              activeFilterCount > 0 && "bg-primary text-primary-foreground",
            )}
          >
            <SlidersHorizontal className="h-5 w-5" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Create WO */}
        {canCreate && (
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => setShowCreate(true)}
          >
            <Plus className="h-5 w-5" />
            <span>Tambah pekerjaan</span>
          </Button>
        )}

        {/* List */}
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat pekerjaan...
          </p>
        ) : workOrders.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Tidak ada pekerjaan yang cocok dengan filter.
          </SurfaceCard>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {workOrders.map((wo) => (
              <button
                key={wo.id}
                type="button"
                onClick={() => setDetailWoId(wo.id)}
                className="block w-full space-y-2 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="truncate text-sm font-bold text-foreground">
                    {woClientTitle(wo)}
                  </p>
                  {wo.totalAmount !== null && (
                    <span className="shrink-0 text-sm font-extrabold text-foreground">
                      {formatRupiah(wo.totalAmount)}
                    </span>
                  )}
                </div>
                {wo.vehicleInfo && (
                  <p className="truncate text-xs text-muted-foreground">
                    {wo.vehicleInfo}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {wo.plateNumber && (
                    <span className="rounded-md bg-foreground px-2.5 py-0.5 font-mono text-[10px] font-bold text-background">
                      {wo.plateNumber}
                    </span>
                  )}
                  <WorkStatusBadge status={wo.workStatus} />
                  <PaymentStatusBadge status={wo.paymentStatus} />
                  {wo.assignedToName && (
                    <span className="text-xs text-muted-foreground">
                      {wo.assignedToName}
                    </span>
                  )}
                </div>
                {wo.workStatus === "PENDING" && wo.assignedTo === userId && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRejectingWo(wo);
                      }}
                    >
                      Tolak
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={(e) => {
                        e.stopPropagation();
                        acceptWoMutation.mutate(wo.id);
                      }}
                    >
                      <span>Terima tugas</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
                {wo.workStatus === "DOING" && wo.assignedTo === userId && (
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCompletingWo(wo);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Selesaikan</span>
                  </Button>
                )}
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

        <p className="px-1 text-xs text-muted-foreground">
          Status pembayaran tampil setelah pekerjaan selesai. Menandai Lunas
          otomatis mencatat transaksi masuk.
        </p>
      </div>

      <BottomNav />

      <WoFilterSheet
        open={showFilter}
        onOpenChange={setShowFilter}
        filters={filters}
        onApply={setFilters}
      />
      <CreateWorkOrderSheet open={showCreate} onOpenChange={setShowCreate} />
      <WoDetailSheet workOrder={detailWo} onClose={() => setDetailWoId(null)} />
      <CompleteWorkOrderSheet
        workOrder={completingWo}
        onClose={() => setCompletingWo(null)}
      />
      <RejectWorkOrderSheet
        workOrder={rejectingWo}
        onClose={() => setRejectingWo(null)}
      />
    </div>
  );
}
