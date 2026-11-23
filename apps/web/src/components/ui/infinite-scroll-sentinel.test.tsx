import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InfiniteScrollSentinel } from "./infinite-scroll-sentinel";

type ObserverRecord = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
};

function mockIntersectionObserver() {
  const records: ObserverRecord[] = [];
  class MockObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
    takeRecords = vi.fn(() => []);
    root = null;
    rootMargin = "";
    thresholds = [];
    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      records.push({
        callback,
        options,
        observe: this.observe,
        disconnect: this.disconnect,
      });
    }
  }
  vi.stubGlobal("IntersectionObserver", MockObserver);
  return records;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InfiniteScrollSentinel", () => {
  it("triggers fetchNextPage automatically when intersecting", () => {
    const records = mockIntersectionObserver();
    const fetchNextPage = vi.fn().mockResolvedValue(undefined);

    render(
      <InfiniteScrollSentinel
        hasNextPage={true}
        isFetching={false}
        isFetchingNextPage={false}
        isFetchNextPageError={false}
        fetchNextPage={fetchNextPage}
      />,
    );

    expect(records).toHaveLength(1);
    expect(records[0].options?.root).toBeNull();
    records[0].callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false });
  });

  it("uses the nearest BottomSheet body as observer root", () => {
    const records = mockIntersectionObserver();
    const fetchNextPage = vi.fn().mockResolvedValue(undefined);

    render(
      <div data-slot="bottom-sheet-body" data-testid="sheet-body">
        <InfiniteScrollSentinel
          hasNextPage={true}
          isFetching={false}
          isFetchingNextPage={false}
          isFetchNextPageError={false}
          fetchNextPage={fetchNextPage}
        />
      </div>,
    );

    expect(records).toHaveLength(1);
    expect(records[0].options?.root).toBe(screen.getByTestId("sheet-body"));
  });

  it("does not auto-fetch on error and lets user retry manually", () => {
    const records = mockIntersectionObserver();
    const fetchNextPage = vi.fn().mockResolvedValue(undefined);

    render(
      <InfiniteScrollSentinel
        hasNextPage={true}
        isFetching={false}
        isFetchingNextPage={false}
        isFetchNextPageError={true}
        fetchNextPage={fetchNextPage}
      />,
    );

    expect(records).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Gagal memuat. Coba lagi" }));
    expect(fetchNextPage).toHaveBeenCalledWith();
  });

  it("renders nothing when hasNextPage is false", () => {
    const records = mockIntersectionObserver();
    const fetchNextPage = vi.fn().mockResolvedValue(undefined);

    const { container } = render(
      <InfiniteScrollSentinel
        hasNextPage={false}
        isFetching={false}
        isFetchingNextPage={false}
        isFetchNextPageError={false}
        fetchNextPage={fetchNextPage}
      />,
    );

    expect(records).toHaveLength(0);
    expect(container.firstChild).toBeNull();
  });
});
