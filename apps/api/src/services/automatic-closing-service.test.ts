// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
// @ts-expect-error Workers typecheck does not include Node's built-in filesystem types.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  jakartaClosingDate,
  runAutomaticClosings,
} from "./automatic-closing-service";
import { closeMonthlyPeriod, closingPreview } from "./closing-service";
import { getAllocationReport } from "./allocation-service";

let sqlite: InstanceType<typeof DatabaseSync>;
let db: D1Database;
function statement(query: string, values: unknown[] = []) {
  return {
    bind(...next: unknown[]) {
      return statement(query, next);
    },
    async first() {
      return sqlite.prepare(query).get(...values) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(query).all(...values) };
    },
    async run() {
      const result = sqlite.prepare(query).run(...values);
      return { meta: { changes: Number(result.changes) } };
    },
    execute() {
      const result = sqlite.prepare(query).run(...values);
      return { meta: { changes: Number(result.changes) } };
    },
  };
}
const scheduled = Date.parse("2026-01-31T17:00:00Z");

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE branches (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL);
    CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT);
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role_id INTEGER NOT NULL REFERENCES roles(id), is_active INTEGER NOT NULL);
    CREATE TABLE monthly_closings (id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), period TEXT NOT NULL, total_jobs INTEGER NOT NULL DEFAULT 0, total_income INTEGER NOT NULL DEFAULT 0, total_expense INTEGER NOT NULL DEFAULT 0, net_profit INTEGER NOT NULL DEFAULT 0, closed_by INTEGER NOT NULL REFERENCES users(id), closed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE work_orders (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL REFERENCES branches(id), closing_id INTEGER REFERENCES monthly_closings(id) ON DELETE SET NULL, work_status TEXT NOT NULL, completed_at TEXT, created_at TEXT NOT NULL);
    CREATE TABLE expenses (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL REFERENCES branches(id), closing_id INTEGER REFERENCES monthly_closings(id) ON DELETE SET NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, transaction_date TEXT, created_at TEXT NOT NULL);
    CREATE TABLE audit_logs (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, payload TEXT);
    INSERT INTO branches VALUES (1, '2025-01-01'), (2, '2025-01-01');
    INSERT INTO roles VALUES (1, 'owner', NULL);
    INSERT INTO users VALUES (1, 'Owner', 'owner', 'hash', 1, 1);
    INSERT INTO monthly_closings (id, branch_id, period, closed_by) VALUES (1, 1, '2025-12', 1);
    INSERT INTO work_orders VALUES (1, 1, 1, 'DONE', '2025-12-03', '2025-12-01');
    INSERT INTO expenses VALUES (1, 1, 1, 'INCOME', 100, '2025-12-03', '2025-12-03');`);
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0014_cuddly_the_enforcers.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(`ALTER TABLE branches ADD COLUMN name TEXT;
    UPDATE branches SET name = 'Cabang ' || id;
    CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT NOT NULL, showroom_name TEXT);
    INSERT INTO clients VALUES (1, 'Client', NULL);
    ALTER TABLE work_orders ADD COLUMN client_id INTEGER DEFAULT 1;
    ALTER TABLE work_orders ADD COLUMN plate_number TEXT DEFAULT '';
    ALTER TABLE work_orders ADD COLUMN vehicle_info TEXT;
    ALTER TABLE work_orders ADD COLUMN description TEXT;
    ALTER TABLE work_orders ADD COLUMN total_amount INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE work_orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'NA';
    ALTER TABLE expenses ADD COLUMN work_order_id INTEGER;
    ALTER TABLE expenses ADD COLUMN created_by INTEGER;`);
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0017_silky_vision.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0018_yellow_spectrum.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0019_tense_marvel_apes.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0020_tricky_avengers.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(readFileSync(new URL("../../drizzle/0022_tiresome_vulcan.sql", import.meta.url), "utf8"));
  sqlite.exec("UPDATE automatic_closing_config SET start_period = '2026-01'");
  db = {
    prepare: (query: string) => statement(query),
    batch: async (items: Array<{ execute(): unknown }>) => {
      sqlite.exec("BEGIN");
      try {
        const results = items.map((item) => item.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
});
afterEach(() => {
  vi.restoreAllMocks();
  sqlite.close();
});

describe("automatic monthly closing", () => {
  it("snapshots daily allocations from separate payment and completion dates", async () => {
    const definition = JSON.stringify({
      columns: [
        {
          id: "rutin",
          name: "Rutin",
          expression: { type: "fixed", value: 150 },
        },
        {
          id: "makan",
          name: "Makan",
          expression: {
            type: "multiply",
            expression: { type: "jobs" },
            numerator: 10,
            denominator: 1,
          },
        },
        {
          id: "sisa",
          name: "Sisa",
          expression: {
            type: "subtract",
            left: { type: "income" },
            right: { type: "column", id: "rutin" },
          },
        },
      ],
      pockets: [],
    });
    sqlite
      .prepare(
        "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES (1, '2026-01', ?, 1)",
      )
      .run(definition);
    sqlite.exec(`INSERT INTO work_orders (id, branch_id, work_status, completed_at, created_at) VALUES (2, 1, 'DONE', '2026-01-02 03:00:00', '2026-01-02');
      INSERT INTO expenses (id, branch_id, type, amount, transaction_date, created_at) VALUES (2, 1, 'INCOME', 600, '2026-01-10', '2026-01-10');`);
    const preview = await closingPreview(db, 1, "2026-01");
    expect(
      await closeMonthlyPeriod(db, {
        branchId: 1,
        period: "2026-01",
        userId: 1,
        expected: preview!,
      }),
    ).toBeTruthy();
    const before = await getAllocationReport(db, 1, "2026-01", "2026-02-01");
    expect(before.status).toBe("closed");
    const result = before.result as {
      days: {
        date: string;
        income: number;
        jobs: number;
        columns: Record<string, number>;
      }[];
      totals: { columns: Record<string, number> };
    };
    expect(result.days).toHaveLength(31);
    expect(result.days[1]).toMatchObject({
      date: "2026-01-02",
      income: 0,
      jobs: 1,
      columns: { rutin: 150, makan: 10, sisa: -150 },
    });
    expect(result.days[9]).toMatchObject({
      date: "2026-01-10",
      income: 600,
      jobs: 0,
      columns: { rutin: 150, sisa: 450 },
    });
    expect(result.totals.columns.rutin).toBe(4650);
    expect(sqlite.prepare("SELECT config_period, config_revision FROM allocation_snapshots").get()).toMatchObject({ config_period: "2026-01", config_revision: 1 });
    sqlite.exec(
      "UPDATE allocation_configs SET definition = '{\"columns\":[],\"pockets\":[]}' WHERE branch_id = 1; UPDATE expenses SET amount = 999 WHERE id = 2; UPDATE work_orders SET completed_at = '2026-01-03' WHERE id = 2;",
    );
    expect(await getAllocationReport(db, 1, "2026-01", "2026-02-01")).toEqual(
      before,
    );
  });

  it("rejects a closing if allocation inputs change after they are read even when the total stays equal", async () => {
    sqlite.exec(`INSERT INTO expenses (id, branch_id, type, amount, transaction_date, created_at) VALUES
      (2, 1, 'INCOME', 100, '2026-01-01', '2026-01-01'), (3, 1, 'INCOME', 200, '2026-01-02', '2026-01-02');`);
    const preview = await closingPreview(db, 1, "2026-01");
    const originalBatch = db.batch.bind(db);
    db.batch = async (statements) => {
      sqlite.exec(
        "UPDATE expenses SET amount = CASE id WHEN 2 THEN 200 WHEN 3 THEN 100 END WHERE id IN (2, 3)",
      );
      return originalBatch(statements);
    };
    expect(
      await closeMonthlyPeriod(db, {
        branchId: 1,
        period: "2026-01",
        userId: 1,
        expected: preview!,
      }),
    ).toBeNull();
    expect(
      sqlite
        .prepare(
          "SELECT count(*) AS n FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
        )
        .get()?.n,
    ).toBe(0);
  });
  it("rejects a closing when configuration revision changes even if its definition is identical", async () => {
    sqlite.exec(`INSERT INTO allocation_configs (branch_id,period,definition,updated_by) VALUES (1,'2026-01','{"columns":[],"pockets":[]}',1)`);
    const preview = await closingPreview(db, 1, "2026-01");
    const originalBatch = db.batch.bind(db);
    db.batch = async (statements) => { sqlite.exec("UPDATE allocation_configs SET revision=revision+1 WHERE branch_id=1 AND period='2026-01'"); return originalBatch(statements); };
    expect(await closeMonthlyPeriod(db, { branchId: 1, period: "2026-01", userId: 1, expected: preview! })).toBeNull();
    expect(sqlite.prepare("SELECT count(*) AS n FROM monthly_closings WHERE branch_id=1 AND period='2026-01'").get()?.n).toBe(0);
  });
  it("preserves existing closing references through the migration", () => {
    expect(
      sqlite.prepare("SELECT closing_id FROM work_orders WHERE id = 1").get()
        ?.closing_id,
    ).toBe(1);
    expect(
      sqlite.prepare("SELECT closing_id FROM expenses WHERE id = 1").get()
        ?.closing_id,
    ).toBe(1);
    expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toHaveLength(0);
  });
  it("uses Jakarta month boundaries, including the year change", () => {
    expect(jakartaClosingDate(Date.parse("2025-12-31T17:00:00Z"))).toEqual({
      day: 1,
      period: "2025-12",
    });
    expect(jakartaClosingDate(Date.parse("2026-01-31T16:59:59Z")).day).toBe(31);
  });
  it("closes every branch once, links records and audits as the system", async () => {
    sqlite.exec(
      "INSERT INTO work_orders (id, branch_id, closing_id, work_status, completed_at, created_at) VALUES (2, 1, NULL, 'DONE', '2026-01-31 16:59:00', '2026-01-01'); INSERT INTO expenses (id, branch_id, closing_id, type, amount, transaction_date, created_at) VALUES (2, 1, NULL, 'INCOME', 200, '2026-01-15', '2026-01-15');",
    );
    await runAutomaticClosings(db, scheduled);
    await runAutomaticClosings(db, scheduled);
    expect(
      sqlite
        .prepare(
          "SELECT count(*) AS n FROM monthly_closings WHERE period = '2026-01'",
        )
        .get()?.n,
    ).toBe(2);
    const row = sqlite
      .prepare(
        "SELECT id, closed_by, total_jobs, total_income FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
      )
      .get();
    expect(row).toMatchObject({
      closed_by: 2,
      total_jobs: 1,
      total_income: 200,
    });
    expect(
      sqlite.prepare("SELECT closing_id FROM expenses WHERE id = 2").get()
        ?.closing_id,
    ).toBe(row?.id);
    expect(
      sqlite.prepare("SELECT closing_id FROM work_orders WHERE id = 2").get()
        ?.closing_id,
    ).toBe(row?.id);
    expect(
      sqlite
        .prepare(
          "SELECT user_id FROM audit_logs WHERE action = 'CREATE' AND entity_id = ?",
        )
        .get(row?.id)?.user_id,
    ).toBeNull();
  });
  it("keeps closing details unchanged when client and payment data change later", async () => {
    sqlite.exec(`UPDATE clients SET name = 'Nama awal', showroom_name = 'Showroom awal' WHERE id = 1;
      INSERT INTO work_orders (id, branch_id, work_status, completed_at, created_at, client_id, plate_number, vehicle_info, payment_status)
      VALUES (2, 1, 'DONE', '2026-01-15', '2026-01-15', 1, 'B 1234 AA', 'Mobil awal', 'HUTANG');
      INSERT INTO expenses (id, branch_id, type, amount, transaction_date, created_at, work_order_id)
      VALUES (2, 1, 'INCOME', 200, '2026-01-15', '2026-01-15', 2);`);
    await runAutomaticClosings(db, scheduled);
    sqlite.exec(
      "UPDATE clients SET name = 'Nama baru', showroom_name = 'Showroom baru' WHERE id = 1; UPDATE work_orders SET payment_status = 'LUNAS', plate_number = 'B 9999 ZZ', vehicle_info = 'Mobil baru' WHERE id = 2; UPDATE branches SET name = 'Cabang baru' WHERE id = 1;",
    );
    expect(
      sqlite
        .prepare(
          "SELECT branch_name_snapshot, detail_snapshot_version FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
        )
        .get(),
    ).toMatchObject({
      branch_name_snapshot: "Cabang 1",
      detail_snapshot_version: 2,
    });
    expect(
      sqlite
        .prepare(
          "SELECT closing_client_name, closing_showroom_name, closing_plate_number, closing_vehicle_info FROM expenses WHERE id = 2",
        )
        .get(),
    ).toMatchObject({
      closing_client_name: "Nama awal",
      closing_showroom_name: "Showroom awal",
      closing_plate_number: "B 1234 AA",
      closing_vehicle_info: "Mobil awal",
    });
    expect(
      sqlite
        .prepare("SELECT closing_payment_status FROM work_orders WHERE id = 2")
        .get(),
    ).toMatchObject({ closing_payment_status: "HUTANG" });
    expect(
      sqlite
        .prepare(
          "SELECT client_name, showroom_name, plate_number, vehicle_info, payment_status FROM closing_work_order_snapshots WHERE work_order_id = 2",
        )
        .get(),
    ).toMatchObject({
      client_name: "Nama awal",
      showroom_name: "Showroom awal",
      plate_number: "B 1234 AA",
      vehicle_info: "Mobil awal",
      payment_status: "HUTANG",
    });
  });
  it("retries a blocked branch while allowing another branch to close", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sqlite.exec(
      "INSERT INTO work_orders (id, branch_id, closing_id, work_status, completed_at, created_at) VALUES (2, 1, NULL, 'DONE', NULL, '2026-01-01')",
    );
    await runAutomaticClosings(db, scheduled);
    expect(
      sqlite
        .prepare(
          "SELECT last_error FROM automatic_closing_jobs WHERE branch_id = 1",
        )
        .get()?.last_error,
    ).toContain("tanpa tanggal");
    expect(
      sqlite
        .prepare(
          "SELECT status FROM automatic_closing_jobs WHERE branch_id = 2",
        )
        .get()?.status,
    ).toBe("DONE");
    sqlite.exec(
      "UPDATE work_orders SET completed_at = '2026-01-02' WHERE id = 2",
    );
    await runAutomaticClosings(db, scheduled + 86400000);
    expect(
      sqlite
        .prepare(
          "SELECT status FROM automatic_closing_jobs WHERE branch_id = 1",
        )
        .get()?.status,
    ).toBe("DONE");
  });
  it("catches up missed months since activation without closing older history", async () => {
    await runAutomaticClosings(db, Date.parse("2026-03-03T17:00:00Z"));
    expect(
      sqlite
        .prepare(
          "SELECT period FROM monthly_closings WHERE branch_id = 2 ORDER BY period",
        )
        .all(),
    ).toEqual([{ period: "2026-01" }, { period: "2026-02" }]);
  });
  it("does not archive partial data when totals change after the preview", async () => {
    const preview = await closingPreview(db, 1, "2026-01");
    expect(preview).not.toBeNull();
    sqlite.exec(
      "INSERT INTO expenses (id, branch_id, closing_id, type, amount, transaction_date, created_at) VALUES (2, 1, NULL, 'INCOME', 300, '2026-01-15', '2026-01-15')",
    );
    expect(
      await closeMonthlyPeriod(db, {
        branchId: 1,
        period: "2026-01",
        userId: 2,
        expected: preview!,
      }),
    ).toBeNull();
    expect(
      sqlite
        .prepare(
          "SELECT count(*) AS n FROM monthly_closings WHERE period = '2026-01'",
        )
        .get()?.n,
    ).toBe(0);
    expect(
      sqlite.prepare("SELECT closing_id FROM expenses WHERE id = 2").get()
        ?.closing_id,
    ).toBeNull();
  });
});
