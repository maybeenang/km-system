import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import {
  useBulkSettleMutation,
  useWorkOrdersInfiniteQuery,
  useSettleWorkOrderMutation,
  useReceivablesSummary,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { formatRupiah } from "@/lib/format";
import { getApiErrorMessage } from "@/lib/error";
import { cn } from "@/lib/utils";
import type { WorkOrderItem } from "@/services/work-order-service";
import { woClientTitle } from "@/lib/format";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SurfaceCard } from "@/components/ui/surface-card";

type Props = {
  branchId?: number;
  selecting: boolean;
  onSelectingChange: (selecting: boolean) => void;
};

function groupByClient(items: WorkOrderItem[]) {
  const groups = new Map<number, WorkOrderItem[]>();
  for (const item of items) {
    const group = groups.get(item.clientId) ?? [];
    group.push(item);
    groups.set(item.clientId, group);
  }
  return [...groups.entries()].map(([clientId, workOrders]) => ({
    clientId,
    workOrders,
  }));
}

export function ReceivablesPanel({
  branchId,
  selecting,
  onSelectingChange,
}: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canSettle = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useWorkOrdersInfiniteQuery({
    branchId,
    workStatus: "DONE",
    receivable: true,
  });
  const summary = useReceivablesSummary(branchId);
  const [selected, setSelected] = useState<WorkOrderItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const mutation = useSettleWorkOrderMutation(() => setSelected(null));
  const bulk = useBulkSettleMutation(() => {
    setBulkOpen(false);
    setSelectedIds(new Set());
    onSelectingChange(false);
  });
  const items = data?.pages.flatMap((page) => page.data) ?? [];
  const clientGroups = groupByClient(items);
  const selectedItems = items.filter((item) => selectedIds.has(item.id));
  const allDisplayedSelected =
    items.length > 0 &&
    items.slice(0, 500).every((item) => selectedIds.has(item.id));
  const selectedTotal = selectedItems.every((item) => item.totalAmount !== null)
    ? selectedItems.reduce((sum, item) => sum + (item.totalAmount ?? 0), 0)
    : null;

  useEffect(() => {
    setSelectedIds(new Set());
    setBulkOpen(false);
    onSelectingChange(false);
    return () => {};
  }, [branchId]);

  useEffect(() => {
    if (!data) return;
    const available = new Set(
      data.pages.flatMap((page) => page.data.map((item) => item.id)),
    );
    setSelectedIds((previous) => {
      const remaining = new Set(
        [...previous].filter((id) => available.has(id)),
      );
      return remaining.size === previous.size ? previous : remaining;
    });

    return () => {};
  }, [data]);

  const cancelSelection = () => {
    setSelectedIds(new Set());
    setBulkOpen(false);
    bulk.reset();
    onSelectingChange(false);
  };
  const toggle = (id: number) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < 500) next.add(id);
      return next;
    });

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-base font-bold">Piutang</h2>
      {summary.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat ringkasan piutang.</AlertDescription>
        </Alert>
      ) : (
        summary.data && (
          <div>
            <p className="text-sm text-muted-foreground">
              {summary.data.count} pekerjaan belum lunas
            </p>
            {summary.data.total !== null && (
              <p className="font-display text-[40px] font-bold text-foreground">
                {formatRupiah(summary.data.total)}
              </p>
            )}
          </div>
        )
      )}

      {canSettle && (selecting || items.length > 0) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {selecting
              ? `${selectedItems.length} piutang dipilih`
              : "Piutang dapat dipilih bersama"}
          </p>
          {selecting ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={items.length === 0 || bulk.isPending}
                onClick={() =>
                  setSelectedIds(
                    allDisplayedSelected
                      ? new Set()
                      : new Set(items.slice(0, 500).map((item) => item.id)),
                  )
                }
              >
                {allDisplayedSelected ? "Hapus pilihan" : "Pilih yang tampil"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={bulk.isPending}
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
              onClick={() => onSelectingChange(true)}
            >
              Pilih
            </Button>
          )}
        </div>
      )}
      {selecting && items.length > 500 && (
        <p className="text-xs text-muted-foreground">
          Maksimal 500 piutang dapat dipilih dalam satu kali pelunasan.
        </p>
      )}
      {isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat piutang.</AlertDescription>
        </Alert>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Memuat piutang...</p>
      ) : items.length === 0 ? (
        <SurfaceCard className="p-5 text-sm text-muted-foreground">
          Tidak ada piutang.
        </SurfaceCard>
      ) : (
        <div className="flex flex-col gap-4">
          {clientGroups.map(({ clientId, workOrders }) => (
            <SurfaceCard key={clientId}>
              <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">
                    {workOrders[0].clientName || "Client"}
                  </p>
                  {workOrders[0].showroomName && (
                    <p className="truncate text-xs text-muted-foreground">
                      {workOrders[0].showroomName}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  {workOrders.every((item) => item.totalAmount !== null) && (
                    <p className="font-display text-lg font-bold text-warning">
                      {formatRupiah(
                        workOrders.reduce(
                          (sum, item) => sum + (item.totalAmount ?? 0),
                          0,
                        ),
                      )}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {workOrders.length} pekerjaan dimuat
                  </p>
                </div>
              </div>
              <div className="divide-y divide-border">
                {workOrders.map((item) => {
                  const checked = selectedIds.has(item.id);
                  const disabled =
                    bulk.isPending || (!checked && selectedIds.size >= 500);
                  return (
                    <div
                      key={item.id}
                      role={selecting ? "checkbox" : "button"}
                      tabIndex={!selecting || !disabled ? 0 : undefined}
                      aria-checked={selecting ? checked : undefined}
                      aria-disabled={selecting && disabled ? true : undefined}
                      aria-label={
                        selecting
                          ? `Pilih piutang ${woClientTitle(item)}`
                          : undefined
                      }
                      onClick={
                        selecting
                          ? !disabled
                            ? () => toggle(item.id)
                            : undefined
                          : () =>
                              navigate(`/work-orders/${item.id}`, {
                                state: {
                                  from: location.pathname + location.search,
                                },
                              })
                      }
                      onKeyDown={
                        !selecting || !disabled
                          ? (event) => {
                              if (
                                event.target === event.currentTarget &&
                                (event.key === "Enter" || event.key === " ")
                              ) {
                                event.preventDefault();
                                if (selecting) toggle(item.id);
                                else
                                  navigate(`/work-orders/${item.id}`, {
                                    state: {
                                      from: location.pathname + location.search,
                                    },
                                  });
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        "flex items-center gap-3 p-4",
                        "cursor-pointer transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selecting &&
                          checked &&
                          "bg-primary/10 hover:bg-primary/10",
                        selecting &&
                          disabled &&
                          "cursor-not-allowed opacity-50",
                      )}
                    >
                      {selecting && (
                        <Checkbox
                          aria-hidden="true"
                          tabIndex={-1}
                          checked={checked}
                          disabled={disabled}
                          className="pointer-events-none"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {[item.plateNumber, item.vehicleInfo]
                            .filter(Boolean)
                            .join(" · ") || "Kendaraan belum diisi"}
                        </p>
                        <div className="mt-2">
                          <PaymentStatusBadge status={item.paymentStatus} />
                        </div>
                        {item.closingId !== null && (
                          <p className="text-xs text-muted-foreground">
                            Periode pekerjaan sudah ditutup
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        {item.totalAmount !== null && (
                          <span className="font-display text-lg font-semibold text-warning">
                            {formatRupiah(item.totalAmount)}
                          </span>
                        )}
                        {canSettle && !selecting && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={(event) => {
                              event.stopPropagation();
                              mutation.reset();
                              setSelected(item);
                            }}
                          >
                            Tandai lunas
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
      {hasNextPage && (
        <Button
          type="button"
          variant="outline"
          disabled={isFetchingNextPage || bulk.isPending}
          onClick={() => fetchNextPage()}
        >
          {isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
        </Button>
      )}
      {selecting && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-lg">
          <div className="mx-auto flex max-w-md items-center gap-3">
            <span className="min-w-0 flex-1 text-sm font-semibold">
              {selectedItems.length} dipilih
            </span>
            <Button
              type="button"
              disabled={selectedItems.length === 0 || bulk.isPending}
              onClick={() => {
                bulk.reset();
                setBulkOpen(true);
              }}
            >
              Tandai lunas
            </Button>
          </div>
        </div>
      )}

      <BottomSheet
        open={bulkOpen}
        onOpenChange={(open) => {
          if (!bulk.isPending) setBulkOpen(open);
        }}
        title="Tandai piutang lunas"
        description={`${selectedItems.length} piutang dipilih`}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={bulk.isPending || selectedItems.length === 0}
            onClick={() =>
              bulk.mutate({ ids: selectedItems.map((item) => item.id) })
            }
          >
            {bulk.isPending ? "Menyimpan..." : "Konfirmasi lunas"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Seluruh pelunasan dicatat sebagai pemasukan pada tanggal hari ini.
        </p>
        {selectedTotal !== null && (
          <p className="mt-3 font-display text-2xl font-bold">
            {formatRupiah(selectedTotal)}
          </p>
        )}
        {bulk.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(bulk.error, "Gagal mencatat pelunasan.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
      <BottomSheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Tandai lunas"
        description={selected ? woClientTitle(selected) : undefined}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={mutation.isPending}
            onClick={() => {
              if (selected) mutation.mutate(selected.id);
            }}
          >
            {mutation.isPending ? "Menyimpan..." : "Konfirmasi lunas"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Pelunasan dicatat sebagai pemasukan pada tanggal hari ini.
        </p>
        {selected?.totalAmount !== null &&
          selected?.totalAmount !== undefined && (
            <p className="mt-3 font-display text-2xl font-bold">
              {formatRupiah(selected.totalAmount)}
            </p>
          )}
        {mutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal mencatat pelunasan.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
    </section>
  );
}
