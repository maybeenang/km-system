import { ChevronRight, LockKeyhole } from "lucide-react";
import type { Branch } from "@/services/branch-service";
import { useClosings } from "@/hooks/use-closings";
import { formatMonth } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";
import { SurfaceCard } from "@/components/ui/surface-card";

export function ClosedPeriodSheet({
  open,
  onOpenChange,
  branchId,
  branches,
  canView,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: number;
  branches: Branch[];
  canView: boolean;
  onSelect: (id: number) => void;
}) {
  const closings = useClosings(branchId, open && canView);
  const periods = closings.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Periode yang sudah ditutup"
      description="Pilih periode untuk melihat ringkasan yang tersimpan."
    >
      {!canView ? (
        <Alert>
          <AlertDescription>
            Anda tidak memiliki akses ke riwayat tutup buku.
          </AlertDescription>
        </Alert>
      ) : closings.isLoading ? (
        <p className="text-sm text-muted-foreground">Memuat riwayat...</p>
      ) : closings.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat riwayat tutup buku.</AlertDescription>
        </Alert>
      ) : periods.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada periode yang ditutup untuk cabang ini.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <SurfaceCard className="divide-y divide-border">
            {periods.map((period) => (
              <button
                key={period.id}
                type="button"
                onClick={() => onSelect(period.id)}
                className="flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LockKeyhole className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {formatMonth(period.period)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {branches.find((branch) => branch.id === period.branchId)
                      ?.name ?? `Cabang #${period.branchId}`}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </SurfaceCard>
          <InfiniteScrollSentinel
            hasNextPage={closings.hasNextPage}
            isFetching={closings.isFetching}
            isFetchingNextPage={closings.isFetchingNextPage}
            isFetchNextPageError={closings.isFetchNextPageError}
            fetchNextPage={closings.fetchNextPage}
            loadingLabel="Memuat riwayat..."
          />
        </div>
      )}
    </BottomSheet>
  );
}
