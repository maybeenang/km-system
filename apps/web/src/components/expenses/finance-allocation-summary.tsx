import { useQueries } from "@tanstack/react-query";
import { allocationService } from "@/services/allocation-service";
import { formatJakartaDate, formatMonth, formatRupiah } from "@/lib/format";

export function FinanceAllocationSummary({ branchId, startDate, endDate }: {
  branchId?: number;
  startDate: string;
  endDate: string;
}) {
  const today = formatJakartaDate(new Date());
  const lastDate = endDate && endDate < today ? endDate : today;
  const valid = /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(startDate) && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(endDate) && startDate <= endDate;
  const first = Number(startDate.slice(0, 4)) * 12 + Number(startDate.slice(5, 7)) - 1;
  const last = Number(lastDate.slice(0, 4)) * 12 + Number(lastDate.slice(5, 7)) - 1;
  const count = valid && startDate <= lastDate ? last - first + 1 : 0;
  const periods = count > 0 && count <= 24 ? Array.from({ length: count }, (_, index) => {
    const month = first + index;
    return `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}`;
  }) : [];
  const queries = useQueries({
    queries: periods.map((period) => ({
      queryKey: ["allocation", "report", branchId, period],
      queryFn: () => allocationService.report(branchId!, period),
      enabled: !!branchId,
    })),
  });

  return (
    <div className="flex flex-col gap-3 py-4">
      <p className="text-sm font-bold">Alokasi</p>
      {!valid && <p className="text-xs text-muted-foreground">Pilih tanggal awal dan akhir untuk melihat alokasi.</p>}
      {valid && startDate > today && <p className="text-xs text-muted-foreground">Alokasi belum tersedia untuk tanggal mendatang.</p>}
      {count > 24 && <p className="text-xs text-muted-foreground">Pilih rentang hingga 24 bulan untuk melihat alokasi.</p>}
      {periods.map((period, index) => {
        const query = queries[index];
        const report = query.data;
        const days = report?.result?.days.filter((day) => day.date >= startDate && day.date <= lastDate) ?? [];
        return (
          <div key={period} className="flex flex-col gap-2">
            {periods.length > 1 && <p className="text-xs font-semibold text-muted-foreground">{formatMonth(period)}</p>}
            {query.isLoading && <p className="text-xs text-muted-foreground">Memuat alokasi...</p>}
            {query.isError && <p className="text-xs text-destructive">Gagal memuat alokasi.</p>}
            {report && !report.result && <p className="text-xs text-muted-foreground">{report.status === "unconfigured" ? "Konfigurasi alokasi belum disiapkan." : "Alokasi tidak tersedia untuk periode ini."}</p>}
            {report?.result && report.configuration && report.configuration.columns.length === 0 && <p className="text-xs text-muted-foreground">Belum ada kolom alokasi.</p>}
            {report?.result && report.configuration?.columns.map((column) => (
              <div key={column.id} className="flex justify-between gap-3 text-sm">
                <span>{column.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatRupiah(days.reduce((sum, day) => sum + day.columns[column.id], 0))}</span>
              </div>
            ))}
            {report?.result && report.configuration?.pockets.map((pocket) => (
              <div key={pocket.id} className="flex justify-between gap-3 text-sm font-semibold">
                <span>{pocket.name}</span>
                <span className="shrink-0 tabular-nums">{formatRupiah(days.reduce((sum, day) => sum + day.pockets[pocket.id], 0))}</span>
              </div>
            ))}
          </div>
        );
      })}
      {periods.length > 0 && <p className="text-xs text-muted-foreground">Kantong mengelompokkan kolom. Alokasi tidak mengubah kas bersih{endDate > today ? " dan dihitung sampai hari ini" : ""}.</p>}
    </div>
  );
}
