import { ArrowDownLeft, ArrowUpRight, Clock3 } from "lucide-react";
import type { ProfitSummary } from "@/services/expense-service";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SurfaceCard } from "@/components/ui/surface-card";
import { FinanceAllocationSummary } from "@/components/expenses/finance-allocation-summary";

type Props = {
  profit?: ProfitSummary;
  validRange: boolean;
  branchId?: number;
  startDate?: string;
  endDate?: string;
  showAllocation?: boolean;
  branchName?: string;
  showReceivables: boolean;
  receivables: {
    isError: boolean;
    data?: { count: number; total: number | null };
  };
};

export function FinanceCashSummary({
  profit,
  validRange,
  branchId,
  startDate,
  endDate,
  showAllocation = false,
  branchName,
  showReceivables,
  receivables,
}: Props) {
  const rows = [
    {
      label: "Masuk",
      icon: ArrowDownLeft,
      color: "text-success",
      value:
        profit && validRange ? `+ ${formatRupiah(profit.totalIncome)}` : "—",
    },
    {
      label: "Keluar",
      icon: ArrowUpRight,
      color: "text-destructive",
      value:
        profit && validRange ? `- ${formatRupiah(profit.totalExpense)}` : "—",
    },
  ];
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-foreground">Kas bersih</p>
      <p className="font-display text-[40px] leading-none font-bold tracking-tight tabular-nums text-foreground">
        {profit && validRange ? formatRupiah(profit.netProfit) : "—"}
      </p>
      <p className="text-xs text-muted-foreground">
        Uang masuk dikurangi uang keluar{branchName ? `, ${branchName}` : ""}
      </p>
      <SurfaceCard className="divide-y divide-border px-4">
        {rows.map(({ label, icon: Icon, color, value }) => (
          <div key={label} className="flex items-center gap-3 py-4 text-sm">
            <Icon className={cn("size-5", color)} />
            <span className="flex-1 font-semibold text-foreground">
              {label}
            </span>
            <span
              className={cn(
                "font-display text-lg font-semibold tabular-nums",
                color,
              )}
            >
              {value}
            </span>
          </div>
        ))}
        {showReceivables && (
          <div className="flex items-center gap-3 py-4 text-sm">
            <Clock3 className="size-5 text-warning" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-foreground">Piutang</p>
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
        {showAllocation && branchId && startDate && endDate && (
          <FinanceAllocationSummary
            branchId={branchId}
            startDate={startDate}
            endDate={endDate}
          />
        )}
      </SurfaceCard>
    </div>
  );
}
