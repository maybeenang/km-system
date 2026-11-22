// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bulkSettleWorkOrders, bulkUpdatePayment, settleWorkOrder, updateWorkOrder } from "./work-order-service";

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
    async raw() {
      const query = sqlite.prepare(sql);
      query.setReturnArrays(true);
      return query.all(...values);
    },
    execute() {
      return sqlite.prepare(sql).run(...values);
    },
  };
}
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE work_orders (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL, client_id INTEGER NOT NULL, created_by INTEGER NOT NULL, request_key TEXT, request_hash TEXT, assigned_to INTEGER, closing_id INTEGER, plate_number TEXT NOT NULL, vehicle_info TEXT, description TEXT, total_amount INTEGER NOT NULL, payment_status TEXT NOT NULL, closing_payment_status TEXT, work_status TEXT NOT NULL, reject_reason TEXT, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE work_order_photos (id INTEGER PRIMARY KEY, work_order_id INTEGER, type TEXT);
    CREATE TABLE expenses (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL, created_by INTEGER NOT NULL, work_order_id INTEGER, type TEXT, title TEXT, amount INTEGER, closing_id INTEGER, transaction_date TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX one_wo_income ON expenses(work_order_id) WHERE work_order_id IS NOT NULL AND type='INCOME';
    CREATE TABLE monthly_closings (id INTEGER PRIMARY KEY, branch_id INTEGER, period TEXT);
    CREATE TABLE audit_logs (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, entity TEXT, entity_id INTEGER, payload TEXT);
    INSERT INTO work_orders(id,branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,created_at,updated_at) VALUES (1,1,1,1,1,'TEST',200000,'NA','DOING',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
    INSERT INTO work_order_photos VALUES (1,1,'AFTER');`);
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
const expected = (workStatus: string) => ({
  workStatus,
  assignedTo: 1,
  createdBy: 1,
  paymentStatus: sqlite.prepare("SELECT payment_status FROM work_orders WHERE id = 1").get()?.payment_status as string,
});

describe("payment transitions", () => {
  it("bulk settlement and status changes reject mixed branches atomically", async () => {
    sqlite.exec(`UPDATE work_orders SET work_status='DONE', payment_status='HUTANG', completed_at=CURRENT_TIMESTAMP WHERE id=1;
      INSERT INTO work_orders(id,branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,completed_at,created_at,updated_at) VALUES (2,2,1,1,1,'OTHER',100000,'HUTANG','DONE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);`);
    expect(await bulkSettleWorkOrders(db, [1, 2], 1, true, [1, 2], 1)).toBe(false);
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses").get()?.n).toBe(0);
    expect(await bulkSettleWorkOrders(db, [1], 1, false, [1], 1)).toBe(true);
    expect(await bulkUpdatePayment(db, [1, 2], "LUNAS", 1, true, "[1,2]", "[1,2]", 1)).toBe(false);
    expect(sqlite.prepare("SELECT payment_status FROM work_orders WHERE id=2").get()?.payment_status).toBe("HUTANG");
  });
  it("corrects an open-period payment of a previously closed WO without changing its archived work", async () => {
    sqlite.exec("UPDATE work_orders SET work_status = 'DONE', payment_status = 'HUTANG', closing_id = 17, completed_at = '2025-01-02 03:00:00' WHERE id = 1");
    const stale = expected("DONE");
    expect(await settleWorkOrder(db, 1, 1, false, [1])).toBe(true);
    expect((await updateWorkOrder(db, 1, 1, true, { paymentStatus: "NA" }, stale)).conflict).toBe(true);
    const rejectedEdit = await updateWorkOrder(db, 1, 1, true, { totalAmount: 100000 }, expected("DONE"));
    expect(rejectedEdit.conflict).toBe(true);
    const corrected = await updateWorkOrder(db, 1, 1, true, { paymentStatus: "HUTANG" }, expected("DONE"));
    expect(corrected.data?.paymentStatus).toBe("HUTANG");
    expect(sqlite.prepare("SELECT closing_id, completed_at, total_amount FROM work_orders WHERE id=1").get()).toMatchObject({ closing_id: 17, completed_at: "2025-01-02 03:00:00", total_amount: 200000 });
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses").get()?.n).toBe(0);
    expect(await settleWorkOrder(db, 1, 1, false, [1])).toBe(true);
    sqlite.exec("UPDATE expenses SET closing_id=18");
    expect((await updateWorkOrder(db, 1, 1, true, { paymentStatus: "HUTANG" }, expected("DONE"))).conflict).toBe(true);
  });
  it("does not complete an order into an already closed current period", async () => {
    sqlite.exec(
      "INSERT INTO monthly_closings(branch_id, period) VALUES (1, strftime('%Y-%m', 'now', '+7 hours'))",
    );
    const result = await updateWorkOrder(
      db,
      1,
      1,
      true,
      { workStatus: "DONE" },
      expected("DOING"),
    );
    expect(result.conflict).toBe(true);
    expect(
      sqlite.prepare("SELECT work_status FROM work_orders WHERE id=1").get()
        ?.work_status,
    ).toBe("DOING");
  });
  it("rejects payment before DONE and atomically completes and pays when requested", async () => {
    const rejected = await updateWorkOrder(
      db,
      1,
      1,
      true,
      { paymentStatus: "LUNAS" },
      expected("DOING"),
    );
    expect(rejected.conflict).toBe(true);
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses").get()?.n).toBe(
      0,
    );
    const result = await updateWorkOrder(
      db,
      1,
      1,
      true,
      { workStatus: "DONE", paymentStatus: "LUNAS" },
      expected("DOING"),
    );
    expect(result.data?.workStatus).toBe("DONE");
    expect(result.data?.paymentStatus).toBe("LUNAS");
    expect(
      sqlite
        .prepare("SELECT amount, transaction_date AS day FROM expenses")
        .get(),
    ).toMatchObject({
      amount: 200000,
      day: sqlite.prepare("SELECT date('now','+7 hours') AS day").get()?.day,
    });
  });
  it("reverses, settles again, edits price, and prevents changes after the income is closed", async () => {
    await updateWorkOrder(
      db,
      1,
      1,
      true,
      { workStatus: "DONE", paymentStatus: "LUNAS" },
      expected("DOING"),
    );
    expect(
      (
        await updateWorkOrder(
          db,
          1,
          1,
          true,
          { paymentStatus: "HUTANG" },
          expected("DONE"),
        )
      ).data?.paymentStatus,
    ).toBe("HUTANG");
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses").get()?.n).toBe(
      0,
    );
    expect(await settleWorkOrder(db, 1, 1, false, [1])).toBe(true);
    expect(await settleWorkOrder(db, 1, 1, false, [1])).toBe(false);
    expect(
      (
        await updateWorkOrder(
          db,
          1,
          1,
          true,
          { totalAmount: 250000 },
          expected("DONE"),
        )
      ).data?.totalAmount,
    ).toBe(250000);
    expect(sqlite.prepare("SELECT amount FROM expenses").get()?.amount).toBe(
      250000,
    );
    sqlite.exec("UPDATE expenses SET closing_id = 1");
    expect(
      (
        await updateWorkOrder(
          db,
          1,
          1,
          true,
          { paymentStatus: "HUTANG" },
          expected("DONE"),
        )
      ).conflict,
    ).toBe(true);
    expect(sqlite.prepare("SELECT amount FROM expenses").get()?.amount).toBe(
      250000,
    );
  });
});
