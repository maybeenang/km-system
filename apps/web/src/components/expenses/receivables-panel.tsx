import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, ChevronDown, Clock3, Trash2 } from "lucide-react";
import { PERMISSIONS, type ReceivableItem } from "@bengkel/shared";
import {
  useBulkDeleteReceivablesMutation,
  useBulkMarkReceivablesHutangMutation,
  useBulkSettleMutation,
  useReceivablesInfiniteQuery,
  useSettleWorkOrderMutation,
  useReceivablesSummary,
  useUpdateWorkOrderMutation,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { getApiErrorMessage } from "@/lib/error";
import { cn } from "@/lib/utils";
import { mergeClientGroups } from "@/lib/receivables";
import { woClientTitle } from "@/lib/format";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";
import { SurfaceCard } from "@/components/ui/surface-card";
import { ClientLink } from "@/components/clients/client-link";

type Props = {
  branchId?: number;
  hasBranches?: boolean;
  startDate?: string;
  endDate?: string;
  paymentStatus?: "NA" | "HUTANG";
  clientId?: number;
  searchQuery?: string;
  hideTotals?: boolean;
  selecting: boolean;
  onSelectingChange: (selecting: boolean) => void;
};

export function ReceivablesPanel({
  branchId,
  hasBranches = true,
  startDate,
  endDate,
  paymentStatus,
  clientId,
  searchQuery,
  hideTotals = false,
  selecting,
  onSelectingChange,
}: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canSettle = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const canMarkHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canDelete = hasPermission(PERMISSIONS.WO_DELETE);
  const canBulkAction = canSettle || canMarkHutang || canDelete;
  const validRange = !startDate || !endDate || startDate <= endDate;
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useReceivablesInfiniteQuery(
    {
      branchId,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      paymentStatus,
      clientId,
      q: searchQuery || undefined,
    },
    20,
    hasBranches && validRange,
  );
  const summary = useReceivablesSummary(branchId, hasBranches && !hideTotals);
  const [selected, setSelected] = useState<ReceivableItem | null>(null);
  const [markingDebt, setMarkingDebt] = useState<ReceivableItem | null>(null);
  const [deleting, setDeleting] = useState<ReceivableItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDebtOpen, setBulkDebtOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const mutation = useSettleWorkOrderMutation(() => setSelected(null));
  const markDebtMutation = useUpdateWorkOrderMutation(() =>
    setMarkingDebt(null),
  );
  const deleteMutation = useBulkDeleteReceivablesMutation(() =>
    setDeleting(null),
  );
  const bulk = useBulkSettleMutation(() => {
    setBulkOpen(false);
    setSelectedIds(new Set());
    onSelectingChange(false);
  });
  const bulkDebtMutation = useBulkMarkReceivablesHutangMutation(() => {
    setBulkDebtOpen(false);
    setSelectedIds(new Set());
    onSelectingChange(false);
  });
  const bulkDeleteMutation = useBulkDeleteReceivablesMutation(() => {
    setBulkDeleteOpen(false);
    setSelectedIds(new Set());
    onSelectingChange(false);
  });
  const bulkBusy =
    bulk.isPending ||
    bulkDebtMutation.isPending ||
    bulkDeleteMutation.isPending;
  const clientGroups = mergeClientGroups(
    data?.pages.map((page) => page.data) ?? [],
  );
  const items = clientGroups.flatMap((group) => group.workOrders);
  const selectedItems = items.filter((item) => selectedIds.has(item.id));
  const selectedNaItems = selectedItems.filter(
    (item) => item.paymentStatus === "NA",
  );
  const selectedClosedCount = selectedItems.filter(
    (item) => item.closingId !== null,
  ).length;
  const allDisplayedSelected =
    items.length > 0 &&
    items.slice(0, 500).every((item) => selectedIds.has(item.id));
  const selectedTotal = selectedItems.every((item) => item.totalAmount !== null)
    ? selectedItems.reduce((sum, item) => sum + (item.totalAmount ?? 0), 0)
    : null;

  useEffect(() => {
    setSelectedIds(new Set());
    setExpandedGroups(new Set());
    setBulkOpen(false);
    setBulkDebtOpen(false);
    setBulkDeleteOpen(false);
    onSelectingChange(false);
    return () => {};
  }, [branchId, startDate, endDate, paymentStatus, clientId, searchQuery]);

  useEffect(() => {
    if (!data) return;
    const available = new Set(
      data.pages.flatMap((page) =>
        page.data.flatMap((group) => group.workOrders.map((item) => item.id)),
      ),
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
    setBulkDebtOpen(false);
    setBulkDeleteOpen(false);
    bulk.reset();
    bulkDebtMutation.reset();
    bulkDeleteMutation.reset();
    onSelectingChange(false);
  };
  const toggle = (id: number) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < 500) next.add(id);
      return next;
    });

  const toggleExpanded = (groupKey: string) =>
    setExpandedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });

  const toggleGroup = (ids: number[]) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      const allInGroupSelected =
        ids.length > 0 && ids.every((id) => next.has(id));
      if (allInGroupSelected) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) {
          if (next.size >= 500) break;
          next.add(id);
        }
      }
      return next;
    });

  return (
    <section className="flex flex-col gap-4">
      {!validRange && (
        <Alert variant="destructive">
          <AlertDescription>
            Tanggal awal harus sebelum atau sama dengan tanggal akhir.
          </AlertDescription>
        </Alert>
      )}
      {!hideTotals &&
        (summary.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat ringkasan piutang.</AlertDescription>
          </Alert>
        ) : (
          summary.data && (
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-muted-foreground">
                Piutang aktif
              </h2>
              {summary.data.total !== null && (
                <p className="font-display text-[40px] leading-none font-bold tracking-tight text-foreground">
                  {formatRupiah(summary.data.total)}
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                {summary.data.count} pekerjaan belum lunas
              </p>
            </div>
          )
        ))}

      {canBulkAction && (selecting || items.length > 0) && (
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
                disabled={items.length === 0 || bulkBusy}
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
                disabled={bulkBusy}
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
      {selecting && (
        <p className="text-xs text-muted-foreground">
          Centang kotak di samping nama client untuk memilih seluruh piutangnya yang tampil.
          {items.length > 500
            ? " Maksimal 500 piutang dapat dipilih dalam satu kali pelunasan."
            : ""}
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
        <div className="flex flex-col gap-5">
          {clientGroups.map(
            ({
              clientId: groupClientId,
              clientName,
              showroomName,
              count,
              total,
              workOrders,
            }) => {
              const groupIds = workOrders.map((item) => item.id);
              const selectedInGroup = groupIds.filter((id) =>
                selectedIds.has(id),
              ).length;
              const allGroupSelected =
                groupIds.length > 0 && selectedInGroup === groupIds.length;
              const someGroupSelected =
                selectedInGroup > 0 && !allGroupSelected;
              const groupDisabled =
                bulkBusy ||
                (!allGroupSelected &&
                  selectedInGroup === 0 &&
                  selectedIds.size >= 500);
              const groupLabel = clientName || "Tanpa client";
              const groupKey = String(groupClientId ?? "no-client");
              const isOpen = expandedGroups.has(groupKey);

              return (
                <SurfaceCard key={groupKey} className="px-4">
                  <div
                    className={cn(
                      "flex items-center gap-3 py-4",
                      isOpen && "border-b border-border",
                    )}
                  >
                    {selecting && (
                      <Checkbox
                        aria-label={`Pilih semua piutang ${groupLabel}`}
                        checked={allGroupSelected}
                        indeterminate={someGroupSelected}
                        disabled={groupDisabled}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={() => {
                          if (!groupDisabled) toggleGroup(groupIds);
                        }}
                      />
                    )}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      aria-controls={`receivables-group-${groupKey}`}
                      aria-label={`${isOpen ? "Tutup" : "Buka"} daftar piutang ${groupLabel}`}
                      onClick={() => toggleExpanded(groupKey)}
                      onKeyDown={(event) => {
                        if (
                          event.target === event.currentTarget &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          toggleExpanded(groupKey);
                        }
                      }}
                      className={cn(
                        "flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="break-words text-base leading-tight font-bold">
                          {selecting ? (
                            groupLabel
                          ) : (
                            <span
                              onClick={(event) => event.stopPropagation()}
                            >
                              <ClientLink clientId={groupClientId}>
                                {groupLabel}
                              </ClientLink>
                            </span>
                          )}
                        </p>
                        {showroomName && (
                          <p className="mt-0.5 break-words text-sm text-muted-foreground">
                            {showroomName}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {!hideTotals && (
                          <div className="text-right">
                            {total !== null && (
                              <p className="font-display text-xl leading-tight font-bold tabular-nums text-warning">
                                {formatRupiah(total)}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {count} pekerjaan
                            </p>
                          </div>
                        )}
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                            isOpen && "rotate-180",
                          )}
                        />
                      </div>
                    </div>
                  </div>
                {isOpen && (
                  <div
                    id={`receivables-group-${groupKey}`}
                    className="divide-y divide-border"
                  >
                  {workOrders.map((item) => {
                    const checked = selectedIds.has(item.id);
                    const disabled =
                      bulkBusy || (!checked && selectedIds.size >= 500);
                    return (
                      <div
                        key={item.id}
                        role={selecting ? "checkbox" : "button"}
                        tabIndex={!selecting || !disabled ? 0 : undefined}
                        aria-checked={selecting ? checked : undefined}
                        aria-disabled={selecting && disabled ? true : undefined}
                        aria-label={
                          selecting
                            ? `Pilih piutang ${[woClientTitle(item), item.plateNumber].filter(Boolean).join(" ")}`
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
                                        from:
                                          location.pathname + location.search,
                                      },
                                    });
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          "flex items-center gap-3 py-4",
                          "cursor-pointer transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.plateNumber && (
                              <span className="rounded-md bg-foreground px-2 py-0.5 font-display text-xs font-bold tracking-wide text-card">
                                {item.plateNumber}
                              </span>
                            )}
                            {item.vehicleInfo && (
                              <span className="min-w-0 text-sm font-semibold text-foreground">
                                {item.vehicleInfo}
                              </span>
                            )}
                            {!item.plateNumber && !item.vehicleInfo && (
                              <span className="text-sm text-muted-foreground">
                                Kendaraan belum diisi
                              </span>
                            )}
                          </div>
                          <div>
                            <PaymentStatusBadge status={item.paymentStatus} />
                          </div>
                          {item.completedAt && (
                            <p className="text-xs text-muted-foreground">
                              Selesai {formatDateTime(item.completedAt)} WIB
                            </p>
                          )}
                          {item.closingId !== null && (
                            <p className="text-xs text-muted-foreground">
                              Periode pekerjaan sudah ditutup
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          {item.totalAmount !== null && (
                            <span className="font-display text-base font-semibold tabular-nums text-foreground">
                              {formatRupiah(item.totalAmount)}
                            </span>
                          )}
                          {canMarkHutang &&
                            !selecting &&
                            item.paymentStatus === "NA" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  markDebtMutation.reset();
                                  setMarkingDebt(item);
                                }}
                              >
                                <Clock3 data-icon="inline-start" />
                                Jadikan piutang
                              </Button>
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
                              <Check data-icon="inline-start" />
                              Tandai lunas
                            </Button>
                          )}
                          {canDelete && !selecting && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={(event) => {
                                event.stopPropagation();
                                deleteMutation.reset();
                                setDeleting(item);
                              }}
                            >
                              <Trash2 data-icon="inline-start" />
                              Hapus
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </SurfaceCard>
              );
            },
          )}
        </div>
      )}
      <InfiniteScrollSentinel
        hasNextPage={hasNextPage}
        isFetching={isFetching}
        isFetchingNextPage={isFetchingNextPage}
        isFetchNextPageError={isFetchNextPageError}
        fetchNextPage={fetchNextPage}
        disabled={bulkBusy}
        loadingLabel="Memuat piutang..."
      />
      {selecting && createPortal(
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-lg">
          <div className="mx-auto flex max-w-md flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-sm font-semibold">
              {selectedItems.length} dipilih
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {canDelete && selectedItems.length > 0 && (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={bulkBusy}
                  onClick={() => {
                    bulkDeleteMutation.reset();
                    setBulkDeleteOpen(true);
                  }}
                >
                  <Trash2 data-icon="inline-start" />
                  Hapus
                </Button>
              )}
              {canMarkHutang && selectedNaItems.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={bulkBusy}
                  onClick={() => {
                    bulkDebtMutation.reset();
                    setBulkDebtOpen(true);
                  }}
                >
                  Jadikan piutang
                </Button>
              )}
              {canSettle && (
                <Button
                  type="button"
                  disabled={selectedItems.length === 0 || bulkBusy}
                  onClick={() => {
                    bulk.reset();
                    setBulkOpen(true);
                  }}
                >
                  Tandai lunas
                </Button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      <BottomSheet
        open={bulkDebtOpen}
        onOpenChange={(open) => {
          if (!bulkDebtMutation.isPending) setBulkDebtOpen(open);
        }}
        title="Ubah N/A ke piutang"
        description={`${selectedNaItems.length} pekerjaan berstatus N/A dipilih`}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={bulkDebtMutation.isPending || selectedNaItems.length === 0}
            onClick={() =>
              bulkDebtMutation.mutate({
                ids: selectedNaItems.map((item) => item.id),
                ...(branchId ? { branchId } : {}),
              })
            }
          >
            {bulkDebtMutation.isPending ? "Menyimpan..." : "Konfirmasi piutang"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Status pembayaran pekerjaan N/A yang dipilih akan diubah menjadi
          Hutang.
        </p>
        {bulkDebtMutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(
                bulkDebtMutation.error,
                "Gagal mengubah status ke piutang.",
              )}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
      <BottomSheet
        open={Boolean(markingDebt)}
        onOpenChange={(open) => {
          if (!open && !markDebtMutation.isPending) setMarkingDebt(null);
        }}
        title="Ubah ke piutang"
        description={markingDebt ? woClientTitle(markingDebt) : undefined}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={markDebtMutation.isPending}
            onClick={() => {
              if (markingDebt) {
                markDebtMutation.mutate({
                  id: markingDebt.id,
                  payload: { paymentStatus: "HUTANG" },
                });
              }
            }}
          >
            {markDebtMutation.isPending ? "Menyimpan..." : "Konfirmasi piutang"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Status pembayaran akan diubah dari N/A menjadi Hutang.
        </p>
        {markingDebt?.totalAmount !== null &&
          markingDebt?.totalAmount !== undefined && (
            <p className="mt-3 font-display text-2xl font-bold">
              {formatRupiah(markingDebt.totalAmount)}
            </p>
          )}
        {markDebtMutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(
                markDebtMutation.error,
                "Gagal mengubah status ke piutang.",
              )}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>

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
              bulk.mutate({
                ids: selectedItems.map((item) => item.id),
                ...(branchId ? { branchId } : {}),
              })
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

      <BottomSheet
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!bulkDeleteMutation.isPending) setBulkDeleteOpen(open);
        }}
        title="Hapus piutang"
        description={`${selectedItems.length} piutang akan dihapus permanen`}
        footer={
          <Button
            type="button"
            variant="destructive"
            size="lg"
            disabled={
              bulkDeleteMutation.isPending || selectedItems.length === 0
            }
            onClick={() =>
              bulkDeleteMutation.mutate({
                ids: selectedItems.map((item) => item.id),
                ...(branchId ? { branchId } : {}),
              })
            }
          >
            {bulkDeleteMutation.isPending ? "Menghapus..." : "Konfirmasi hapus"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Pekerjaan (WO) beserta seluruh foto terkait akan dihapus permanen dan
          tidak dapat dikembalikan.
        </p>
        {selectedClosedCount > 0 && (
          <Alert className="mt-3">
            <AlertDescription>
              {selectedClosedCount} piutang berasal dari periode yang sudah
              tutup buku. Catatan piutang pada laporan tutup buku terkait akan
              ikut diperbarui (kas &amp; laba rugi tetap sama).
            </AlertDescription>
          </Alert>
        )}
        {selectedTotal !== null && (
          <p className="mt-3 font-display text-2xl font-bold">
            {formatRupiah(selectedTotal)}
          </p>
        )}
        {bulkDeleteMutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(
                bulkDeleteMutation.error,
                "Gagal menghapus piutang.",
              )}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>

      <BottomSheet
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleting(null);
        }}
        title="Hapus piutang"
        description={deleting ? woClientTitle(deleting) : undefined}
        footer={
          <Button
            type="button"
            variant="destructive"
            size="lg"
            disabled={deleteMutation.isPending}
            onClick={() => {
              if (deleting) {
                deleteMutation.mutate({
                  ids: [deleting.id],
                  ...(branchId ? { branchId } : {}),
                });
              }
            }}
          >
            {deleteMutation.isPending ? "Menghapus..." : "Konfirmasi hapus"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Pekerjaan (WO) beserta foto terkait akan dihapus permanen dan tidak
          dapat dikembalikan.
        </p>
        {deleting?.closingId !== null && deleting !== null && (
          <Alert className="mt-3">
            <AlertDescription>
              Piutang ini berasal dari periode yang sudah tutup buku. Catatan
              piutang pada laporan tutup buku terkait akan ikut diperbarui (kas
              &amp; laba rugi tetap sama).
            </AlertDescription>
          </Alert>
        )}
        {deleting?.totalAmount !== null &&
          deleting?.totalAmount !== undefined && (
            <p className="mt-3 font-display text-2xl font-bold">
              {formatRupiah(deleting.totalAmount)}
            </p>
          )}
        {deleteMutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(
                deleteMutation.error,
                "Gagal menghapus piutang.",
              )}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
    </section>
  );
}
