// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getAllocationEditor,
  getAllocationReport,
  jakartaToday,
  saveAllocationConfiguration,
} from "./allocation-service";
import type { AllocationConfiguration } from "@bengkel/shared";

let sqlite: InstanceType<typeof DatabaseSync>;
let db: D1Database;
function statement(sql: string, values: unknown[] = []) {
  return {
    bind(...args: unknown[]) {
      return statement(sql, args);
    },
    async first() {
      return sqlite.prepare(sql).get(...values) ?? null;
    },
    execute() {
      return sqlite.prepare(sql).run(...values);
    },
  };
}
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
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE branches(id INTEGER PRIMARY KEY); INSERT INTO branches VALUES (1), (2);
    CREATE TABLE audit_logs(id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, entity TEXT, payload TEXT);
    CREATE TABLE allocation_configs(id INTEGER PRIMARY KEY, branch_id INTEGER, period TEXT, definition TEXT, revision INTEGER DEFAULT 1, updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(branch_id,period));
    CREATE TABLE allocation_snapshots(closing_id INTEGER PRIMARY KEY, definition TEXT, result TEXT);
    CREATE TABLE monthly_closings(id INTEGER PRIMARY KEY, branch_id INTEGER, period TEXT);
    CREATE TABLE expenses(id INTEGER PRIMARY KEY, branch_id INTEGER, type TEXT, amount INTEGER, transaction_date TEXT, created_at TEXT);
    CREATE TABLE work_orders(id INTEGER PRIMARY KEY, branch_id INTEGER, work_status TEXT, completed_at TEXT);`);
  db = {
    prepare: (sql: string) => statement(sql),
    batch: async (items: Array<{ execute(): unknown }>) => {
      sqlite.exec("BEGIN");
      try {
        const result = items.map((item) => item.execute());
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
});
afterEach(() => sqlite.close());

describe("allocation configuration and period reporting", () => {
  it("uses Jakarta boundaries, explicit income dates, and every leap-year day", async () => {
    sqlite.prepare("INSERT INTO allocation_configs(branch_id,period,definition,updated_by) VALUES(1,'2024-02',?,1)").run(JSON.stringify(config(100)));
    sqlite.exec(`INSERT INTO work_orders VALUES (1,1,'DONE','2024-02-28 16:59:59'), (2,1,'DONE','2024-02-28 17:00:00'), (3,1,'DONE','2024-02-29 17:00:00');
      INSERT INTO expenses VALUES (1,1,'INCOME',200,'2024-02-28','2024-02-29 17:00:00'), (2,1,'INCOME',300,NULL,'2024-02-28 17:00:00');`);
    const report = await getAllocationReport(db, 1, "2024-02", "2024-03-01");
    expect(report.result?.days).toHaveLength(29);
    expect(report.result?.days[27]).toMatchObject({ date: "2024-02-28", jobs: 1, income: 200 });
    expect(report.result?.days[28]).toMatchObject({ date: "2024-02-29", jobs: 1, income: 300 });
    expect(report.result?.totals).toMatchObject({ income: 500, jobs: 2, columns: { fixed: 2900 } });
  });
  it("recalculates the current month and rejects stale edits", async () => {
    const today = jakartaToday();
    const period = today.slice(0, 7);
    expect(await saveAllocationConfiguration(db, 1, 1, config(150), null)).toBe(
      true,
    );
    expect((await getAllocationEditor(db, 1)).revision).toBe(1);
    expect(await saveAllocationConfiguration(db, 1, 1, config(175), null)).toBe(
      false,
    );
    expect(await saveAllocationConfiguration(db, 1, 1, config(175), 1)).toBe(
      true,
    );
    const report = await getAllocationReport(db, 1, period, today);
    expect(report.status).toBe("open");
    expect(report.result?.days[0].columns.fixed).toBe(175);
    expect(report.result?.days).toHaveLength(Number(today.slice(-2)));
    expect(report.result?.totals.columns.fixed).toBe(
      Number(today.slice(-2)) * 175,
    );
    expect(
      sqlite.prepare("SELECT count(*) AS n FROM audit_logs").get()?.n,
    ).toBe(2);
  });
  it("uses prior configuration for a pending month and separates branch and source dates", async () => {
    const insert = sqlite.prepare(
      "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES (?, ?, ?, 1)",
    );
    insert.run(1, "2026-01", JSON.stringify(config(150)));
    insert.run(1, "2026-02", JSON.stringify(config(200)));
    insert.run(2, "2026-01", JSON.stringify(config(999)));
    sqlite.exec(`INSERT INTO work_orders VALUES (1,1,'DONE','2026-01-02 03:00:00'), (2,2,'DONE','2026-01-02 03:00:00');
      INSERT INTO expenses VALUES (1,1,'INCOME',600,'2026-01-10','2026-01-10'), (2,2,'INCOME',999,'2026-01-10','2026-01-10');`);
    const report = await getAllocationReport(db, 1, "2026-01", "2026-02-05");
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
      (await getAllocationReport(db, 1, "2026-02", "2026-02-05")).result
        ?.days[0].columns.fixed,
    ).toBe(200);
  });
});
