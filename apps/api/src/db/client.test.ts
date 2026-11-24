import { describe, expect, it } from "vitest";
import { normalizePgTimestamp } from "./client";

describe("normalizePgTimestamp", () => {
  it("normalizes Postgres +00 and microsecond timestamps to UTC ISO strings", () => {
    expect(normalizePgTimestamp("2026-11-24 14:30:00+00")).toBe(
      "2026-11-24T14:30:00.000Z",
    );
    expect(normalizePgTimestamp("2026-11-24 14:30:00.482913+00")).toBe(
      "2026-11-24T14:30:00.482Z",
    );
  });

  it("normalizes explicit short timezone offsets and naive UTC timestamps", () => {
    expect(normalizePgTimestamp("2026-11-24 21:30:00+07")).toBe(
      "2026-11-24T14:30:00.000Z",
    );
    expect(normalizePgTimestamp("2026-11-24 14:30:00")).toBe(
      "2026-11-24T14:30:00.000Z",
    );
    expect(normalizePgTimestamp("2026-11-24T14:30:00.000Z")).toBe(
      "2026-11-24T14:30:00.000Z",
    );
  });

  it("returns invalid strings unchanged", () => {
    expect(normalizePgTimestamp("not-a-timestamp")).toBe("not-a-timestamp");
  });
});
