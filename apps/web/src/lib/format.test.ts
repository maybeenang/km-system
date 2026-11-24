import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatDayLabel,
  formatLocalDateTime,
  formatPhotoTimestamp,
  formatRecordedTime,
  parseTimestamp,
} from "./format";

describe("format timestamp normalization", () => {
  it("parses Postgres +00 timestamps with or without microseconds", () => {
    const a = parseTimestamp("2026-11-24 14:30:00+00");
    const b = parseTimestamp("2026-11-24 14:30:00.482913+00");
    const c = parseTimestamp("2026-11-24T14:30:00.000Z");

    expect(a?.toISOString()).toBe("2026-11-24T14:30:00.000Z");
    expect(b?.toISOString()).toBe("2026-11-24T14:30:00.482Z");
    expect(c?.toISOString()).toBe("2026-11-24T14:30:00.000Z");
  });

  it("formats Postgres +00 timestamps without leaving +00 or Invalid Date", () => {
    const formatted = formatDateTime("2026-11-24 14:30:00+00");
    expect(formatted).not.toContain("+00");
    expect(formatted).not.toContain("Invalid Date");
    expect(formatted).toContain("24 Nov 2026");
    expect(formatted).toMatch(/21[.:]30/);

    expect(formatLocalDateTime("2026-11-24 14:30:00.482913+00")).toBe(
      formatDateTime("2026-11-24 14:30:00.482913+00"),
    );

    const recorded = formatRecordedTime("2026-11-24 14:30:00+00");
    expect(recorded).toMatch(/21[.:]30/);
    expect(formatPhotoTimestamp("2026-11-24 14:30:00+00")).toMatch(/21[.:]30/);
  });

  it("converts UTC rollover timestamps to WIB calendar date while keeping pure YYYY-MM-DD exact", () => {
    expect(formatDate("2026-11-24")).toBe("24 Nov 2026");
    expect(formatDate("2026-11-24 20:00:00+00")).toBe("25 Nov 2026");
    expect(formatDayLabel("2026-11-24")).toContain("24 Nov");
    expect(formatDayLabel("2026-11-24 20:00:00+00")).toContain("25 Nov");
  });

  it("handles legacy naive UTC timestamps consistently", () => {
    const formatted = formatDateTime("2026-11-24 14:30:00");
    expect(formatted).toContain("24 Nov 2026");
    expect(formatted).toMatch(/21[.:]30/);
  });
});
