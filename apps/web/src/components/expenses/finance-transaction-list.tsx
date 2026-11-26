import type { FinanceFeedItem } from "@bengkel/shared";
import type { Branch } from "@/services/branch-service";
import { formatDayLabel } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import { FinanceTransactionItem } from "@/components/expenses/finance-transaction-item";
import { DailyAllocation } from "@/components/expenses/daily-allocation";

type Props = {
  items: FinanceFeedItem[];
  branches: Branch[];
  selectedBranchId?: number;
  validRange: boolean;
  isError: boolean;
  isLoading: boolean;
  showDailyAllocation?: boolean;
  canEditReceipt?: boolean;
  onSelect: (item: FinanceFeedItem) => void;
  onReceipt: (item: FinanceFeedItem) => void;
};

export function FinanceTransactionList({
  items,
  branches,
  selectedBranchId,
  validRange,
  isError,
  isLoading,
  showDailyAllocation = false,
  canEditReceipt = false,
  onSelect,
  onReceipt,
}: Props) {
  if (!validRange) return null;
  if (isError)
    return (
      <Alert variant="destructive">
        <AlertDescription>Gagal memuat transaksi.</AlertDescription>
      </Alert>
    );
  if (isLoading)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Memuat transaksi...
      </p>
    );
  if (!items.length)
    return (
      <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
        Belum ada transaksi.
      </SurfaceCard>
    );
  const groups = new Map<string, FinanceFeedItem[]>();
  for (const item of items)
    groups.set(item.transactionDate, [
      ...(groups.get(item.transactionDate) ?? []),
      item,
    ]);
  const branchNames = new Map(
    branches.map((branch) => [branch.id, branch.name]),
  );
  return (
    <div className="flex flex-col gap-3">
      {[...groups.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([day, entries]) => (
          <SurfaceCard key={day} className="px-4 pt-3 pb-1">
            <p className="text-xs text-muted-foreground">
              {formatDayLabel(day)}
            </p>
            <div className="divide-y divide-border/60">
              {entries.map((item) => (
                <FinanceTransactionItem
                  key={`${item.source}-${item.id}`}
                  item={item}
                  selectedBranchId={selectedBranchId}
                  branchCount={branches.length}
                  branchName={branchNames.get(item.branchId)}
                  canEditReceipt={canEditReceipt}
                  onSelect={onSelect}
                  onReceipt={onReceipt}
                />
              ))}
              {showDailyAllocation && selectedBranchId && (
                <DailyAllocation branchId={selectedBranchId} day={day} />
              )}
            </div>
          </SurfaceCard>
        ))}
    </div>
  );
}
