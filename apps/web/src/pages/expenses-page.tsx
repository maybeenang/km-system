import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { SlidersHorizontal } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatDate, formatJakartaDate } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PhotoView } from "@/components/work-orders/photo-view";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReceivablesPanel } from "@/components/expenses/receivables-panel";
import { FinanceTransactionsPanel } from "@/components/expenses/finance-transactions-panel";
import { ClosingsPanel } from "@/components/expenses/closings-panel";
import { ClosedPeriodSheet } from "@/components/expenses/closed-period-sheet";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateExpenseSheet } from "@/components/expenses/create-expense-sheet";
import { CreateIncomeSheet } from "@/components/expenses/create-income-sheet";
import {
  FinanceFilterSheet,
  type FinanceTypeFilter,
} from "@/components/expenses/finance-filter-sheet";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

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
  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];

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
        {branches.length > 1 && activeTab !== "closings" && (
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
          <FinanceTransactionsPanel
            selectedBranchId={selectedBranchId}
            branches={branches}
            canViewList={canViewList}
            canViewProfit={canViewProfit}
            canCreate={canCreate}
            typeFilter={typeFilter}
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
            onReceipt={setReceiptKey}
          />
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
