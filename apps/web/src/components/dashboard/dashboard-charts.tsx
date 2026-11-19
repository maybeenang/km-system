import { Bar, BarChart, XAxis, YAxis } from "recharts";
import { useCurrentCashFlow } from "@/hooks/use-expenses";
import { useDashboardWorkSummary } from "@/hooks/use-work-orders";
import { formatDate, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const cashConfig = {
  income: { label: "Pemasukan", color: "var(--color-success)" },
  expense: { label: "Pengeluaran", color: "var(--color-destructive)" },
} satisfies ChartConfig;
const workConfig = {
  completed: { label: "Pekerjaan selesai", color: "var(--color-foreground)" },
} satisfies ChartConfig;

export function DashboardCharts({ branchId }: { branchId?: number }) {
  const cash = useCurrentCashFlow(branchId);
  const work = useDashboardWorkSummary(branchId);
  return (
    <section className="flex flex-col gap-4" aria-label="Ringkasan dashboard">
      <div>
        <h2 className="text-base font-bold">Ringkasan bulan ini</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Tanggal 1 sampai hari ini · waktu Jakarta
        </p>
      </div>
      {cash.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat grafik arus kas.</AlertDescription>
        </Alert>
      ) : cash.isLoading || !cash.data ? (
        <p className="text-sm text-muted-foreground">
          Memuat grafik arus kas...
        </p>
      ) : (
        <CashChart data={cash.data} />
      )}
      {work.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat ringkasan pekerjaan.</AlertDescription>
        </Alert>
      ) : work.isLoading || !work.data ? (
        <p className="text-sm text-muted-foreground">
          Memuat ringkasan pekerjaan...
        </p>
      ) : (
        <WorkCharts data={work.data} />
      )}
    </section>
  );
}

function CashChart({
  data,
}: {
  data: NonNullable<ReturnType<typeof useCurrentCashFlow>["data"]>;
}) {
  const lastDay = Number(data.endDate.slice(8));
  const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, (_, i) => {
    const start = i * 7 + 1,
      end = Math.min(start + 6, lastDay);
    const entries = data.days.filter((d) => {
      const day = Number(d.date.slice(8));
      return day >= start && day <= end;
    });
    return {
      label: start === end ? `${start}` : `${start}–${end}`,
      income: entries.reduce((sum, d) => sum + d.totalIncome, 0),
      expense: entries.reduce((sum, d) => sum + d.totalExpense, 0),
    };
  });
  const hasData = weeks.some((week) => week.income || week.expense);
  return (
    <SurfaceCard className="flex flex-col gap-3 p-4">
      <div>
        <h3 className="font-display text-xl font-bold">
          Pemasukan & pengeluaran
        </h3>
        <p className="text-xs text-muted-foreground">
          Per 7 hari · 1 – {formatDate(data.endDate)}
        </p>
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-success" />
          Pemasukan
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-destructive" />
          Pengeluaran
        </span>
      </div>
      {hasData ? (
        <ChartContainer config={cashConfig} className="aspect-auto h-40 w-full">
          <BarChart
            accessibilityLayer
            data={weeks}
            margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
          >
            <XAxis
              dataKey="label"
              tickLine={false}
              tickMargin={8}
              fontSize={10}
            />
            <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
            <Bar
              dataKey="income"
              fill="var(--color-income)"
              radius={[4, 4, 0, 0]}
              maxBarSize={18}
            />
            <Bar
              dataKey="expense"
              fill="var(--color-expense)"
              radius={[4, 4, 0, 0]}
              maxBarSize={18}
            />
          </BarChart>
        </ChartContainer>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Belum ada transaksi periode ini.
        </p>
      )}
      <div className="sr-only">
        <ul>
          {weeks.map((week) => (
            <li key={week.label}>
              Tanggal {week.label}: pemasukan {formatRupiah(week.income)},
              pengeluaran {formatRupiah(week.expense)}
            </li>
          ))}
        </ul>
      </div>
    </SurfaceCard>
  );
}

function WorkCharts({
  data,
}: {
  data: NonNullable<ReturnType<typeof useDashboardWorkSummary>["data"]>;
}) {
  const lastDay = Number(data.endDate.slice(8));
  const daily = Array.from({ length: lastDay }, (_, i) => ({
    label: String(i + 1),
    completed:
      data.days.find((day) => Number(day.date.slice(8)) === i + 1)?.completed ??
      0,
  }));
  const total = data.days.reduce((sum, day) => sum + day.completed, 0);
  return (
    <>
      <SurfaceCard className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold">
              Pekerjaan selesai
            </h3>
            <p className="text-xs text-muted-foreground">
              Per tanggal ·{" "}
              {data.canViewTeam
                ? "seluruh tim"
                : "pekerjaan yang dapat Anda lihat"}
            </p>
          </div>
          <span className="font-display text-2xl font-bold tabular-nums">
            {total}
          </span>
        </div>
        {total ? (
          <ChartContainer
            config={workConfig}
            className="aspect-auto h-40 w-full"
          >
            <BarChart
              accessibilityLayer
              data={daily}
              margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
            >
              <XAxis
                dataKey="label"
                tickLine={false}
                tickMargin={8}
                fontSize={10}
                interval="preserveStartEnd"
              />
              <YAxis allowDecimals={false} hide />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              <Bar
                dataKey="completed"
                fill="var(--color-completed)"
                radius={[4, 4, 0, 0]}
                maxBarSize={18}
              />
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Belum ada pekerjaan selesai periode ini.
          </p>
        )}
        <div className="sr-only">
          <ul>
            {daily.map((day) => (
              <li key={day.label}>
                Tanggal {day.label}: {day.completed} pekerjaan selesai
              </li>
            ))}
          </ul>
        </div>
      </SurfaceCard>
      {data.canViewTeam && (
        <SurfaceCard className="flex flex-col gap-3 p-4">
          <div>
            <h3 className="font-display text-xl font-bold">
              Pekerjaan per pelaksana
            </h3>
            <p className="text-xs text-muted-foreground">
              Maksimal 10 pelaksana · berdasarkan jumlah pekerjaan selesai
            </p>
          </div>
          {!data.employees.length ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Belum ada pekerjaan selesai periode ini.
            </p>
          ) : (
            <>
              <ChartContainer
                config={workConfig}
                className="aspect-auto w-full"
                style={{ height: Math.max(100, data.employees.length * 36) }}
              >
                <BarChart
                  accessibilityLayer
                  layout="vertical"
                  data={data.employees.map((employee) => ({
                    ...employee,
                    label: employee.name ?? "Tidak ditugaskan",
                  }))}
                  margin={{ left: 0, right: 12, top: 0, bottom: 0 }}
                >
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis
                    dataKey="label"
                    type="category"
                    tickLine={false}
                    axisLine={false}
                    width={100}
                    fontSize={10}
                    tickFormatter={(name: string) =>
                      name.length > 15 ? `${name.slice(0, 14)}…` : name
                    }
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent />}
                  />
                  <Bar
                    dataKey="completed"
                    fill="var(--color-completed)"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={14}
                  />
                </BarChart>
              </ChartContainer>
              <ul className="divide-y divide-border">
                {data.employees.map((employee) => (
                  <li
                    key={employee.userId ?? "unassigned"}
                    className="flex justify-between gap-2 py-2 text-sm"
                  >
                    <span className="font-medium">
                      {employee.name ?? "Tidak ditugaskan"}
                    </span>
                    <span className="shrink-0 font-display text-lg font-bold tabular-nums">
                      {employee.completed}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </SurfaceCard>
      )}
    </>
  );
}
