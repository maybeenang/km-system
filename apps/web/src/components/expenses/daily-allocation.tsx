import { formatRupiah } from "@/lib/format";
import { useAllocationReport } from "@/hooks/use-allocations";

export function DailyAllocation({ branchId, day }: { branchId: number; day: string }) {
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
