import { CalendarClock } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";
import { useCurrentCashFlow } from "@/hooks/use-expenses";
import { useAllocationReport } from "@/hooks/use-allocations";
import { formatDate, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const chartConfig = {
  income: { label: "Pemasukan", color: "var(--color-success)" },
  expense: { label: "Pengeluaran", color: "var(--color-destructive)" },
} satisfies ChartConfig;

export function CurrentPeriodOverview({
  branchId,
  branchName,
}: {
  branchId?: number;
  branchName: string;
}) {
  const report = useCurrentCashFlow(branchId);
  const allocation = useAllocationReport(
    branchId,
    report.data?.endDate.slice(0, 7) ?? "",
  );
  if (report.isLoading)
    return (
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Memuat ringkasan periode berjalan...
      </p>
    );
  if (report.isError || !report.data)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          Gagal memuat ringkasan periode berjalan.
        </AlertDescription>
      </Alert>
    );
  const { startDate, endDate, days } = report.data;
  const lastDay = Number(endDate.slice(8));
  const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, (_, index) => {
    const start = index * 7 + 1;
    const end = Math.min(start + 6, lastDay);
    const entries = days.filter((item) => {
      const day = Number(item.date.slice(8));
      return day >= start && day <= end;
    });
    return {
      start,
      end,
      income: entries.reduce((sum, item) => sum + item.totalIncome, 0),
      expense: entries.reduce((sum, item) => sum + item.totalExpense, 0),
    };
  });
  const income = weeks.reduce((sum, week) => sum + week.income, 0);
  const expense = weeks.reduce((sum, week) => sum + week.expense, 0);
  const chartData = weeks.map((week) => ({
    ...week,
    label:
      week.start === week.end
        ? String(week.start)
        : `${week.start}–${week.end}`,
  }));
  return (
    <div className="flex flex-col gap-4">
      <SurfaceCard className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Periode berjalan · {branchName}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold">
              1 – {formatDate(endDate)}
            </h2>
          </div>
          <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
            Berjalan
          </span>
        </div>
        <div className="flex items-start gap-3 rounded-xl bg-muted/70 p-3">
          <CalendarClock className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="text-sm font-semibold">
              Tutup buku otomatis setiap awal bulan
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Ringkasan sampai {formatDate(endDate)}.
            </p>
          </div>
        </div>
      </SurfaceCard>
      <SurfaceCard className="flex flex-col gap-4 p-4">
        <div>
          <h3 className="font-display text-xl font-bold">
            Arus kas periode berjalan
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Pemasukan dan pengeluaran per 7 hari, {formatDate(startDate)} –{" "}
            {formatDate(endDate)}.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm bg-success" />
            Pemasukan
          </span>
          <span className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm bg-destructive" />
            Pengeluaran
          </span>
        </div>
        {income === 0 && expense === 0 ? (
          <p className="flex h-32 items-center justify-center rounded-xl bg-muted/50 text-center text-sm text-muted-foreground">
            Belum ada transaksi pada periode ini.
          </p>
        ) : (
          <ChartContainer
            config={chartConfig}
            className="aspect-auto h-40 w-full"
            aria-label="Grafik pemasukan dan pengeluaran per 7 hari; rincian tersedia setelah grafik."
          >
            <BarChart
              accessibilityLayer
              data={chartData}
              margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
            >
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine
                tickMargin={8}
                fontSize={10}
              />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              <Bar
                dataKey="income"
                fill="var(--color-income)"
                radius={[4, 4, 0, 0]}
                maxBarSize={16}
                isAnimationActive={false}
              />
              <Bar
                dataKey="expense"
                fill="var(--color-expense)"
                radius={[4, 4, 0, 0]}
                maxBarSize={16}
                isAnimationActive={false}
              />
            </BarChart>
          </ChartContainer>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">
              Rincian arus kas per rentang tanggal
            </caption>
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Tanggal</th>
                <th className="py-2 text-right font-medium">Pemasukan</th>
                <th className="py-2 text-right font-medium">Pengeluaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {weeks.map((week) => (
                <tr key={week.start}>
                  <th className="py-2 font-medium">
                    {week.start === week.end
                      ? week.start
                      : `${week.start}–${week.end}`}
                  </th>
                  <td className="py-2 text-right tabular-nums">
                    {formatRupiah(week.income)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {formatRupiah(week.expense)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="divide-y divide-border">
          <div className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="text-muted-foreground">Pemasukan</span>
            <span className="font-display text-lg font-semibold tabular-nums">
              {formatRupiah(income)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="text-muted-foreground">Pengeluaran</span>
            <span className="font-display text-lg font-semibold tabular-nums">
              {formatRupiah(expense)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 pt-4">
            <span className="text-sm font-bold">Kas bersih</span>
            <span className="font-display text-2xl font-bold tabular-nums">
              {formatRupiah(income - expense)}
            </span>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Hanya transaksi kas yang sudah tercatat. Piutang belum termasuk
          pemasukan.
        </p>
      </SurfaceCard>
      <SurfaceCard className="flex flex-col gap-3 p-4">
        <div>
          <h3 className="font-display text-xl font-bold">Alokasi periode berjalan</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Total setiap kolom dari tanggal 1 sampai {formatDate(endDate)}.
          </p>
        </div>
        {allocation.isLoading && (
          <p className="text-sm text-muted-foreground">Memuat alokasi...</p>
        )}
        {allocation.isError && (
          <Alert variant="destructive"><AlertDescription>Gagal memuat alokasi.</AlertDescription></Alert>
        )}
        {allocation.data && !allocation.data.result && (
          <p className="text-sm text-muted-foreground">
            {allocation.data.status === "unavailable"
              ? "Alokasi tidak tersedia untuk periode ini."
              : "Konfigurasi alokasi belum disiapkan untuk cabang ini."}
          </p>
        )}
        {allocation.data?.result && allocation.data.configuration && (
          <>
            {allocation.data.configuration.columns.length === 0 && (
              <p className="text-sm text-muted-foreground">Belum ada kolom alokasi.</p>
            )}
            <div className="divide-y divide-border">
              {allocation.data.configuration.columns.map((column) => (
                <div key={column.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span>{column.name}</span>
                  <strong className="shrink-0 font-display text-lg tabular-nums">
                    {formatRupiah(allocation.data!.result!.totals.columns[column.id])}
                  </strong>
                </div>
              ))}
              {allocation.data.configuration.pockets.map((pocket) => (
                <div key={pocket.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="font-semibold">{pocket.name}</span>
                  <strong className="shrink-0 font-display text-lg tabular-nums">
                    {formatRupiah(allocation.data!.result!.totals.pockets[pocket.id])}
                  </strong>
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Kantong mengelompokkan kolom. Alokasi tidak otomatis menjadi pengeluaran kas.
            </p>
          </>
        )}
      </SurfaceCard>
    </div>
  );
}
