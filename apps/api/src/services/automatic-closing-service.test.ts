import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestPg } from "../test-helpers/pglite";
import {
  jakartaClosingDate,
  runAutomaticClosings,
} from "./automatic-closing-service";
import { closeMonthlyPeriod, closingPreview } from "./closing-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;
const scheduled = Date.parse("2026-01-31T17:00:00Z");

beforeEach(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec(`
    UPDATE branches SET created_at = '2025-01-01T00:00:00Z' WHERE id = 1;
    INSERT INTO branches (id, name, created_at) VALUES (2, 'Cabang 2', '2025-01-01T00:00:00Z');
    SELECT setval(pg_get_serial_sequence('branches', 'id'), 2, true);
    INSERT INTO clients (id, name) VALUES (1, 'Client');
    SELECT setval(pg_get_serial_sequence('clients', 'id'), 1, true);
    INSERT INTO monthly_closings (id, branch_id, period, closed_by) VALUES (1, 1, '2025-12', 1);
    SELECT setval(pg_get_serial_sequence('monthly_closings', 'id'), 1, true);
    INSERT INTO work_orders (id, branch_id, client_id, created_by, closing_id, work_status, completed_at, created_at)
      VALUES (1, 1, 1, 1, 1, 'DONE', '2025-12-03T00:00:00Z', '2025-12-01T00:00:00Z');
    SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 1, true);
    INSERT INTO expenses (id, branch_id, created_by, closing_id, type, title, amount, transaction_date, created_at)
      VALUES (1, 1, 1, 1, 'INCOME', 'Seed', 100, '2025-12-03', '2025-12-03T00:00:00Z');
    SELECT setval(pg_get_serial_sequence('expenses', 'id'), 1, true);
    UPDATE automatic_closing_config SET start_period = '2026-01';
  `);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await pg.close();
});

describe("automatic monthly closing", () => {
  it("calculates and saves an allocation snapshot when a branch configuration exists", async () => {
    const config = JSON.stringify({
      columns: [
        {
          id: "rutin",
          name: "Rutin",
          expression: { type: "fixed", value: 150000 },
        },
      ],
      pockets: [],
    });
    await pg.pglite.query(
      "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES (1, '2026-01', $1, 1)",
      [config],
    );
    const preview = await closingPreview(pg.db, 1, "2026-01");
    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period: "2026-01",
        userId: 1,
        expected: preview!,
      }),
    ).toBeTruthy();
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM allocation_snapshots",
        )
      ).rows[0].n,
    ).toBe(1);
  });

  it("rejects a closing if income details change after they are read even when the total stays equal", async () => {
    await pg.pglite.exec(`
      INSERT INTO expenses (id, branch_id, created_by, type, title, amount, transaction_date, created_at) VALUES
        (2, 1, 1, 'INCOME', 'A', 100, '2026-01-01', '2026-01-01T00:00:00Z'),
        (3, 1, 1, 'INCOME', 'B', 200, '2026-01-02', '2026-01-02T00:00:00Z');
      SELECT setval(pg_get_serial_sequence('expenses', 'id'), 3, true);
    `);
    const preview = await closingPreview(pg.db, 1, "2026-01");
    const originalTx = pg.db.transaction.bind(pg.db);
    pg.db.transaction = (async (fn: Parameters<typeof originalTx>[0]) => {
      await pg.pglite.exec(
        "UPDATE expenses SET amount = CASE id WHEN 2 THEN 200 WHEN 3 THEN 100 END WHERE id IN (2, 3)",
      );
      return originalTx(fn);
    }) as typeof originalTx;

    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period: "2026-01",
        userId: 1,
        expected: preview!,
      }),
    ).toBeNull();
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
        )
      ).rows[0].n,
    ).toBe(0);
  });

  it("preserves existing closing references through the migration", async () => {
    expect(
      (
        await pg.pglite.query<{ closing_id: number }>(
          "SELECT closing_id FROM work_orders WHERE id = 1",
        )
      ).rows[0].closing_id,
    ).toBe(1);
    expect(
      (
        await pg.pglite.query<{ closing_id: number }>(
          "SELECT closing_id FROM expenses WHERE id = 1",
        )
      ).rows[0].closing_id,
    ).toBe(1);
  });

  it("uses Jakarta month boundaries, including the year change", () => {
    expect(jakartaClosingDate(Date.parse("2025-12-31T17:00:00Z"))).toEqual({
      day: 1,
      period: "2025-12",
    });
    expect(jakartaClosingDate(Date.parse("2026-01-31T16:59:59Z")).day).toBe(31);
  });

  it("closes every branch once, links records and audits as the system", async () => {
    await pg.pglite.exec(`
      INSERT INTO work_orders (id, branch_id, client_id, created_by, closing_id, work_status, completed_at, created_at)
        VALUES (2, 1, 1, 1, NULL, 'DONE', '2026-01-31T16:59:00Z', '2026-01-01T00:00:00Z');
      SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 2, true);
      INSERT INTO expenses (id, branch_id, created_by, closing_id, type, title, amount, transaction_date, created_at)
        VALUES (2, 1, 1, NULL, 'INCOME', 'WO 2', 200, '2026-01-15', '2026-01-15T00:00:00Z');
      SELECT setval(pg_get_serial_sequence('expenses', 'id'), 2, true);
    `);
    await runAutomaticClosings(pg.db, scheduled);
    await runAutomaticClosings(pg.db, scheduled);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM monthly_closings WHERE period = '2026-01'",
        )
      ).rows[0].n,
    ).toBe(2);
    const row = (
      await pg.pglite.query<{
        id: number;
        closed_by: number;
        total_jobs: number;
        total_income: number;
      }>(
        "SELECT id, closed_by, total_jobs, total_income FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
      )
    ).rows[0];
    expect(row).toMatchObject({
      closed_by: 2,
      total_jobs: 1,
      total_income: 200,
    });
    expect(
      (
        await pg.pglite.query<{ closing_id: number }>(
          "SELECT closing_id FROM expenses WHERE id = 2",
        )
      ).rows[0].closing_id,
    ).toBe(row.id);
    expect(
      (
        await pg.pglite.query<{ closing_id: number }>(
          "SELECT closing_id FROM work_orders WHERE id = 2",
        )
      ).rows[0].closing_id,
    ).toBe(row.id);
    expect(
      (
        await pg.pglite.query<{ user_id: number | null }>(
          "SELECT user_id FROM audit_logs WHERE action = 'CREATE' AND entity_id = $1",
          [row.id],
        )
      ).rows[0].user_id,
    ).toBeNull();
  });

  it("keeps closing details unchanged when client and payment data change later", async () => {
    await pg.pglite.exec(`
      UPDATE clients SET name = 'Nama awal', showroom_name = 'Showroom awal' WHERE id = 1;
      INSERT INTO work_orders (id, branch_id, created_by, work_status, completed_at, created_at, client_id, plate_number, vehicle_info, payment_status)
        VALUES (2, 1, 1, 'DONE', '2026-01-15T00:00:00Z', '2026-01-15T00:00:00Z', 1, 'B 1234 AA', 'Mobil awal', 'HUTANG');
      SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 2, true);
      INSERT INTO expenses (id, branch_id, created_by, type, title, amount, transaction_date, created_at, work_order_id)
        VALUES (2, 1, 1, 'INCOME', 'WO 2', 200, '2026-01-15', '2026-01-15T00:00:00Z', 2);
      SELECT setval(pg_get_serial_sequence('expenses', 'id'), 2, true);
    `);
    await runAutomaticClosings(pg.db, scheduled);
    await pg.pglite.exec(`
      UPDATE clients SET name = 'Nama baru', showroom_name = 'Showroom baru' WHERE id = 1;
      UPDATE work_orders SET payment_status = 'LUNAS', plate_number = 'B 9999 ZZ', vehicle_info = 'Mobil baru' WHERE id = 2;
      UPDATE branches SET name = 'Cabang baru' WHERE id = 1;
    `);
    expect(
      (
        await pg.pglite.query(
          "SELECT branch_name_snapshot, detail_snapshot_version FROM monthly_closings WHERE branch_id = 1 AND period = '2026-01'",
        )
      ).rows[0],
    ).toMatchObject({
      branch_name_snapshot: "Cabang Pusat",
      detail_snapshot_version: 2,
    });
    expect(
      (
        await pg.pglite.query(
          "SELECT closing_client_name, closing_showroom_name, closing_plate_number, closing_vehicle_info FROM expenses WHERE id = 2",
        )
      ).rows[0],
    ).toMatchObject({
      closing_client_name: "Nama awal",
      closing_showroom_name: "Showroom awal",
      closing_plate_number: "B 1234 AA",
      closing_vehicle_info: "Mobil awal",
    });
    expect(
      (
        await pg.pglite.query(
          "SELECT closing_payment_status FROM work_orders WHERE id = 2",
        )
      ).rows[0],
    ).toMatchObject({ closing_payment_status: "HUTANG" });
    expect(
      (
        await pg.pglite.query(
          "SELECT client_name, showroom_name, plate_number, vehicle_info, payment_status FROM closing_work_order_snapshots WHERE work_order_id = 2",
        )
      ).rows[0],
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
    await pg.pglite.exec(`
      INSERT INTO work_orders (id, branch_id, client_id, created_by, closing_id, work_status, completed_at, created_at)
        VALUES (2, 1, 1, 1, NULL, 'DONE', NULL, '2026-01-01T00:00:00Z');
      SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 2, true);
    `);
    await runAutomaticClosings(pg.db, scheduled);
    expect(
      (
        await pg.pglite.query<{ last_error: string }>(
          "SELECT last_error FROM automatic_closing_jobs WHERE branch_id = 1",
        )
      ).rows[0].last_error,
    ).toContain("tanpa tanggal");
    expect(
      (
        await pg.pglite.query<{ status: string }>(
          "SELECT status FROM automatic_closing_jobs WHERE branch_id = 2",
        )
      ).rows[0].status,
    ).toBe("DONE");
    await pg.pglite.exec(
      "UPDATE work_orders SET completed_at = '2026-01-02T00:00:00Z' WHERE id = 2",
    );
    await runAutomaticClosings(pg.db, scheduled + 86400000);
    expect(
      (
        await pg.pglite.query<{ status: string }>(
          "SELECT status FROM automatic_closing_jobs WHERE branch_id = 1",
        )
      ).rows[0].status,
    ).toBe("DONE");
  });

  it("catches up missed months since activation without closing older history", async () => {
    await runAutomaticClosings(pg.db, Date.parse("2026-03-03T17:00:00Z"));
    expect(
      (
        await pg.pglite.query(
          "SELECT period FROM monthly_closings WHERE branch_id = 2 ORDER BY period",
        )
      ).rows,
    ).toEqual([{ period: "2026-01" }, { period: "2026-02" }]);
  });

  it("does not archive partial data when totals change after the preview", async () => {
    const preview = await closingPreview(pg.db, 1, "2026-01");
    expect(preview).not.toBeNull();
    await pg.pglite.exec(`
      INSERT INTO expenses (id, branch_id, created_by, closing_id, type, title, amount, transaction_date, created_at)
        VALUES (2, 1, 1, NULL, 'INCOME', 'Inc', 300, '2026-01-15', '2026-01-15T00:00:00Z');
      SELECT setval(pg_get_serial_sequence('expenses', 'id'), 2, true);
    `);
    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period: "2026-01",
        userId: 2,
        expected: preview!,
      }),
    ).toBeNull();
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM monthly_closings WHERE period = '2026-01'",
        )
      ).rows[0].n,
    ).toBe(0);
    expect(
      (
        await pg.pglite.query<{ closing_id: number | null }>(
          "SELECT closing_id FROM expenses WHERE id = 2",
        )
      ).rows[0].closing_id,
    ).toBeNull();
  });
});
