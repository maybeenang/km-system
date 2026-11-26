import { PageRefreshButton } from "@/components/layout/page-refresh";
import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { PERMISSIONS, type FinanceFeedItem } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatDate, formatJakartaDate } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";
import { allocationService } from "@/services/allocation-service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExpenseDetailSheet } from "@/components/expenses/expense-detail-sheet";
import { ExpenseReceiptSheet } from "@/components/expenses/expense-receipt-sheet";
import { ReceivablesPanel } from "@/components/expenses/receivables-panel";
import { FinanceTransactionsPanel } from "@/components/expenses/finance-transactions-panel";
import { ExpensesOnlyPanel } from "@/components/expenses/expenses-only-panel";
import { AllocationReport } from "@/components/expenses/allocation-report";
import { ClosedPeriodSheet } from "@/components/expenses/closed-period-sheet";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateExpenseSheet } from "@/components/expenses/create-expense-sheet";
import { CreateIncomeSheet } from "@/components/expenses/create-income-sheet";
import {
  FinanceFilterSheet,
  type FinanceTypeFilter,
} from "@/components/expenses/finance-filter-sheet";
import {
  ReceivablesFilterSheet,
  type ReceivableStatusFilter,
} from "@/components/expenses/receivables-filter-sheet";
import { ExpenseOnlyFilterSheet } from "@/components/expenses/expense-only-filter-sheet";

export function ExpensesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewList = hasPermission(PERMISSIONS.EXP_VIEW_ALL);
  const canViewProfit = hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT);
  const canCreate = hasPermission(PERMISSIONS.EXP_CREATE);

  const { params, setFilters } = useUrlFilters();
  const {
    branches,
    branchId: selectedBranchId,
    showAllOption,
    hasBranches,
    isLoading: loadingBranches,
    isError: branchesError,
    setBranchId,
  } = useBranchScope();

  const today = formatJakartaDate(new Date());
  const currentMonth = today.slice(0, 7);

  const allocationChecks = useQueries({
    queries: branches.map((branch) => ({
      queryKey: ["allocation", "report", branch.id, currentMonth],
      queryFn: () => allocationService.report(branch.id, currentMonth),
      enabled: canViewProfit && branches.length > 0,
      staleTime: 60_000,
    })),
  });
  const configuredBranchIds = new Set<number>();
  branches.forEach((branch, index) => {
    if (allocationChecks[index]?.data?.configuration) {
      configuredBranchIds.add(branch.id);
    }
  });
  const firstConfiguredBranchId = branches.find((branch) =>
    configuredBranchIds.has(branch.id),
  )?.id;
  const selectedHasAllocation = selectedBranchId
    ? configuredBranchIds.has(selectedBranchId)
    : false;
  const showAllocationTab =
    canViewProfit &&
    (selectedBranchId ? selectedHasAllocation : configuredBranchIds.size > 0);

  const tabParam = params.get("tab");
  const canViewExpensesTab = canViewList || canCreate;
  const activeTab =
    tabParam === "receivables" && canViewList
      ? "receivables"
      : tabParam === "expenses" && canViewExpensesTab
        ? "expenses"
        : tabParam === "allocation" && showAllocationTab
          ? "allocation"
          : "transactions";

  const typeParam = params.get("type");
  const typeFilter: FinanceTypeFilter =
    typeParam === "INCOME" || typeParam === "EXPENSE" ? typeParam : "ALL";
  const rStatusParam = params.get("rStatus");
  const receivableStatus: ReceivableStatusFilter =
    rStatusParam === "HUTANG" || rStatusParam === "NA" ? rStatusParam : "ALL";
  const receivableClientId = positiveIdParam(params, "clientId");
  const expenseCategory = params.get("category") ?? "";
  const search = params.get("q") ?? "";
  const debouncedSearch = useDebouncedValue(search);

  const [showCreate, setShowCreate] = useState(false);
  const [showCreateIncome, setShowCreateIncome] = useState(false);
  const [showFilter, setShowFilter] = useState(false);
  const [showClosedPeriods, setShowClosedPeriods] = useState(false);
  const [selectingReceivables, setSelectingReceivables] = useState(false);
  const [selectedExpense, setSelectedExpense] =
    useState<FinanceFeedItem | null>(null);
  const [receiptExpense, setReceiptExpense] = useState<FinanceFeedItem | null>(
    null,
  );

  const startDate = params.get("startDate") ?? "";
  const endDate = params.get("endDate") ?? "";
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
    activeTab === "transactions"
      ? Number(Boolean(startDate || endDate)) +
        Number(typeFilter !== "ALL" && canViewList)
      : activeTab === "receivables"
        ? Number(Boolean(startDate || endDate)) +
          Number(receivableStatus !== "ALL") +
          Number(Boolean(receivableClientId))
        : activeTab === "expenses"
          ? Number(Boolean(startDate || endDate)) +
            Number(Boolean(expenseCategory))
          : 0;
  const validRange = !startDate || !endDate || startDate <= endDate;
  const hasSearch = Boolean(debouncedSearch.trim());
  const hideTotals = hasSearch || activeFilterCount > 0;

  if (!user) return null;
  if (!canViewList && !canViewProfit && !canCreate)
    return <Navigate to="/" replace />;
  if (!hasBranches)
    return (
      <div className="min-h-screen bg-background p-5 pb-28 text-sm text-muted-foreground">
        <div className="mx-auto mb-5 flex w-full max-w-md items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Keuangan
          </h1>
          <PageRefreshButton />
        </div>
        {loadingBranches
          ? "Memuat cabang..."
          : branchesError
            ? "Gagal memuat cabang."
            : "Tidak ada cabang yang tersedia untuk akun ini."}
        <BottomNav />
      </div>
    );

  const allocationBranchId = selectedBranchId ?? firstConfiguredBranchId;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex min-h-12 items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Keuangan
          </h1>
          <div className="flex shrink-0 items-center gap-2">
            <PageRefreshButton />
          </div>
        </div>

        {/* Branch selector */}
        {branches.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {showAllOption && activeTab !== "allocation" && (
              <button
                type="button"
                onClick={() => setBranchId(undefined)}
                className={cn(
                  "shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                  !selectedBranchId
                    ? "bg-foreground text-card"
                    : "border border-border bg-card text-foreground",
                )}
              >
                Semua cabang
              </button>
            )}
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBranchId(b.id)}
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
            if (
              value === "allocation" &&
              !selectedBranchId &&
              firstConfiguredBranchId
            ) {
              setBranchId(firstConfiguredBranchId);
            }
            setFilters({
              tab: value === "transactions" ? undefined : value,
              type: undefined,
              rStatus: undefined,
              clientId: undefined,
              category: undefined,
            });
          }}
        >
          <TabsList size="lg" className="w-full max-w-full overflow-x-auto">
            <TabsTrigger value="transactions">Transaksi</TabsTrigger>
            {canViewList && (
              <TabsTrigger value="receivables">Piutang</TabsTrigger>
            )}
            {canViewExpensesTab && (
              <TabsTrigger value="expenses">Pengeluaran</TabsTrigger>
            )}
            {showAllocationTab && (
              <TabsTrigger value="allocation">Alokasi</TabsTrigger>
            )}
          </TabsList>
        </Tabs>

        {activeTab !== "allocation" && (
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(event) =>
                  setFilters({ q: event.target.value || undefined })
                }
                placeholder={
                  activeTab === "receivables"
                    ? "Cari client, showroom, plat nomor..."
                    : activeTab === "expenses"
                      ? "Cari pengeluaran, kategori, catatan..."
                      : "Cari transaksi, client, plat nomor..."
                }
                aria-label="Cari di halaman keuangan"
                className="h-12 pl-11 pr-10"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setFilters({ q: undefined })}
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button
              type="button"
              variant="inverse"
              size="icon-filter"
              className="relative"
              aria-label={
                activeFilterCount > 0
                  ? `Filter, ${activeFilterCount} filter aktif`
                  : "Filter"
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
          </div>
        )}

        <div key={activeTab} className="animate-tab-panel space-y-5">
          {activeTab === "transactions" && (
            <FinanceTransactionsPanel
              selectedBranchId={selectedBranchId}
              branches={branches}
              hasBranches={hasBranches}
              canViewList={canViewList}
              canViewProfit={canViewProfit}
              canCreate={canCreate}
              typeFilter={typeFilter}
              searchQuery={debouncedSearch.trim() || undefined}
              hideTotals={hideTotals}
              hasBranchAllocation={selectedHasAllocation}
              startDate={startDate}
              endDate={endDate}
              effectiveStartDate={effectiveStartDate}
              effectiveEndDate={effectiveEndDate}
              currentMonth={currentMonth}
              periodLabel={periodLabel}
              isCurrentPeriod={isCurrentPeriod}
              validRange={validRange}
              onShowClosedPeriods={() => setShowClosedPeriods(true)}
              onShowCreate={() => setShowCreate(true)}
              onShowCreateIncome={() => setShowCreateIncome(true)}
              onSelect={setSelectedExpense}
              onReceipt={setReceiptExpense}
            />
          )}
          {activeTab === "receivables" && (
            <ReceivablesPanel
              branchId={selectedBranchId}
              hasBranches={hasBranches}
              startDate={startDate || undefined}
              endDate={endDate || undefined}
              paymentStatus={
                receivableStatus === "ALL" ? undefined : receivableStatus
              }
              clientId={receivableClientId}
              searchQuery={debouncedSearch.trim() || undefined}
              hideTotals={hideTotals}
              selecting={selectingReceivables}
              onSelectingChange={setSelectingReceivables}
            />
          )}
          {activeTab === "expenses" && (
            <ExpensesOnlyPanel
              selectedBranchId={selectedBranchId}
              branches={branches}
              hasBranches={hasBranches}
              canViewList={canViewList}
              canViewProfit={canViewProfit}
              canCreate={canCreate}
              category={expenseCategory}
              searchQuery={debouncedSearch.trim() || undefined}
              hideTotals={hideTotals}
              startDate={startDate}
              endDate={endDate}
              effectiveStartDate={effectiveStartDate}
              effectiveEndDate={effectiveEndDate}
              currentMonth={currentMonth}
              periodLabel={periodLabel}
              isCurrentPeriod={isCurrentPeriod}
              validRange={validRange}
              onShowClosedPeriods={() => setShowClosedPeriods(true)}
              onShowCreate={() => setShowCreate(true)}
              onSelect={setSelectedExpense}
              onReceipt={setReceiptExpense}
            />
          )}
          {activeTab === "allocation" &&
            (allocationBranchId ? (
              <AllocationReport
                branchId={allocationBranchId}
                period={currentMonth}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Pilih satu cabang untuk melihat alokasi.
              </p>
            ))}
        </div>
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
        open={showFilter && activeTab === "transactions"}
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
      <ReceivablesFilterSheet
        open={showFilter && activeTab === "receivables"}
        onOpenChange={setShowFilter}
        startDate={startDate}
        endDate={endDate}
        paymentStatus={receivableStatus}
        clientId={receivableClientId}
        onApply={(filters) => {
          setFilters({
            startDate: filters.startDate || undefined,
            endDate: filters.endDate || undefined,
            rStatus:
              filters.paymentStatus === "ALL"
                ? undefined
                : filters.paymentStatus,
            clientId: filters.clientId,
          });
        }}
      />
      <ExpenseOnlyFilterSheet
        open={showFilter && activeTab === "expenses"}
        onOpenChange={setShowFilter}
        branchId={selectedBranchId}
        startDate={startDate}
        endDate={endDate}
        category={expenseCategory}
        onApply={(filters) => {
          setFilters({
            startDate: filters.startDate || undefined,
            endDate: filters.endDate || undefined,
            category: filters.category || undefined,
          });
        }}
      />
      <ExpenseDetailSheet
        expense={selectedExpense}
        branches={branches}
        canEdit={canCreate}
        onClose={() => setSelectedExpense(null)}
      />
      <ExpenseReceiptSheet
        expense={receiptExpense}
        canEdit={canCreate}
        onClose={() => setReceiptExpense(null)}
      />
    </div>
  );
}
