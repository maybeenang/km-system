function formatUtcDateTime(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

/** Converts a Jakarta calendar date (YYYY-MM-DD) start (00:00:00 WIB) to a UTC SQLite datetime string. */
export function wibDateStartUtc(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return formatUtcDateTime(
    Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 3_600_000,
  );
}

/** Converts a Jakarta calendar date (YYYY-MM-DD) end (next day 00:00:00 WIB) to an exclusive UTC SQLite datetime bound. */
export function wibDateEndExclusiveUtc(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return formatUtcDateTime(Date.UTC(year, month - 1, day, 17, 0, 0));
}

/** Returns today's calendar date (YYYY-MM-DD) in Asia/Jakarta. */
export function jakartaTodayDate(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}
