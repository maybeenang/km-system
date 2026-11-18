import { useEffect } from "react";
import { useAttendanceMeQuery } from "@/hooks/use-home";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { locationService } from "@/services/location-service";
import { useAuthStore } from "@/stores/auth-store";
import { useLocationTrackingStore } from "@/stores/location-tracking-store";

export function LocationTracker() {
  const user = useAuthStore((s) => s.user);
  const { data: attendance } = useAttendanceMeQuery();
  const active = Boolean(user && attendance?.status === "CHECKED_IN");
  const { data: setting } = useSettingByKeyQuery(
    "tracking_interval_minutes",
    attendance?.branchId,
    active,
  );
  const setState = useLocationTrackingStore((s) => s.setState);
  const minutes = Number(setting?.value);
  const interval =
    Number.isFinite(minutes) && minutes > 0
      ? Math.max(minutes * 60_000, 30_000)
      : 300_000;

  useEffect(() => {
    if (!active) {
      setState("inactive");
      return;
    }
    if (!navigator.geolocation) {
      setState("unavailable");
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const schedule = () => {
      if (!stopped) timer = setTimeout(sendLocation, interval);
    };
    const sendLocation = () => {
      if (stopped || inFlight) return;
      if (document.visibilityState !== "visible") {
        setState("hidden");
        return;
      }
      if (!navigator.onLine) {
        setState("error");
        schedule();
        return;
      }
      inFlight = true;
      setState("requesting");
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (stopped) return;
          if (document.visibilityState !== "visible") {
            inFlight = false;
            setState("hidden");
            return;
          }
          void locationService
            .record(position.coords.latitude, position.coords.longitude)
            .then(() => {
              if (!stopped)
                setState(
                  document.visibilityState === "visible" ? "active" : "hidden",
                );
            })
            .catch(() => {
              if (!stopped)
                setState(
                  document.visibilityState === "visible" ? "error" : "hidden",
                );
            })
            .finally(() => {
              inFlight = false;
              schedule();
            });
        },
        (error) => {
          if (stopped) return;
          inFlight = false;
          setState(
            error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
          );
          schedule();
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
      );
    };
    const onVisibility = () => {
      if (timer) clearTimeout(timer);
      if (document.visibilityState === "visible") sendLocation();
      else setState("hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);
    sendLocation();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onVisibility);
      setState("inactive");
    };
  }, [active, interval, setState, user?.id]);
  return null;
}
