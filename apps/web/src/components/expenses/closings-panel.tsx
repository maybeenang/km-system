import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, LockKeyhole } from "lucide-react";
import type { Branch } from "@/services/branch-service";
import { useClosings, useClosingIssues } from "@/hooks/use-closings";
import { formatDateTime, formatMonth, formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SurfaceCard } from "@/components/ui/surface-card";
import { CurrentPeriodOverview } from "@/components/expenses/current-period-overview";

export function ClosingsPanel({
  branchId,
  branches,
  showAllOption = false,
  onBranchChange,
}: {
  branchId?: number;
  branches: Branch[];
  showAllOption?: boolean;
  onBranchChange: (id: number | undefined) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const closings = useClosings(branchId);
  const issues = useClosingIssues(branchId);
  const branchName = branchId
    ? (branches.find((branch) => branch.id === branchId)?.name ?? "Cabang")
    : "Semua cabang";
  return (
    <section className="flex flex-col gap-4">
      <CurrentPeriodOverview branchId={branchId} branchName={branchName} />
      {issues.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Gagal memuat status tutup buku otomatis.
          </AlertDescription>
        </Alert>
      )}
      {issues.data?.pages
        .flatMap((page) => page.data)
        .map((issue) => (
          <Alert key={issue.id} variant="destructive">
            <AlertDescription>
              {formatMonth(issue.period)} ·{" "}
              {branches.find((branch) => branch.id === issue.branchId)?.name ??
                `Cabang #${issue.branchId}`}
              : {issue.lastError ?? "Menunggu proses tutup buku."}
            </AlertDescription>
          </Alert>
        ))}
      {issues.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          disabled={issues.isFetchingNextPage}
          onClick={() => issues.fetchNextPage()}
        >
          Muat status lainnya
        </Button>
      )}
      <div className="mt-2">
        <h3 className="font-display text-2xl font-bold">Riwayat tutup buku</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Ringkasan periode yang sudah ditutup.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="closing-branch" className="text-sm font-semibold">
          Cabang
        </label>
        <NativeSelect
          id="closing-branch"
          value={branchId ?? ""}
          onChange={(event) =>
            onBranchChange(
              event.target.value ? Number(event.target.value) : undefined,
            )
          }
        >
          {showAllOption && (
            <NativeSelectOption value="">Semua cabang</NativeSelectOption>
          )}
          {branches.map((branch) => (
            <NativeSelectOption key={branch.id} value={branch.id}>
              {branch.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {closings.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat riwayat tutup buku.</AlertDescription>
        </Alert>
      ) : closings.isLoading ? (
        <p className="text-sm text-muted-foreground">Memuat riwayat...</p>
      ) : (closings.data?.pages.flatMap((page) => page.data).length ?? 0) ===
        0 ? (
        <SurfaceCard className="p-4 text-sm text-muted-foreground">
          Belum ada periode yang ditutup.
        </SurfaceCard>
      ) : (
        <SurfaceCard className="divide-y divide-border">
          {(closings.data?.pages.flatMap((page) => page.data) ?? []).map(
            (item) => (
              <button
                type="button"
                key={item.id}
                onClick={() =>
                  navigate(`/closings/${item.id}`, {
                    state: { from: location.pathname + location.search },
                  })
                }
                className="flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LockKeyhole className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {formatMonth(item.period)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {branches.find((branch) => branch.id === item.branchId)
                      ?.name ?? `Cabang #${item.branchId}`}{" "}
                    · {item.totalJobs} pekerjaan
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Ditutup {formatDateTime(item.closedAt)} WIB
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-lg font-semibold tabular-nums">
                    {formatRupiah(item.netProfit)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    kas bersih
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ),
          )}
        </SurfaceCard>
      )}
      <InfiniteScrollSentinel
        hasNextPage={closings.hasNextPage}
        isFetching={closings.isFetching}
        isFetchingNextPage={closings.isFetchingNextPage}
        isFetchNextPageError={closings.isFetchNextPageError}
        fetchNextPage={closings.fetchNextPage}
        loadingLabel="Memuat riwayat..."
      />
    </section>
  );
}
