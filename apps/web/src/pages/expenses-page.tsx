import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  Clock3,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { PERMISSIONS, type FinanceFeedItem } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import {
  formatDate,
  formatDayLabel,
  formatJakartaDate,
  formatMonth,
  formatRecordedTime,
  formatRupiah,
} from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useFinanceFeedQuery, useProfitQuery } from "@/hooks/use-expenses";
import { useReceivablesSummary } from "@/hooks/use-work-orders";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PhotoView } from "@/components/work-orders/photo-view";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReceivablesPanel } from "@/components/expenses/receivables-panel";
import { ClosingsPanel } from "@/components/expenses/closings-panel";
import { ClosedPeriodSheet } from "@/components/expenses/closed-period-sheet";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateExpenseSheet } from "@/components/expenses/create-expense-sheet";
import { CreateIncomeSheet } from "@/components/expenses/create-income-sheet";
import {
  FinanceFilterSheet,
  type FinanceTypeFilter,
} from "@/components/expenses/finance-filter-sheet";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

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
  const typeFilter: FinanceTypeFilter =
    typeParam === "INCOME" || typeParam === "EXPENSE" ? typeParam : "ALL";
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateIncome, setShowCreateIncome] = useState(false);
  const [showFilter, setShowFilter] = useState(false);
  const [showClosedPeriods, setShowClosedPeriods] = useState(false);
  const [selectingReceivables, setSelectingReceivables] = useState(false);
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  const startDate = params.get("startDate") ?? "";
  const endDate = params.get("endDate") ?? "";
  const today = formatJakartaDate(new Date());
  const currentMonth = today.slice(0, 7);
  const isCurrentPeriod = !startDate && !endDate;
  const effectiveStartDate = isCurrentPeriod ? `${currentMonth}-01` : startDate;
  const effectiveEndDate = isCurrentPeriod ? today : endDate;
  const periodLabel =
    effectiveStartDate && effectiveEndDate
      ? effectiveStartDate.slice(0, 7) === effectiveEndDate.slice(0, 7)
        ? `${Number(effectiveStartDate.slice(8))} – ${formatDate(effectiveEndDate)}`
        : `${formatDate(effectiveStartDate)} – ${formatDate(effectiveEndDate)}`
      : effectiveStartDate
        ? `Sejak ${formatDate(effectiveStartDate)}`
        : `Sampai ${formatDate(effectiveEndDate)}`;
  const activeFilterCount =
    Number(Boolean(startDate || endDate)) +
    Number(typeFilter !== "ALL" && canViewList);
  const validRange = !startDate || !endDate || startDate <= endDate;
  const range = {
    startDate: effectiveStartDate || undefined,
    endDate: effectiveEndDate || undefined,
  };

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];
  const branchNames = new Map(branches.map((b) => [b.id, b.name]));

  const { data: profit, isError: profitError } = useProfitQuery(
    selectedBranchId,
    canViewProfit && validRange,
    range,
  );
  const receivables = useReceivablesSummary(
    selectedBranchId,
    canViewProfit && canViewList && activeTab === "transactions",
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
        <div className="flex min-h-12 items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Keuangan
          </h1>
          {activeTab === "transactions" && (
            <Button
              type="button"
              variant="inverse"
              size="icon-filter"
              className="relative"
              aria-label={
                activeFilterCount > 0
                  ? `Filter transaksi, ${activeFilterCount} filter aktif`
                  : "Filter transaksi"
              }
              onClick={() => setShowFilter(true)}
            >
              <SlidersHorizontal />
              {activeFilterCount > 0 && (
                <Badge
                  variant="filter-count"
                  className="absolute -top-1 -right-1"
                  aria-hidden="true"
                >
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          )}
        </div>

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
          <TabsList size="lg" className="w-full max-w-full overflow-x-auto">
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
            <Button
              type="button"
              variant="outline"
              className="h-13 w-full justify-start gap-3"
              onClick={() => setShowClosedPeriods(true)}
              aria-label={`Periode ${periodLabel}, lihat periode yang sudah ditutup`}
            >
              <CalendarDays />
              <span className="min-w-0 flex-1 truncate text-left">
                {periodLabel}
              </span>
              {isCurrentPeriod && (
                <Badge variant="neutral">Periode berjalan</Badge>
              )}
              <ChevronDown />
            </Button>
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
                <p className="text-sm font-semibold text-foreground">
                  Kas bersih
                </p>
                <p className="font-display text-[40px] leading-none font-bold tracking-tight tabular-nums text-foreground">
                  {profit && validRange ? formatRupiah(profit.netProfit) : "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Uang masuk dikurangi uang keluar
                  {selectedBranchId && branchNames.get(selectedBranchId)
                    ? `, ${branchNames.get(selectedBranchId)}`
                    : ""}
                </p>
                <SurfaceCard className="divide-y divide-border px-4">
                  <div className="flex items-center gap-3 py-4 text-sm">
                    <ArrowDownLeft className="size-5 text-success" />
                    <span className="flex-1 font-semibold text-foreground">
                      Masuk
                    </span>
                    <span className="font-display text-lg font-semibold tabular-nums text-success">
                      {profit && validRange
                        ? `+ ${formatRupiah(profit.totalIncome)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 py-4 text-sm">
                    <ArrowUpRight className="size-5 text-destructive" />
                    <span className="flex-1 font-semibold text-foreground">
                      Keluar
                    </span>
                    <span className="font-display text-lg font-semibold tabular-nums text-destructive">
                      {profit && validRange
                        ? `- ${formatRupiah(profit.totalExpense)}`
                        : "—"}
                    </span>
                  </div>
                  {canViewList && (
                    <div className="flex items-center gap-3 py-4 text-sm">
                      <Clock3 className="size-5 text-warning" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground">
                          Piutang / N/A
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {receivables.isError
                            ? "Gagal memuat piutang"
                            : receivables.data
                              ? `${receivables.data.count} pekerjaan · semua periode`
                              : "Memuat piutang..."}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-lg font-semibold tabular-nums text-warning">
                        {receivables.data?.total != null
                          ? formatRupiah(receivables.data.total)
                          : "—"}
                      </span>
                    </div>
                  )}
                </SurfaceCard>
              </div>
            )}

            {canCreate && (
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  size="lg"
                  className="w-full"
                  onClick={() => setShowCreate(true)}
                >
                  <Plus data-icon="inline-start" />
                  <span>Catat pengeluaran</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-full"
                  onClick={() => setShowCreateIncome(true)}
                >
                  <ArrowDownLeft data-icon="inline-start" />
                  <span>Catat pemasukan</span>
                </Button>
              </div>
            )}

            {canViewList && (
              <>
                <p className="text-sm font-semibold text-foreground">
                  {startDate || endDate
                    ? "Transaksi"
                    : `Transaksi · ${formatMonth(currentMonth)}`}
                </p>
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
      <CreateIncomeSheet
        open={showCreateIncome}
        onOpenChange={setShowCreateIncome}
        defaultBranchId={selectedBranchId}
      />
      <ClosedPeriodSheet
        open={showClosedPeriods}
        onOpenChange={setShowClosedPeriods}
        branchId={selectedBranchId}
        branches={branches}
        canView={canViewProfit}
        onSelect={(id) => {
          setShowClosedPeriods(false);
          navigate(`/closings/${id}`, {
            state: { from: location.pathname + location.search },
          });
        }}
      />
      <FinanceFilterSheet
        open={showFilter}
        onOpenChange={setShowFilter}
        startDate={effectiveStartDate}
        endDate={effectiveEndDate}
        type={typeFilter}
        canViewList={canViewList}
        onApply={(filters) => {
          const isDefaultRange =
            filters.startDate === `${currentMonth}-01` &&
            filters.endDate === today;
          setFilters({
            startDate: isDefaultRange
              ? undefined
              : filters.startDate || undefined,
            endDate: isDefaultRange ? undefined : filters.endDate || undefined,
            type: filters.type === "ALL" ? undefined : filters.type,
          });
        }}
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
