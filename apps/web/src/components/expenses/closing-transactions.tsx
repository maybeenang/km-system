import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { ClosingTransaction } from "@bengkel/shared";
import { useClosingTransactions } from "@/hooks/use-closings";
import { formatDayLabel, formatRecordedTime, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfiniteScrollSentinel } from "@/components/ui/infinite-scroll-sentinel";
import { SurfaceCard } from "@/components/ui/surface-card";

export function ClosingTransactions({ closingId }: { closingId: number }) {
  const query = useClosingTransactions(closingId);
  const transactions = query.data?.pages.flatMap((page) => page.data) ?? [];
  const groups = new Map<string, ClosingTransaction[]>();
  for (const item of transactions) {
    const entries = groups.get(item.transactionDate) ?? [];
    entries.push(item);
    groups.set(item.transactionDate, entries);
  }
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-display text-2xl font-bold">
        Riwayat pemasukan dan pengeluaran
      </h3>
      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">Memuat transaksi...</p>
      ) : query.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat riwayat transaksi.</AlertDescription>
        </Alert>
      ) : transactions.length === 0 ? (
        <SurfaceCard className="p-4 text-sm text-muted-foreground">
          Tidak ada transaksi pada buku ini.
        </SurfaceCard>
      ) : (
        <div className="flex flex-col gap-3">
          {[...groups].map(([day, items]) => (
            <SurfaceCard key={day} className="px-4 pt-3 pb-1">
              <p className="text-xs text-muted-foreground">
                {formatDayLabel(day)}
              </p>
              <div className="divide-y divide-border/60">
                {items.map((item) => {
                  const isIncome = item.type === "INCOME";
                  const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;
                  const name = item.clientName
                    ? [item.clientName, item.showroomName]
                        .filter(Boolean)
                        .join(" — ")
                    : item.title;
                  const detail = [
                    item.plateNumber,
                    item.vehicleInfo,
                    item.category,
                    item.notes,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <div key={item.id} className="flex items-center gap-3 py-4">
                      <Icon
                        className={cn(
                          "size-5 shrink-0",
                          isIncome ? "text-success" : "text-destructive",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-foreground">
                          {name}
                        </p>
                        {detail && (
                          <p className="text-xs text-muted-foreground">
                            {detail}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {formatRecordedTime(item.createdAt) &&
                            `${formatRecordedTime(item.createdAt)} WIB`}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 font-display text-base font-semibold tabular-nums",
                          isIncome ? "text-success" : "text-destructive",
                        )}
                      >
                        {isIncome ? "+ " : "− "}
                        {formatRupiah(item.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
      <InfiniteScrollSentinel
        hasNextPage={query.hasNextPage}
        isFetching={query.isFetching}
        isFetchingNextPage={query.isFetchingNextPage}
        isFetchNextPageError={query.isFetchNextPageError}
        fetchNextPage={query.fetchNextPage}
        loadingLabel="Memuat transaksi..."
      />
    </section>
  );
}
