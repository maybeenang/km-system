export type TransitionDirection = "tab" | "push" | "pop" | "fade";

export const MAIN_TAB_PATHS = new Set([
  "/",
  "/work-orders",
  "/expenses",
  "/locations",
  "/profile",
]);

const EXACT_DEPTHS: Record<string, number> = {
  "/": 0,
  "/login": 0,
  "/work-orders": 0,
  "/expenses": 0,
  "/locations": 0,
  "/profile": 0,
  "/forgot-password": 1,
  "/clients": 1,
  "/closings": 1,
  "/change-password": 1,
  "/settings": 1,
  "/settings/cms": 2,
  "/settings/branches": 2,
  "/settings/users": 2,
  "/settings/roles": 2,
  "/settings/permissions": 2,
  "/settings/audit-logs": 2,
};

/** Maps a route pathname to its hierarchical navigation depth. */
export function getRouteDepth(pathname: string): number {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  if (normalized in EXACT_DEPTHS) return EXACT_DEPTHS[normalized];
  if (/^\/work-orders\/[^/]+$/.test(normalized)) return 1;
  if (/^\/(clients|closings)\/[^/]+$/.test(normalized)) return 2;
  if (/^\/settings\/branches\/[^/]+$/.test(normalized)) return 3;
  return normalized.split("/").filter(Boolean).length;
}

/** Determines the native mobile transition style between two route paths. */
export function resolveTransitionDirection(
  fromPath: string,
  toPath: string,
  navigationType: "POP" | "PUSH" | "REPLACE",
): TransitionDirection {
  if (MAIN_TAB_PATHS.has(fromPath) && MAIN_TAB_PATHS.has(toPath)) {
    return "tab";
  }
  if (fromPath === "/login" || toPath === "/login") {
    return "fade";
  }
  const fromDepth = getRouteDepth(fromPath);
  const toDepth = getRouteDepth(toPath);
  if (navigationType === "POP") {
    return toDepth > fromDepth ? "push" : "pop";
  }
  if (toDepth < fromDepth) {
    return "pop";
  }
  return "push";
}
