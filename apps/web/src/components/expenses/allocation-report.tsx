import { useAllocationReport } from "@/hooks/use-allocations";
import { formatDate, formatMonth, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import type { AllocationConfiguration, AllocationExpression } from "@bengkel/shared";

function describeExpression(
  expression: AllocationExpression,
  configuration: AllocationConfiguration,
): string {
  switch (expression.type) {
    case "income":
      return "Total pemasukan";
    case "jobs":
      return "Jumlah WO selesai";
    case "fixed":
      return formatRupiah(expression.value);
    case "column":
      return (
        configuration.columns.find((column) => column.id === expression.id)
          ?.name ?? expression.id
      );
    case "add":
      return `(${describeExpression(expression.left, configuration)} + ${describeExpression(expression.right, configuration)})`;
    case "subtract":
      return `(${describeExpression(expression.left, configuration)} − ${describeExpression(expression.right, configuration)})`;
    case "multiply": {
      const percentage =
        (expression.numerator * 100) / expression.denominator;
      const factor = Number.isInteger(percentage)
        ? `${percentage}%`
        : `${expression.numerator}/${expression.denominator}`;
      return `${describeExpression(expression.expression, configuration)} × ${factor}`;
    }
  }
}

export function AllocationReport({
  branchId,
  period,
}: {
  branchId: number;
  period: string;
}) {
  const query = useAllocationReport(branchId, period);
  const report = query.data;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-bold">Alokasi harian</h2>
        <p className="text-sm text-muted-foreground">
          {formatMonth(period)} · berdasarkan pemasukan dan pekerjaan selesai
        </p>
      </div>
      {query.isLoading && (
        <p className="text-sm text-muted-foreground">Memuat alokasi...</p>
      )}
      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat alokasi.</AlertDescription>
        </Alert>
      )}
      {report && !report.result && (
        <Alert>
          <AlertDescription>
            {report.status === "unavailable"
              ? "Alokasi tidak tersedia untuk buku ini."
              : "Konfigurasi alokasi belum disiapkan untuk cabang ini."}
          </AlertDescription>
        </Alert>
      )}
      {report?.result && report.configuration && (
        <>
          <SurfaceCard className="space-y-2 p-4">
            <p className="text-sm font-bold">Total bulan</p>
            <div className="flex justify-between gap-3 text-sm"><span>Pemasukan</span><strong className="tabular-nums">{formatRupiah(report.result.totals.income)}</strong></div>
            <div className="flex justify-between gap-3 border-b pb-2 text-sm"><span>Pekerjaan selesai</span><strong className="tabular-nums">{report.result.totals.jobs}</strong></div>
            {report.configuration.columns.map((column) => (
              <div
                key={column.id}
                className="flex justify-between gap-3 text-sm"
              >
                <span className="min-w-0">
                  <span className="block">{column.name}</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {describeExpression(
                      column.expression,
                      report.configuration!,
                    )}
                  </span>
                </span>
                <strong className="tabular-nums">
                  {formatRupiah(report.result!.totals.columns[column.id])}
                </strong>
              </div>
            ))}
            {report.configuration.pockets.map((pocket) => (
              <div
                key={pocket.id}
                className="flex justify-between gap-3 border-t pt-2 text-sm"
              >
                <span>{pocket.name}</span>
                <strong className="tabular-nums">
                  {formatRupiah(report.result!.totals.pockets[pocket.id])}
                </strong>
              </div>
            ))}
          </SurfaceCard>
          <div className="space-y-2">
            {[...report.result.days].reverse().map((day) => (
              <details key={day.date} className="rounded-xl border bg-card p-4">
                <summary className="cursor-pointer text-sm font-bold">
                  {formatDate(day.date)} · {day.jobs} pekerjaan ·{" "}
                  {formatRupiah(day.income)} masuk
                </summary>
                <div className="mt-3 space-y-2">
                  {report.configuration!.columns.map((column) => (
                    <div
                      key={column.id}
                      className="flex justify-between gap-3 text-sm"
                    >
                      <span>{column.name}</span>
                      <span className="tabular-nums">
                        {formatRupiah(day.columns[column.id])}
                      </span>
                    </div>
                  ))}
                  {report.configuration!.pockets.map((pocket) => (
                    <div
                      key={pocket.id}
                      className="flex justify-between gap-3 border-t pt-2 text-sm font-semibold"
                    >
                      <span>{pocket.name}</span>
                      <span className="tabular-nums">
                        {formatRupiah(day.pockets[pocket.id])}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Alokasi adalah perhitungan dan tidak otomatis menjadi transaksi
            pengeluaran.
          </p>
        </>
      )}
    </section>
  );
}
