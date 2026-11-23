import { Button } from "@/components/ui/button";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { cn } from "@/lib/utils";

type InfiniteScrollSentinelProps = {
  hasNextPage?: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
  disabled?: boolean;
  loadingLabel?: string;
  className?: string;
};

/**
 * Renders a bottom sentinel that triggers infinite pagination on scroll and
 * falls back to a manual retry button if loading the next page fails.
 */
export function InfiniteScrollSentinel({
  hasNextPage,
  isFetching,
  isFetchingNextPage,
  isFetchNextPageError,
  fetchNextPage,
  disabled = false,
  loadingLabel = "Memuat...",
  className,
}: InfiniteScrollSentinelProps) {
  const sentinelRef = useInfiniteScroll({
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    disabled,
  });

  if (!hasNextPage) return null;

  return (
    <div
      ref={sentinelRef}
      className={cn("py-2 text-center", className)}
      aria-live="polite"
    >
      {isFetchingNextPage && (
        <p className="text-sm text-muted-foreground">{loadingLabel}</p>
      )}
      {isFetchNextPageError && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => void fetchNextPage()}
        >
          Gagal memuat. Coba lagi
        </Button>
      )}
    </div>
  );
}
