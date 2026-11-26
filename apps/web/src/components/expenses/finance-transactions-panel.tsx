import { ArrowDownLeft, CalendarDays, ChevronDown, Plus } from "lucide-react";
import type { FinanceFeedItem } from "@bengkel/shared";
import type { Branch } from "@/services/branch-service";
import { useFinanceFeedQuery, useProfitQuery } from "@/hooks/use-expenses";
import { useReceivablesSummary } from "@/hooks/use-work-orders";
import { formatMonth } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FinanceCashSummary } from "@/components/expenses/finance-cash-summary";
import { FinanceTransactionList } from "@/components/expenses/finance-transaction-list";
import type { FinanceTypeFilter } from "@/components/expenses/finance-filter-sheet";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";

type Props = {
  selectedBranchId?: number;
  branches: Branch[];
  hasBranches: boolean;
  canViewList: boolean;
  canViewProfit: boolean;
  canCreate: boolean;
  typeFilter: FinanceTypeFilter;
  searchQuery?: string;
  hideTotals: boolean;
  hasBranchAllocation: boolean;
  startDate: string;
  endDate: string;
  effectiveStartDate: string;
  effectiveEndDate: string;
  currentMonth: string;
  periodLabel: string;
  isCurrentPeriod: boolean;
  validRange: boolean;
  onShowClosedPeriods: () => void;
  onShowCreate: () => void;
  onShowCreateIncome: () => void;
  onSelect: (item: FinanceFeedItem) => void;
  onReceipt: (item: FinanceFeedItem) => void;
};

export function FinanceTransactionsPanel({
  selectedBranchId,
  branches,
  hasBranches,
  canViewList,
  canViewProfit,
  canCreate,
  typeFilter,
  searchQuery,
  hideTotals,
  hasBranchAllocation,
  startDate,
  endDate,
  effectiveStartDate,
  effectiveEndDate,
  currentMonth,
  periodLabel,
  isCurrentPeriod,
  validRange,
  onShowClosedPeriods,
  onShowCreate,
  onShowCreateIncome,
  onSelect,
  onReceipt,
}: Props) {
  const branchNames = new Map(
    branches.map((branch) => [branch.id, branch.name]),
  );
  const range = {
    startDate: effectiveStartDate || undefined,
    endDate: effectiveEndDate || undefined,
  };
  const { data: profit, isError: profitError } = useProfitQuery(
    selectedBranchId,
    canViewProfit && validRange && hasBranches && !hideTotals,
    range,
  );
  const receivables = useReceivablesSummary(
    selectedBranchId,
    canViewProfit && canViewList && hasBranches && !hideTotals,
  );
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useFinanceFeedQuery(
    {
      branchId: selectedBranchId,
      type: typeFilter === "ALL" ? undefined : typeFilter,
      q: searchQuery || undefined,
      ...range,
    },
    20,
    canViewList && validRange && hasBranches,
  );
  const items = data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-13 w-full justify-start gap-3"
        onClick={() => onShowClosedPeriods()}
        aria-label={`Periode ${periodLabel}, lihat periode yang sudah ditutup`}
      >
        <CalendarDays />
        <span className="min-w-0 flex-1 truncate text-left">{periodLabel}</span>
        {isCurrentPeriod && <Badge variant="neutral">Periode berjalan</Badge>}
        <ChevronDown />
      </Button>
      {!validRange && (
        <Alert variant="destructive">
          <AlertDescription>
            Tanggal awal harus sebelum atau sama dengan tanggal akhir.
          </AlertDescription>
        </Alert>
      )}
      {profitError && validRange && !hideTotals && (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat ringkasan kas.</AlertDescription>
        </Alert>
      )}

      {canViewProfit && !hideTotals && (
        <FinanceCashSummary
          profit={profit}
          validRange={validRange}
          branchId={selectedBranchId}
          startDate={effectiveStartDate}
          endDate={effectiveEndDate}
          showAllocation={Boolean(selectedBranchId && hasBranchAllocation)}
          branchName={
            selectedBranchId
              ? branchNames.get(selectedBranchId)
              : "Semua cabang"
          }
          showReceivables={canViewList}
          receivables={receivables}
        />
      )}

      {canCreate && hasBranches && (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => onShowCreate()}
          >
            <Plus data-icon="inline-start" />
            <span>Catat pengeluaran</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => onShowCreateIncome()}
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
          <FinanceTransactionList
            items={items}
            branches={branches}
            selectedBranchId={selectedBranchId}
            validRange={validRange}
            isError={isError}
            isLoading={isLoading}
            showDailyAllocation={Boolean(
              canViewProfit &&
                selectedBranchId &&
                hasBranchAllocation &&
                !hideTotals,
            )}
            canEditReceipt={canCreate}
            onSelect={onSelect}
            onReceipt={onReceipt}
          />

          <InfiniteScrollSentinel
            hasNextPage={hasNextPage}
            isFetching={isFetching}
            isFetchingNextPage={isFetchingNextPage}
            isFetchNextPageError={isFetchNextPageError}
            fetchNextPage={fetchNextPage}
            loadingLabel="Memuat transaksi..."
          />

          <p className="px-1 text-xs text-muted-foreground">
            Hutang dan N/A belum termasuk pemasukan atau kas bersih. Pekerjaan
            berstatus Lunas masuk otomatis sebagai pemasukan.
          </p>
        </>
      )}
    </>
  );
}
