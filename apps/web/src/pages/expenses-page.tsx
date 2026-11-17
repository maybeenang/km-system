import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleHelp,
  Clock3,
  Plus,
} from "lucide-react";
import { PERMISSIONS, type FinanceFeedItem } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatDayLabel, formatRecordedTime, formatRupiah } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useFinanceFeedQuery, useProfitQuery } from "@/hooks/use-expenses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PhotoView } from "@/components/work-orders/photo-view";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReceivablesPanel } from "@/components/expenses/receivables-panel";
import { ClosingsPanel } from "@/components/expenses/closings-panel";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateExpenseSheet } from "@/components/expenses/create-expense-sheet";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

type TypeFilter = "ALL" | "INCOME" | "EXPENSE";

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "ALL", label: "Semua" },
  { value: "INCOME", label: "Pemasukan" },
  { value: "EXPENSE", label: "Pengeluaran" },
];

function groupByDay(items: FinanceFeedItem[]) {
  const groups = new Map<string, FinanceFeedItem[]>();
  for (const item of items) {
    const day = item.transactionDate;
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, entries]) => ({ day, items: entries }));
}

export function ExpensesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewList = hasPermission(PERMISSIONS.EXP_VIEW_ALL);
  const canViewProfit = hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT);
  const canCreate = hasPermission(PERMISSIONS.EXP_CREATE);

  const { params, setFilters } = useUrlFilters();
  const selectedBranchId = positiveIdParam(params, "branchId");
  const typeParam = params.get("type");
  const tabParam = params.get("tab");
  const activeTab =
    tabParam === "receivables" && canViewList
      ? "receivables"
      : tabParam === "closings" && canViewProfit
        ? "closings"
        : "transactions";
  const typeFilter: TypeFilter =
    typeParam === "INCOME" || typeParam === "EXPENSE" ? typeParam : "ALL";
  const [showCreate, setShowCreate] = useState(false);
  const [selectingReceivables, setSelectingReceivables] = useState(false);
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  const startDate = params.get("startDate") ?? "";
  const endDate = params.get("endDate") ?? "";
  const validRange = !startDate || !endDate || startDate <= endDate;
  const range = {
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  };

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];
  const branchNames = new Map(branches.map((b) => [b.id, b.name]));

  const { data: profit, isError: profitError } = useProfitQuery(
    selectedBranchId,
    canViewProfit && validRange,
    range,
  );
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useFinanceFeedQuery(
    {
      branchId: selectedBranchId,
      type: typeFilter === "ALL" ? undefined : typeFilter,
      ...range,
    },
    20,
    canViewList && validRange,
  );

  const items = data?.pages.flatMap((p) => p.data) ?? [];
  const groups = groupByDay(items);

  if (!user) return null;
  if (!canViewList && !canViewProfit) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-5">
        <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
          Keuangan
        </h1>

        {/* Branch selector */}
        {branches.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilters({ branchId: undefined })}
              className={cn(
                "shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                selectedBranchId === undefined
                  ? "bg-foreground text-card"
                  : "border border-border bg-card text-foreground",
              )}
            >
              Semua cabang
            </button>
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setFilters({ branchId: b.id })}
                className={cn(
                  "shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                  selectedBranchId === b.id
                    ? "bg-foreground text-card"
                    : "border border-border bg-card text-foreground",
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            setSelectingReceivables(false);
            setFilters({ tab: value === "transactions" ? undefined : value });
          }}
        >
          <TabsList className="max-w-full overflow-x-auto">
            <TabsTrigger value="transactions">Transaksi</TabsTrigger>
            {canViewList && (
              <TabsTrigger value="receivables">Piutang</TabsTrigger>
            )}
            {canViewProfit && (
              <TabsTrigger value="closings">Tutup buku</TabsTrigger>
            )}
          </TabsList>
        </Tabs>

        {activeTab === "transactions" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="finance-start">Dari tanggal</Label>
                <Input
                  id="finance-start"
                  type="date"
                  value={startDate}
                  onChange={(event) =>
                    setFilters({ startDate: event.target.value || undefined })
                  }
                />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="finance-end">Sampai tanggal</Label>
                <Input
                  id="finance-end"
                  type="date"
                  value={endDate}
                  onChange={(event) =>
                    setFilters({ endDate: event.target.value || undefined })
                  }
                />
              </div>
            </div>
            {!validRange && (
              <Alert variant="destructive">
                <AlertDescription>
                  Tanggal awal harus sebelum atau sama dengan tanggal akhir.
                </AlertDescription>
              </Alert>
            )}
            {profitError && validRange && (
              <Alert variant="destructive">
                <AlertDescription>Gagal memuat ringkasan kas.</AlertDescription>
              </Alert>
            )}

            {/* Summary */}
            {canViewProfit && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-sm font-semibold text-foreground">
                  <span>Kas bersih</span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {startDate || endDate
                      ? "Periode dipilih"
                      : "Seluruh catatan"}
                  </span>
                </div>
                <p className="font-display text-[40px] leading-none font-bold tracking-tight tabular-nums text-foreground">
                  {profit && validRange ? formatRupiah(profit.netProfit) : "—"}
                </p>
                <SurfaceCard className="divide-y divide-border px-4">
                  <div className="flex items-center justify-between py-4 text-sm">
                    <span className="font-semibold text-foreground">
                      Pemasukan
                    </span>
                    <span className="font-display text-lg font-semibold tabular-nums text-success">
                      {profit && validRange
                        ? `+ ${formatRupiah(profit.totalIncome)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-4 text-sm">
                    <span className="font-semibold text-foreground">
                      Pengeluaran
                    </span>
                    <span className="font-display text-lg font-semibold tabular-nums text-destructive">
                      {profit && validRange
                        ? `- ${formatRupiah(profit.totalExpense)}`
                        : "—"}
                    </span>
                  </div>
                </SurfaceCard>
              </div>
            )}

            {canCreate && (
              <Button
                type="button"
                size="lg"
                className="w-full"
                onClick={() => setShowCreate(true)}
              >
                <Plus className="h-5 w-5" />
                <span>Catat pengeluaran</span>
              </Button>
            )}

            {canViewList && (
              <>
                {/* Type filter */}
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {TYPE_FILTERS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() =>
                        setFilters({
                          type: f.value === "ALL" ? undefined : f.value,
                        })
                      }
                      className={cn(
                        "shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                        typeFilter === f.value
                          ? "bg-foreground text-card"
                          : "border border-border bg-card text-foreground",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Transactions */}
                {!validRange ? null : isError ? (
                  <Alert variant="destructive">
                    <AlertDescription>Gagal memuat transaksi.</AlertDescription>
                  </Alert>
                ) : isLoading ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Memuat transaksi...
                  </p>
                ) : items.length === 0 ? (
                  <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
                    Belum ada transaksi.
                  </SurfaceCard>
                ) : (
                  <div className="flex flex-col gap-3">
                    {groups.map((group) => (
                      <SurfaceCard key={group.day} className="px-4 pt-3 pb-1">
                        <p className="text-xs text-muted-foreground">
                          {formatDayLabel(group.day)}
                        </p>
                        <div className="divide-y divide-border/60">
                          {group.items.map((item) => {
                            const isIncome = item.type === "INCOME";
                            const isReceivable = item.type === "RECEIVABLE";
                            const Icon = isReceivable
                              ? item.paymentStatus === "HUTANG"
                                ? Clock3
                                : CircleHelp
                              : isIncome
                                ? ArrowDownLeft
                                : ArrowUpRight;
                            const isWorkOrderIncome =
                              (isIncome || isReceivable) &&
                              item.workOrderId !== null;
                            const showroomName = item.showroomName?.trim();
                            const title =
                              isWorkOrderIncome && item.clientName
                                ? `${isReceivable ? "Pekerjaan" : "Pelunasan"} ${item.clientName}${showroomName ? ` (${showroomName})` : ""}`
                                : isReceivable
                                  ? `Pekerjaan #${item.workOrderId}`
                                  : item.title;
                            const subtitle = isWorkOrderIncome
                              ? [item.plateNumber, item.vehicleInfo]
                                  .filter(Boolean)
                                  .join(" · ")
                              : [item.category, item.notes]
                                  .filter(Boolean)
                                  .join(" · ") ||
                                (item.workOrderId
                                  ? `Pekerjaan #${item.workOrderId}`
                                  : null);
                            return (
                              <div
                                key={`${item.source}-${item.id}`}
                                role={isWorkOrderIncome ? "button" : undefined}
                                tabIndex={isWorkOrderIncome ? 0 : undefined}
                                onClick={
                                  isWorkOrderIncome
                                    ? () =>
                                        navigate(
                                          `/work-orders/${item.workOrderId}`,
                                          {
                                            state: {
                                              from:
                                                location.pathname +
                                                location.search,
                                            },
                                          },
                                        )
                                    : undefined
                                }
                                onKeyDown={
                                  isWorkOrderIncome
                                    ? (event) => {
                                        if (
                                          event.target ===
                                            event.currentTarget &&
                                          (event.key === "Enter" ||
                                            event.key === " ")
                                        ) {
                                          event.preventDefault();
                                          navigate(
                                            `/work-orders/${item.workOrderId}`,
                                            {
                                              state: {
                                                from:
                                                  location.pathname +
                                                  location.search,
                                              },
                                            },
                                          );
                                        }
                                      }
                                    : undefined
                                }
                                className={cn(
                                  "flex items-center gap-3 py-3",
                                  isWorkOrderIncome &&
                                    "cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                )}
                              >
                                <Icon
                                  className={cn(
                                    "h-5 w-5 shrink-0",
                                    isReceivable
                                      ? item.paymentStatus === "HUTANG"
                                        ? "text-warning"
                                        : "text-muted-foreground"
                                      : isIncome
                                        ? "text-success"
                                        : "text-destructive",
                                  )}
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-bold text-foreground">
                                    {title}
                                  </p>
                                  {isReceivable && item.paymentStatus && (
                                    <PaymentStatusBadge
                                      status={item.paymentStatus}
                                    />
                                  )}
                                  {(subtitle ||
                                    (selectedBranchId === undefined &&
                                      branches.length > 1)) && (
                                    <p className="truncate text-xs text-muted-foreground">
                                      {[
                                        subtitle,
                                        selectedBranchId === undefined &&
                                        branches.length > 1
                                          ? branchNames.get(item.branchId)
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </p>
                                  )}
                                  {formatRecordedTime(item.createdAt) && (
                                    <p className="text-xs text-muted-foreground">
                                      {formatRecordedTime(item.createdAt)} WIB
                                    </p>
                                  )}
                                </div>
                                {item.amount !== null && (
                                  <span
                                    className={cn(
                                      "shrink-0 font-display text-base font-semibold tabular-nums",
                                      isReceivable
                                        ? item.paymentStatus === "HUTANG"
                                          ? "text-warning"
                                          : "text-muted-foreground"
                                        : isIncome
                                          ? "text-success"
                                          : "text-destructive",
                                    )}
                                  >
                                    {!isReceivable && (isIncome ? "+ " : "- ")}
                                    {formatRupiah(item.amount)}
                                  </span>
                                )}
                                {item.receiptKey && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setReceiptKey(item.receiptKey);
                                    }}
                                  >
                                    Struk
                                  </Button>
                                )}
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
                    className="w-full"
                    disabled={isFetchingNextPage}
                    onClick={() => fetchNextPage()}
                  >
                    {isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
                  </Button>
                )}

                <p className="px-1 text-xs text-muted-foreground">
                  Hutang dan N/A belum termasuk pemasukan atau kas bersih.
                  Pekerjaan berstatus Lunas masuk otomatis sebagai pemasukan.
                </p>
              </>
            )}
          </>
        )}
        {activeTab === "receivables" && (
          <ReceivablesPanel
            branchId={selectedBranchId}
            selecting={selectingReceivables}
            onSelectingChange={setSelectingReceivables}
          />
        )}
        {activeTab === "closings" && (
          <ClosingsPanel
            branchId={selectedBranchId}
            branches={branches}
            onBranchChange={(id) => setFilters({ branchId: id })}
          />
        )}
      </div>

      {!(activeTab === "receivables" && selectingReceivables) && <BottomNav />}

      <CreateExpenseSheet
        open={showCreate}
        onOpenChange={setShowCreate}
        defaultBranchId={selectedBranchId}
      />
      <BottomSheet
        open={Boolean(receiptKey)}
        onOpenChange={(open) => {
          if (!open) setReceiptKey(null);
        }}
        title="Foto struk"
      >
        <PhotoView label="Foto struk" storageKey={receiptKey} />
      </BottomSheet>
    </div>
  );
}
