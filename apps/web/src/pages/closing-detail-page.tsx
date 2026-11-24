import { PageRefreshButton } from "@/components/layout/page-refresh";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useClosingDetail } from "@/hooks/use-closings";
import { formatDateTime, formatMonth, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { ClosingSummary } from "@/components/expenses/closing-summary";
import { ClosingTransactions } from "@/components/expenses/closing-transactions";
import { AllocationReport } from "@/components/expenses/allocation-report";

export function ClosingDetailPage() {
  const { id } = useParams();
  const value = Number(id);
  const closingId =
    Number.isSafeInteger(value) && value > 0 ? value : undefined;
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canView = hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT);
  const navigate = useNavigate();
  const location = useLocation();
  const backTo =
    typeof location.state?.from === "string" &&
    /^\/(closings|expenses)(?:\?|$)/.test(location.state.from)
      ? location.state.from
      : "/closings";
  const query = useClosingDetail(canView ? closingId : undefined);
  const closing = query.data;
  if (!canView) return <Navigate to="/" replace />;
  const highestCategory = Math.max(
    0,
    ...(closing?.expenseCategories.map((category) => category.total) ?? []),
  );
  const expenseCount =
    closing?.expenseCategories.reduce(
      (total, category) => total + category.count,
      0,
    ) ?? 0;
  const [year, month] = closing?.period.split("-").map(Number) ?? [];
  const lastDay =
    year && month ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 0;
  return (
    <main className="min-h-screen bg-background px-5 pt-6 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <header className="relative flex min-h-11 items-center justify-center">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="absolute left-0 rounded-full"
            aria-label="Kembali ke tutup buku"
            onClick={() => navigate(backTo)}
          >
            <ArrowLeft />
          </Button>
          <h1 className="text-lg font-bold">Buku ditutup</h1>
          <PageRefreshButton className="absolute right-0" />
        </header>
        {query.isLoading && closingId && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat rekapan...
          </p>
        )}
        {(!closingId || query.isError) && (
          <Alert variant="destructive">
            <AlertDescription>
              Rekapan tidak ditemukan atau tidak dapat diakses.
            </AlertDescription>
          </Alert>
        )}
        {closing && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">Sudah ditutup</Badge>
              <span className="text-xs text-muted-foreground">
                Ditutup {formatDateTime(closing.closedAt)} WIB
              </span>
            </div>
            <div>
              <h2 className="font-display text-4xl leading-none font-bold tracking-tight">
                {formatMonth(closing.period)}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                1 – {lastDay} {formatMonth(closing.period)} ·{" "}
                {closing.branchName ?? `Cabang #${closing.branchId}`}
              </p>
            </div>
            <Alert>
              <LockKeyhole />
              <AlertTitle>Snapshot terkunci</AlertTitle>
              <AlertDescription>
                Ringkasan pemasukan, pengeluaran, dan jumlah pekerjaan tersimpan
                saat buku ditutup.
              </AlertDescription>
            </Alert>
            {closing.detailSnapshotVersion === 0 && (
              <Alert>
                <AlertTitle>Arsip lama</AlertTitle>
                <AlertDescription>
                  Detail client, kendaraan, dan nama cabang disalin dari data
                  yang tersedia saat pembaruan sistem, karena data saat
                  penutupan tidak tersimpan.
                </AlertDescription>
              </Alert>
            )}
            <div>
              <p className="text-sm font-semibold">Kas bersih</p>
              <p className="mt-2 font-display text-[40px] leading-none font-bold tabular-nums">
                {formatRupiah(closing.netProfit)}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Pemasukan {formatRupiah(closing.totalIncome)} dikurangi
                pengeluaran {formatRupiah(closing.totalExpense)}.
              </p>
            </div>
            <ClosingSummary
              totalJobs={closing.totalJobs}
              totalIncome={closing.totalIncome}
              totalExpense={closing.totalExpense}
              netProfit={closing.netProfit}
            />
            <AllocationReport
              branchId={closing.branchId}
              period={closing.period}
            />
            {closing.paymentSummary && (
              <section className="flex flex-col gap-3">
                <h3 className="font-display text-2xl font-bold">
                  Status pembayaran saat ditutup
                </h3>
                <SurfaceCard className="divide-y divide-border px-4">
                  {(
                    [
                      ["LUNAS", "Lunas"],
                      ["HUTANG", "Hutang"],
                      ["NA", "N/A"],
                    ] as const
                  ).map(([status, label]) => {
                    const item = closing.paymentSummary?.find(
                      (entry) => entry.paymentStatus === status,
                    );
                    return (
                      <div
                        key={status}
                        className="flex justify-between gap-3 py-3 text-sm"
                      >
                        <span>
                          {label} · {item?.count ?? 0} pekerjaan
                        </span>
                        <strong>{formatRupiah(item?.total ?? 0)}</strong>
                      </div>
                    );
                  })}
                </SurfaceCard>
              </section>
            )}
            {closing.closingDebts && (
              <section className="flex flex-col gap-3">
                <h3 className="font-display text-2xl font-bold">
                  Hutang saat ditutup
                </h3>
                {closing.closingDebts.length === 0 ? (
                  <SurfaceCard className="p-4 text-sm text-muted-foreground">
                    Tidak ada hutang saat buku ditutup.
                  </SurfaceCard>
                ) : (
                  <SurfaceCard className="divide-y divide-border px-4">
                    {closing.closingDebts.map((debt) => (
                      <div
                        key={`${debt.clientId ?? "no-client"}-${debt.clientName ?? ""}-${debt.showroomName ?? ""}`}
                        className="flex justify-between gap-3 py-3"
                      >
                        <div>
                          <p className="text-sm font-bold">
                            {debt.clientName || "Tanpa client"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {debt.showroomName ? `${debt.showroomName} · ` : ""}
                            {debt.count} pekerjaan · {debt.settledCount} sudah
                            dilunasi
                          </p>
                        </div>
                        <strong className="shrink-0">
                          {formatRupiah(debt.total)}
                        </strong>
                      </div>
                    ))}
                  </SurfaceCard>
                )}
                <p className="text-xs text-muted-foreground">
                  Jumlah adalah hutang saat ditutup; pelunasan dicatat pada
                  periode pembayaran.
                </p>
              </section>
            )}
            {closing.detailSnapshotVersion === 1 && (
              <Alert>
                <AlertDescription>
                  Rincian status pembayaran dan hutang belum disimpan untuk
                  arsip ini.
                </AlertDescription>
              </Alert>
            )}
            <section className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-2xl font-bold">
                  Pengeluaran per kategori
                </h3>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {expenseCount} catatan
                </span>
              </div>
              {closing.expenseCategories.length ? (
                <SurfaceCard className="divide-y divide-border px-4">
                  {closing.expenseCategories.map((category) => (
                    <div
                      key={
                        category.category === null
                          ? "null"
                          : `category:${category.category}`
                      }
                      className="flex flex-col gap-2 py-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-sm font-semibold">
                          {category.category ?? "Tanpa kategori"}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {category.count} catatan
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-foreground"
                            style={{
                              width: `${highestCategory > 0 ? (category.total / highestCategory) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <span className="shrink-0 font-display text-base font-semibold tabular-nums">
                          {formatRupiah(category.total)}
                        </span>
                      </div>
                    </div>
                  ))}
                </SurfaceCard>
              ) : (
                <SurfaceCard className="p-4 text-sm text-muted-foreground">
                  Tidak ada pengeluaran pada periode ini.
                </SurfaceCard>
              )}
            </section>
            <ClosingTransactions closingId={closing.id} />
          </>
        )}
      </div>
    </main>
  );
}
