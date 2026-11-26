import { CalendarDays, ChevronDown, Plus } from "lucide-react";
import type { FinanceFeedItem } from "@bengkel/shared";
import type { Branch } from "@/services/branch-service";
import { useFinanceFeedQuery, useProfitQuery } from "@/hooks/use-expenses";
import { formatMonth, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";
import { SurfaceCard } from "@/components/ui/surface-card";
import { FinanceTransactionList } from "@/components/expenses/finance-transaction-list";

type Props = {
  selectedBranchId?: number;
  branches: Branch[];
  hasBranches: boolean;
  canViewList: boolean;
  canViewProfit: boolean;
  canCreate: boolean;
  category: string;
  searchQuery?: string;
  hideTotals: boolean;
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
  onSelect: (item: FinanceFeedItem) => void;
  onReceipt: (item: FinanceFeedItem) => void;
};

export function ExpensesOnlyPanel({
  selectedBranchId,
  branches,
  hasBranches,
  canViewList,
  canViewProfit,
  canCreate,
  category,
  searchQuery,
  hideTotals,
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
      type: "EXPENSE",
      category: category || undefined,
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
          <AlertDescription>Gagal memuat ringkasan pengeluaran.</AlertDescription>
        </Alert>
      )}

      {canViewProfit && !hideTotals && (
        <SurfaceCard className="space-y-1 p-5">
          <p className="text-sm font-semibold text-foreground">
            Total pengeluaran
          </p>
          <p className="font-display text-[36px] leading-none font-bold tracking-tight tabular-nums text-destructive">
            {profit && validRange ? formatRupiah(profit.totalExpense) : "—"}
          </p>
          <p className="text-xs text-muted-foreground">
            {selectedBranchId
              ? branchNames.get(selectedBranchId)
              : "Semua cabang"}
          </p>
        </SurfaceCard>
      )}

      {canCreate && hasBranches && (
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => onShowCreate()}
        >
          <Plus data-icon="inline-start" />
          <span>Catat pengeluaran</span>
        </Button>
      )}

      {canViewList && (
        <>
          <p className="text-sm font-semibold text-foreground">
            {startDate || endDate
              ? "Pengeluaran"
              : `Pengeluaran · ${formatMonth(currentMonth)}`}
          </p>
          <FinanceTransactionList
            items={items}
            branches={branches}
            selectedBranchId={selectedBranchId}
            validRange={validRange}
            isError={isError}
            isLoading={isLoading}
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
            loadingLabel="Memuat pengeluaran..."
          />
        </>
      )}
    </>
  );
}
