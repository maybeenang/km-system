import type { FinanceFeedItem } from "@bengkel/shared";
import type { Branch } from "@/services/branch-service";
import { formatDayLabel, formatRupiah } from "@/lib/format";
import { useAllocationReport } from "@/hooks/use-allocations";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import { FinanceTransactionItem } from "@/components/expenses/finance-transaction-item";

type Props = {
  items: FinanceFeedItem[];
  branches: Branch[];
  selectedBranchId?: number;
  validRange: boolean;
  isError: boolean;
  isLoading: boolean;
  canViewAllocation: boolean;
  onReceipt: (key: string | null) => void;
};

export function FinanceTransactionList({
  items,
  branches,
  selectedBranchId,
  validRange,
  isError,
  isLoading,
  canViewAllocation,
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
                  onReceipt={onReceipt}
                />
              ))}
            </div>
            {canViewAllocation && selectedBranchId && (
              <DailyAllocation branchId={selectedBranchId} day={day} />
            )}
          </SurfaceCard>
        ))}
    </div>
  );
}

function DailyAllocation({ branchId, day }: { branchId: number; day: string }) {
  const report = useAllocationReport(branchId, day.slice(0, 7));
  const allocation = report.data?.result?.days.find((item) => item.date === day);
  const configuration = report.data?.configuration;

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 py-3">
      <p className="text-xs font-semibold text-muted-foreground">Alokasi harian</p>
      {report.isLoading && <p className="text-xs text-muted-foreground">Memuat alokasi...</p>}
      {report.isError && <p className="text-xs text-destructive">Gagal memuat alokasi.</p>}
      {report.data && (!allocation || !configuration) && (
        <p className="text-xs text-muted-foreground">
          {report.data.status === "unconfigured" ? "Konfigurasi alokasi belum disiapkan." : "Alokasi tidak tersedia untuk tanggal ini."}
        </p>
      )}
      {allocation && configuration && configuration.columns.length === 0 && (
        <p className="text-xs text-muted-foreground">Belum ada kolom alokasi.</p>
      )}
      {allocation && configuration?.columns.map((column) => (
        <div key={column.id} className="flex justify-between gap-3 text-sm">
          <span>{column.name}</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatRupiah(allocation.columns[column.id])}</span>
        </div>
      ))}
      {allocation && configuration?.pockets.map((pocket) => (
        <div key={pocket.id} className="flex justify-between gap-3 text-sm font-semibold">
          <span>{pocket.name}</span>
          <span className="shrink-0 tabular-nums">{formatRupiah(allocation.pockets[pocket.id])}</span>
        </div>
      ))}
    </div>
  );
}
