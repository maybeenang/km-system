const HAPTIC_PATTERNS: Record<"light" | "medium" | "success", number | number[]> = {
  light: 10,
  medium: 20,
  success: [15, 40, 15],
};

/**
 * Triggers subtle tactile vibration on supported Android devices while
 * safely ignoring unsupported browsers (such as iOS Safari) and reduced motion.
 */
export function triggerHaptic(style: "light" | "medium" | "success" = "light") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  try {
    navigator.vibrate(HAPTIC_PATTERNS[style]);
  } catch {
    // Ignore vibration errors when blocked by browser autoplay/gesture policies.
  }
}
