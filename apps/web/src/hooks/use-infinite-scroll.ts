import { useEffect, useRef } from "react";

type UseInfiniteScrollOptions = {
  hasNextPage?: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
  disabled?: boolean;
  rootMargin?: string;
};

/**
 * Observes a sentinel element and fetches the next page when it approaches the
 * scroll viewport (or the nearest BottomSheet scroll container).
 */
export function useInfiniteScroll({
  hasNextPage,
  isFetching,
  isFetchNextPageError,
  fetchNextPage,
  disabled = false,
  rootMargin = "200px",
}: UseInfiniteScrollOptions) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = sentinelRef.current;
    if (
      !target ||
      !hasNextPage ||
      isFetching ||
      isFetchNextPageError ||
      disabled ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const root = target.closest<HTMLElement>('[data-slot="bottom-sheet-body"]') ?? null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          void fetchNextPage({ cancelRefetch: false });
        }
      },
      { root, rootMargin },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, disabled, rootMargin]);

  return sentinelRef;
}
