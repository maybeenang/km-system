export type GeolocationResult =
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: "denied" | "unavailable" };

/**
 * Triggers a browser geolocation read. Call synchronously inside a click
 * handler when checking in so PWA browsers (Android/iOS) attach the permission
 * prompt to the user gesture, then falls back once to coarse location.
 */
export function requestCurrentPosition(): Promise<GeolocationResult> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve({ ok: false, reason: "unavailable" });
  }

  const attempt = (options: PositionOptions) =>
    new Promise<GeolocationResult>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({
            ok: true,
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          }),
        (error) =>
          resolve({
            ok: false,
            reason:
              error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
          }),
        options,
      );
    });

  return attempt({
    enableHighAccuracy: true,
    maximumAge: 15_000,
    timeout: 15_000,
  }).then((first) => {
    if (first.ok || first.reason === "denied") return first;
    return attempt({
      enableHighAccuracy: false,
      maximumAge: 60_000,
      timeout: 10_000,
    });
  });
}
