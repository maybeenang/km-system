const MAX_SCROLL_ENTRIES = 200;
const scrollPositions = new Map<string, number>();

export function buildScrollKey(pathname: string, search: string): string {
  return `${pathname}${search}`;
}

export function saveScrollPosition(key: string, y: number): void {
  if (!Number.isFinite(y) || y < 0) return;
  if (scrollPositions.has(key)) scrollPositions.delete(key);
  scrollPositions.set(key, Math.round(y));
  if (scrollPositions.size > MAX_SCROLL_ENTRIES) {
    const oldest = scrollPositions.keys().next().value;
    if (oldest !== undefined) scrollPositions.delete(oldest);
  }
}

export function getSavedScrollPosition(key: string): number | undefined {
  return scrollPositions.get(key);
}

export function clearScrollPositions(): void {
  scrollPositions.clear();
}
