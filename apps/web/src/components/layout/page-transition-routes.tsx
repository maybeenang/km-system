import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Routes, useLocation, useNavigationType } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  resolveTransitionDirection,
  type TransitionDirection,
} from "@/lib/route-transition";
import {
  buildScrollKey,
  getSavedScrollPosition,
  saveScrollPosition,
} from "@/lib/scroll-restoration";

type ViewTransitionLike = {
  ready?: Promise<void>;
  finished?: Promise<void>;
  skipTransition?: () => void;
};

type DocumentWithTransition = Document & {
  startViewTransition?: (
    callback: () => void | Promise<void>,
  ) => ViewTransitionLike;
};

const FALLBACK_CLASSES: Record<TransitionDirection, string> = {
  push: "page-enter-push",
  pop: "page-enter-pop",
  tab: "page-enter-tab",
  fade: "page-enter-fade",
};

const EDGE_SWIPE_THRESHOLD_PX = 30;
const EDGE_SWIPE_WINDOW_MS = 800;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

/**
 * Wraps React Router `<Routes>` with native-feeling View Transitions API
 * animations (`push`, `pop`, `tab`, `fade`) and a lightweight CSS fallback.
 */
export function PageTransitionRoutes({
  children,
}: {
  children: React.ReactNode;
}) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [displayLocation, setDisplayLocation] = useState(location);
  const [fallbackAnim, setFallbackAnim] = useState<{
    key: string;
    direction: TransitionDirection;
  } | null>(null);
  const lastEdgeSwipeAtRef = useRef(0);
  const activeTransitionRef = useRef<ViewTransitionLike | null>(null);
  const transitionIdRef = useRef(0);
  const restoringRef = useRef(false);
  const stopRestoreRef = useRef<(() => void) | null>(null);
  const currentKey = buildScrollKey(
    displayLocation.pathname,
    displayLocation.search,
  );
  const currentKeyRef = useRef(currentKey);
  currentKeyRef.current = currentKey;

  const restoreScrollForKey = useCallback((key: string) => {
    stopRestoreRef.current?.();
    const targetY = getSavedScrollPosition(key);
    if (targetY === undefined || targetY <= 0) {
      restoringRef.current = false;
      window.scrollTo(0, 0);
      return;
    }

    restoringRef.current = true;
    let cancelled = false;
    let rafId: number | null = null;
    let observer: ResizeObserver | null = null;
    const deadline = performance.now() + 800;

    const cleanup = () => {
      if (cancelled) return;
      cancelled = true;
      restoringRef.current = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("wheel", cleanup);
      window.removeEventListener("touchstart", cleanup);
      window.removeEventListener("pointerdown", cleanup);
      window.removeEventListener("keydown", cleanup);
      if (stopRestoreRef.current === cleanup) {
        stopRestoreRef.current = null;
      }
    };

    const applyScroll = () => {
      if (cancelled) return;
      window.scrollTo(0, targetY);
      const reached = Math.abs(window.scrollY - targetY) <= 2;
      if (reached || performance.now() >= deadline) {
        cleanup();
        return;
      }
      rafId = requestAnimationFrame(applyScroll);
    };

    stopRestoreRef.current = cleanup;
    window.addEventListener("wheel", cleanup, { passive: true, once: true });
    window.addEventListener("touchstart", cleanup, { passive: true, once: true });
    window.addEventListener("pointerdown", cleanup, { passive: true, once: true });
    window.addEventListener("keydown", cleanup, { once: true });

    if (typeof ResizeObserver !== "undefined" && document.body) {
      observer = new ResizeObserver(() => {
        if (!cancelled) window.scrollTo(0, targetY);
      });
      observer.observe(document.body);
    }

    applyScroll();
  }, []);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    let rafPending = false;
    const onScroll = () => {
      if (restoringRef.current || rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (!restoringRef.current) {
          saveScrollPosition(currentKeyRef.current, window.scrollY);
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener("scroll", onScroll);
      stopRestoreRef.current?.();
    };
  }, []);

  useEffect(() => {
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      if (
        touch.clientX <= EDGE_SWIPE_THRESHOLD_PX ||
        touch.clientX >= window.innerWidth - EDGE_SWIPE_THRESHOLD_PX
      ) {
        lastEdgeSwipeAtRef.current = Date.now();
      }
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    return () => window.removeEventListener("touchstart", onTouchStart);
  }, []);

  useLayoutEffect(() => {
    const prevKey = buildScrollKey(
      displayLocation.pathname,
      displayLocation.search,
    );
    const nextKey = buildScrollKey(location.pathname, location.search);

    if (prevKey === nextKey) {
      if (location !== displayLocation) {
        setDisplayLocation(location);
      }
      return;
    }

    if (!restoringRef.current) {
      saveScrollPosition(prevKey, window.scrollY);
    }

    if (location.pathname === displayLocation.pathname) {
      setDisplayLocation(location);
      restoreScrollForKey(nextKey);
      return;
    }

    const direction = resolveTransitionDirection(
      displayLocation.pathname,
      location.pathname,
      navigationType,
    );
    const isRecentEdgeSwipe =
      navigationType === "POP" &&
      Date.now() - lastEdgeSwipeAtRef.current <= EDGE_SWIPE_WINDOW_MS;

    if (prefersReducedMotion() || isRecentEdgeSwipe) {
      setFallbackAnim(null);
      setDisplayLocation(location);
      restoreScrollForKey(nextKey);
      return;
    }

    const doc = document as DocumentWithTransition;
    if (typeof doc.startViewTransition === "function") {
      try {
        activeTransitionRef.current?.skipTransition?.();
      } catch {
        // Ignore already-finished transition errors.
      }
      const id = ++transitionIdRef.current;
      document.documentElement.dataset.navTransition = direction;

      const transition = doc.startViewTransition(
        () =>
          new Promise<void>((resolve) => {
            queueMicrotask(() => {
              flushSync(() => {
                setDisplayLocation(location);
              });
              restoreScrollForKey(nextKey);
              resolve();
            });
          }),
      );
      activeTransitionRef.current = transition;
      void transition.ready?.catch(() => {});
      void transition.finished
        ?.catch(() => {})
        .finally(() => {
          if (transitionIdRef.current === id) {
            delete document.documentElement.dataset.navTransition;
            activeTransitionRef.current = null;
          }
        });
      return;
    }

    setDisplayLocation(location);
    restoreScrollForKey(nextKey);
    setFallbackAnim({ key: location.key, direction });
  }, [location, displayLocation, navigationType, restoreScrollForKey]);

  const routeLocation =
    location.pathname === displayLocation.pathname ? location : displayLocation;

  return (
    <div
      className={cn(
        "min-h-screen",
        fallbackAnim && FALLBACK_CLASSES[fallbackAnim.direction],
      )}
      onAnimationEnd={() => setFallbackAnim(null)}
    >
      <Routes location={routeLocation}>{children}</Routes>
    </div>
  );
}
