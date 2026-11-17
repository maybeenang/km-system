import { formatRupiah } from "@/lib/format";
import { SurfaceCard } from "@/components/ui/surface-card";

type Props = {
  totalJobs: number;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
};

export function ClosingSummary({
  totalJobs,
  totalIncome,
  totalExpense,
  netProfit,
}: Props) {
  const rows = [
    { label: "Pekerjaan selesai", value: `${totalJobs} pekerjaan` },
    { label: "Pemasukan", value: formatRupiah(totalIncome) },
    { label: "Pengeluaran", value: formatRupiah(totalExpense) },
  ];
  return (
    <SurfaceCard className="px-4">
      <div className="divide-y divide-border">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 py-3.5 text-sm"
          >
            <span className="text-muted-foreground">{row.label}</span>
            <span className="text-right font-display text-base font-semibold tabular-nums">
              {row.value}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-4">
          <span className="text-sm font-bold">Kas bersih</span>
          <span className="text-right font-display text-2xl font-bold tabular-nums">
            {formatRupiah(netProfit)}
          </span>
        </div>
      </div>
    </SurfaceCard>
  );
}
