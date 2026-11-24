import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AllocationConfiguration } from "@bengkel/shared";
import { createTestPg } from "../test-helpers/pglite";
import {
  getAllocationEditor,
  getAllocationReport,
  jakartaToday,
  saveAllocationConfiguration,
} from "./allocation-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;

const config = (amount: number): AllocationConfiguration => ({
  columns: [
    {
      id: "fixed",
      name: "Rutin",
      expression: { type: "fixed", value: amount },
    },
  ],
  pockets: [],
});

beforeEach(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec("INSERT INTO branches (id, name) VALUES (2, 'Cabang 2')");
});

afterEach(async () => {
  await pg.close();
});

describe("allocation configuration and period reporting", () => {
  it("uses Jakarta boundaries, explicit income dates, and every leap-year day", async () => {
    await pg.pglite.query(
      "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES (1, '2024-02', $1, 1)",
      [JSON.stringify(config(100))],
    );
    await pg.pglite.exec(`
      INSERT INTO work_orders (id, branch_id, created_by, work_status, completed_at) VALUES
        (1, 1, 1, 'DONE', '2024-02-28T16:59:59Z'),
        (2, 1, 1, 'DONE', '2024-02-28T17:00:00Z'),
        (3, 1, 1, 'DONE', '2024-02-29T17:00:00Z');
      INSERT INTO expenses (id, branch_id, created_by, type, title, amount, transaction_date, created_at) VALUES
        (1, 1, 1, 'INCOME', 'A', 200, '2024-02-28', '2024-02-29T17:00:00Z'),
        (2, 1, 1, 'INCOME', 'B', 300, NULL, '2024-02-28T17:00:00Z');
    `);
    const report = await getAllocationReport(pg.db, 1, "2024-02", "2024-03-01");
    expect(report.result?.days).toHaveLength(29);
    expect(report.result?.days[27]).toMatchObject({
      date: "2024-02-28",
      jobs: 1,
      income: 200,
    });
    expect(report.result?.days[28]).toMatchObject({
      date: "2024-02-29",
      jobs: 1,
      income: 300,
    });
    expect(report.result?.totals).toMatchObject({
      income: 500,
      jobs: 2,
      columns: { fixed: 2900 },
    });
  });

  it("recalculates the current month and rejects stale edits", async () => {
    const today = jakartaToday();
    const period = today.slice(0, 7);
    expect(
      await saveAllocationConfiguration(pg.db, 1, 1, config(150), null),
    ).toBe(true);
    expect((await getAllocationEditor(pg.db, 1)).revision).toBe(1);
    expect(
      await saveAllocationConfiguration(pg.db, 1, 1, config(175), null),
    ).toBe(false);
    expect(
      await saveAllocationConfiguration(pg.db, 1, 1, config(175), 1),
    ).toBe(true);
    const report = await getAllocationReport(pg.db, 1, period, today);
    expect(report.status).toBe("open");
    expect(report.result?.days[0].columns.fixed).toBe(175);
    expect(report.result?.days).toHaveLength(Number(today.slice(-2)));
    expect(report.result?.totals.columns.fixed).toBe(
      Number(today.slice(-2)) * 175,
    );
    const audit = await pg.pglite.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_logs",
    );
    expect(audit.rows[0].n).toBe(2);
  });

  it("uses prior configuration for a pending month and separates branch and source dates", async () => {
    const insert =
      "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES ($1, $2, $3, 1)";
    await pg.pglite.query(insert, [1, "2026-01", JSON.stringify(config(150))]);
    await pg.pglite.query(insert, [1, "2026-02", JSON.stringify(config(200))]);
    await pg.pglite.query(insert, [2, "2026-01", JSON.stringify(config(999))]);
    await pg.pglite.exec(`
      INSERT INTO work_orders (id, branch_id, created_by, work_status, completed_at) VALUES
        (1, 1, 1, 'DONE', '2026-01-02T03:00:00Z'),
        (2, 2, 1, 'DONE', '2026-01-02T03:00:00Z');
      INSERT INTO expenses (id, branch_id, created_by, type, title, amount, transaction_date, created_at) VALUES
        (1, 1, 1, 'INCOME', 'A', 600, '2026-01-10', '2026-01-10T00:00:00Z'),
        (2, 2, 1, 'INCOME', 'B', 999, '2026-01-10', '2026-01-10T00:00:00Z');
    `);
    const report = await getAllocationReport(pg.db, 1, "2026-01", "2026-02-05");
    expect(report.result?.days[1]).toMatchObject({
      jobs: 1,
      income: 0,
      columns: { fixed: 150 },
    });
    expect(report.result?.days[9]).toMatchObject({
      jobs: 0,
      income: 600,
      columns: { fixed: 150 },
    });
    expect(
      (await getAllocationReport(pg.db, 1, "2026-02", "2026-02-05")).result
        ?.days[0].columns.fixed,
    ).toBe(200);
  });
});
