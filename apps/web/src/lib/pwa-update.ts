import { registerSW } from "virtual:pwa-register";

const UPDATE_INTERVAL_MS = 15 * 60 * 1000;
const MIN_CHECK_INTERVAL_MS = 60 * 1000;

/** Install new application versions and check again while the PWA stays open. */
export function registerPwaUpdates() {
  if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;

  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      let lastCheck = 0;
      const checkForUpdate = () => {
        if (
          !navigator.onLine ||
          document.visibilityState !== "visible" ||
          registration.installing ||
          Date.now() - lastCheck < MIN_CHECK_INTERVAL_MS
        )
          return;
        lastCheck = Date.now();
        void registration.update().catch(() => {
          // A later visibility change or interval will retry transient failures.
        });
      };
      document.addEventListener("visibilitychange", checkForUpdate);
      window.addEventListener("online", checkForUpdate);
      window.setInterval(checkForUpdate, UPDATE_INTERVAL_MS);
      checkForUpdate();
    },
  });
}
