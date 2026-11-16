import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import type { WorkOrderItem } from "@/services/work-order-service";
import {
  useAcceptWorkOrderMutation,
  useWorkOrdersInfiniteQuery,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateWorkOrderSheet } from "@/components/work-orders/create-work-order-sheet";
import { WoDetailSheet } from "@/components/work-orders/wo-detail-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { WoFilterSheet } from "@/components/work-orders/wo-filter-sheet";
import {
  isWorkOrderBulkSelectable,
  WorkOrderListItem,
} from "@/components/work-orders/work-order-list-item";
import type { WorkOrderFilters } from "@/hooks/use-work-orders";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

type BulkPaymentStatus = "HUTANG" | "LUNAS";

export function WorkOrdersPage() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreate = hasPermission(PERMISSIONS.WO_CREATE);
  const canSetHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canSetLunas = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const canBulkSelect = canSetHutang || canSetLunas;
  const userId = user ? Number(user.id ?? 0) : 0;

  const { params, setFilters: setUrlFilters } = useUrlFilters();
  const searchInput = params.get("q") ?? "";
  const debouncedSearch = useDebouncedValue(searchInput);
  const filters = useMemo<WorkOrderFilters>(() => {
    const paymentStatus = params.get("paymentStatus");
    const workStatus = params.get("workStatus");
    return {
      branchId: positiveIdParam(params, "branchId"),
      assignedTo: positiveIdParam(params, "assignedTo"),
      paymentStatus:
        paymentStatus === "NA" || paymentStatus === "HUTANG" || paymentStatus === "LUNAS"
          ? paymentStatus
          : undefined,
      workStatus:
        workStatus === "PENDING" || workStatus === "ASSIGNED" ||
        workStatus === "DOING" || workStatus === "REJECTED" || workStatus === "DONE"
          ? workStatus
          : undefined,
      startDate: params.get("startDate") || undefined,
      endDate: params.get("endDate") || undefined,
    };
  }, [params]);
  const [showFilter, setShowFilter] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showBulkAction, setShowBulkAction] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<BulkPaymentStatus | null>(null);
  const [completingWo, setCompletingWo] = useState<WorkOrderItem | null>(null);
  const [rejectingWo, setRejectingWo] = useState<WorkOrderItem | null>(null);
  const acceptWoMutation = useAcceptWorkOrderMutation();
  // Track by id and derive the fresh object from list data so the detail
  // sheet behind the edit sheet updates right after a successful edit.
  const [detailWoId, setDetailWoId] = useState<number | null>(null);

  const activeFilterCount = [
    filters.branchId,
    filters.assignedTo,
    filters.workStatus,
    filters.paymentStatus,
    filters.startDate,
    filters.endDate,
  ].filter((v) => v !== undefined).length;

  const queryFilters = useMemo(
    () => ({
      ...filters,
      q: debouncedSearch.trim() ? debouncedSearch.trim() : undefined,
    }),
    [filters, debouncedSearch],
  );

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useWorkOrdersInfiniteQuery(queryFilters, 20);

  const workOrders = data?.pages.flatMap((p) => p.data) ?? [];
  const selectableIds = workOrders
    .filter(isWorkOrderBulkSelectable)
    .map((wo) => wo.id);
  const selectedCount = selectableIds.filter((id) => selectedIds.has(id)).length;
  const allSelected =
    selectableIds.length > 0 && selectedCount === selectableIds.length;
  const cancelSelection = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
    setShowBulkAction(false);
    setBulkStatus(null);
  };
  const toggleSelection = (id: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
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
              onChange={(e) => {
                setUrlFilters({ q: e.target.value });
                setSelectedIds(new Set());
              }}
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

        {canBulkSelect && (isSelecting || workOrders.length > 0) && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {isSelecting
                ? `${selectedCount} pekerjaan dipilih`
                : "Pekerjaan selesai dapat dipilih bersama"}
            </p>
            {isSelecting ? (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={selectableIds.length === 0}
                  onClick={() =>
                    setSelectedIds(allSelected ? new Set() : new Set(selectableIds))
                  }
                >
                  {allSelected ? "Hapus pilihan" : "Pilih yang tampil"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={cancelSelection}
                >
                  Batal
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsSelecting(true)}
              >
                Pilih
              </Button>
            )}
          </div>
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
              <WorkOrderListItem
                key={wo.id}
                workOrder={wo}
                userId={userId}
                isSelecting={isSelecting}
                selected={selectedIds.has(wo.id)}
                acceptPending={acceptWoMutation.isPending}
                onOpen={() => setDetailWoId(wo.id)}
                onToggleSelection={() => toggleSelection(wo.id)}
                onAccept={() => acceptWoMutation.mutate(wo.id)}
                onReject={() => setRejectingWo(wo)}
                onComplete={() => setCompletingWo(wo)}
              />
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

      {isSelecting ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-lg">
          <div className="mx-auto flex max-w-md items-center gap-3">
            <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
              {selectedCount} dipilih
            </span>
            <Button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => setShowBulkAction(true)}
            >
              Ubah pembayaran
            </Button>
          </div>
        </div>
      ) : (
        <BottomNav />
      )}

      <BottomSheet
        open={showBulkAction}
        onOpenChange={setShowBulkAction}
        title="Ubah status pembayaran"
        description={`${selectedCount} pekerjaan dipilih`}
        footer={
          <Button type="button" className="w-full" disabled>
            Simpan perubahan
          </Button>
        }
      >
        <div className="flex flex-col gap-2 pt-2">
          {canSetHutang && (
            <Button
              type="button"
              variant={bulkStatus === "HUTANG" ? "default" : "outline"}
              className="w-full justify-start"
              onClick={() => setBulkStatus("HUTANG")}
            >
              Hutang
            </Button>
          )}
          {canSetLunas && (
            <Button
              type="button"
              variant={bulkStatus === "LUNAS" ? "default" : "outline"}
              className="w-full justify-start"
              onClick={() => setBulkStatus("LUNAS")}
            >
              Lunas
            </Button>
          )}
        </div>
      </BottomSheet>

      <WoFilterSheet
        open={showFilter}
        onOpenChange={setShowFilter}
        filters={filters}
        onApply={(nextFilters) => {
          setUrlFilters({
            branchId: nextFilters.branchId,
            assignedTo: nextFilters.assignedTo,
            workStatus: nextFilters.workStatus,
            paymentStatus: nextFilters.paymentStatus,
            startDate: nextFilters.startDate,
            endDate: nextFilters.endDate,
          });
          setSelectedIds(new Set());
        }}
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
