import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Routes, useLocation, useNavigationType } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  resolveTransitionDirection,
  type TransitionDirection,
} from "@/lib/route-transition";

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
    if (location.pathname === displayLocation.pathname) {
      if (location !== displayLocation) {
        setDisplayLocation(location);
      }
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
      if (direction !== "pop") window.scrollTo(0, 0);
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
              if (direction !== "pop") window.scrollTo(0, 0);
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
    if (direction !== "pop") window.scrollTo(0, 0);
    setFallbackAnim({ key: location.key, direction });
  }, [location, displayLocation, navigationType]);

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
