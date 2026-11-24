import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestPg } from "../test-helpers/pglite";
import {
  bulkSettleWorkOrders,
  bulkUpdatePayment,
  settleWorkOrder,
  updateWorkOrder,
} from "./work-order-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;

beforeEach(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec(`
    INSERT INTO branches (id, name) VALUES (2, 'Cabang 2');
    SELECT setval(pg_get_serial_sequence('branches', 'id'), 2, true);
    INSERT INTO clients (id, name) VALUES (1, 'Client 1');
    SELECT setval(pg_get_serial_sequence('clients', 'id'), 1, true);
    INSERT INTO work_orders (id, branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status)
      VALUES (1, 1, 1, 1, 1, 'TEST', 200000, 'NA', 'DOING');
    SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 1, true);
    INSERT INTO work_order_photos (id, work_order_id, type, storage_key)
      VALUES (1, 1, 'AFTER', 'test/after.jpg');
    SELECT setval(pg_get_serial_sequence('work_order_photos', 'id'), 1, true);
    INSERT INTO monthly_closings (id, branch_id, period, closed_by) VALUES (17, 1, '2025-01', 1), (18, 1, '2025-02', 1);
    SELECT setval(pg_get_serial_sequence('monthly_closings', 'id'), 18, true);
  `);
});

afterEach(async () => {
  await pg.close();
});

async function expected(workStatus: string) {
  const res = await pg.pglite.query<{ payment_status: string }>(
    "SELECT payment_status FROM work_orders WHERE id = 1",
  );
  return {
    workStatus,
    assignedTo: 1,
    createdBy: 1,
    paymentStatus: res.rows[0].payment_status,
  };
}

describe("payment transitions", () => {
  it("bulk settlement and status changes reject mixed branches atomically", async () => {
    await pg.pglite.exec(`
      UPDATE work_orders SET work_status = 'DONE', payment_status = 'HUTANG', completed_at = now() WHERE id = 1;
      INSERT INTO work_orders (id, branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status, completed_at)
        VALUES (2, 2, 1, 1, 1, 'OTHER', 100000, 'HUTANG', 'DONE', now());
      SELECT setval(pg_get_serial_sequence('work_orders', 'id'), 2, true);
    `);
    expect(await bulkSettleWorkOrders(pg.db, [1, 2], 1, true, [1, 2], 1)).toBe(
      false,
    );
    expect(
      (await pg.pglite.query<{ n: number }>("SELECT count(*)::int AS n FROM expenses"))
        .rows[0].n,
    ).toBe(0);
    // Omitted branchId forbids branches outside user scope, but allows settling across authorized branches
    expect(await bulkSettleWorkOrders(pg.db, [1, 2], 1, false, [1])).toBe(
      false,
    );
    expect(await bulkSettleWorkOrders(pg.db, [1, 2], 1, false, [1, 2])).toBe(
      true,
    );
    expect(
      (
        await pg.pglite.query<{ payment_status: string }>(
          "SELECT payment_status FROM work_orders WHERE id = 2",
        )
      ).rows[0].payment_status,
    ).toBe("LUNAS");
    expect(
      await bulkUpdatePayment(pg.db, [1, 2], "HUTANG", 1, true, [1, 2], 1),
    ).toBe(false);
    expect(
      (
        await pg.pglite.query<{ payment_status: string }>(
          "SELECT payment_status FROM work_orders WHERE id = 2",
        )
      ).rows[0].payment_status,
    ).toBe("LUNAS");
    expect(await bulkUpdatePayment(pg.db, [1, 2], "HUTANG", 1, false, [1, 2])).toBe(
      true,
    );
    expect(
      (
        await pg.pglite.query<{ payment_status: string }>(
          "SELECT payment_status FROM work_orders WHERE id = 2",
        )
      ).rows[0].payment_status,
    ).toBe("HUTANG");

    // Allows converting closed-period N/A work orders to HUTANG in bulk without altering closing_id
    await pg.pglite.exec(
      "UPDATE work_orders SET payment_status = 'NA', closing_id = 17 WHERE id = 1",
    );
    expect(await bulkUpdatePayment(pg.db, [1], "HUTANG", 1, false, [1], 1)).toBe(
      true,
    );
    expect(
      (
        await pg.pglite.query<{ payment_status: string; closing_id: number | null }>(
          "SELECT payment_status, closing_id FROM work_orders WHERE id = 1",
        )
      ).rows[0],
    ).toEqual({ payment_status: "HUTANG", closing_id: 17 });
  });

  it("corrects an open-period payment of a previously closed WO without changing its archived work", async () => {
    await pg.pglite.exec(
      "UPDATE work_orders SET work_status = 'DONE', payment_status = 'HUTANG', closing_id = 17, completed_at = '2025-01-02T03:00:00Z' WHERE id = 1",
    );
    const stale = await expected("DONE");
    expect(await settleWorkOrder(pg.db, 1, 1, false, [1])).toBe(true);
    expect(
      (
        await updateWorkOrder(
          pg.db,
          1,
          1,
          true,
          { paymentStatus: "NA" },
          stale,
        )
      ).conflict,
    ).toBe(true);
    const rejectedEdit = await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { totalAmount: 100000 },
      await expected("DONE"),
    );
    expect(rejectedEdit.conflict).toBe(true);
    const corrected = await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { paymentStatus: "HUTANG" },
      await expected("DONE"),
    );
    expect(corrected.data?.paymentStatus).toBe("HUTANG");
    const woRow = (
      await pg.pglite.query<{
        closing_id: number;
        completed_at: string;
        total_amount: number;
      }>("SELECT closing_id, completed_at, total_amount FROM work_orders WHERE id = 1")
    ).rows[0];
    expect(woRow).toMatchObject({
      closing_id: 17,
      total_amount: 200000,
    });
    expect(new Date(woRow.completed_at).toISOString()).toBe(
      "2025-01-02T03:00:00.000Z",
    );
    expect(
      (await pg.pglite.query<{ n: number }>("SELECT count(*)::int AS n FROM expenses"))
        .rows[0].n,
    ).toBe(0);
    expect(await settleWorkOrder(pg.db, 1, 1, false, [1])).toBe(true);
    await pg.pglite.exec("UPDATE expenses SET closing_id = 18");
    expect(
      (
        await updateWorkOrder(
          pg.db,
          1,
          1,
          true,
          { paymentStatus: "HUTANG" },
          await expected("DONE"),
        )
      ).conflict,
    ).toBe(true);
  });

  it("does not complete an order into an already closed current period", async () => {
    await pg.pglite.exec(
      "INSERT INTO monthly_closings (branch_id, period, closed_by) VALUES (1, to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM'), 1)",
    );
    const result = await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { workStatus: "DONE" },
      await expected("DOING"),
    );
    expect(result.conflict).toBe(true);
    expect(
      (
        await pg.pglite.query<{ work_status: string }>(
          "SELECT work_status FROM work_orders WHERE id = 1",
        )
      ).rows[0].work_status,
    ).toBe("DOING");
  });

  it("rejects payment before DONE and atomically completes and pays when requested", async () => {
    const rejected = await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { paymentStatus: "LUNAS" },
      await expected("DOING"),
    );
    expect(rejected.conflict).toBe(true);
    expect(
      (await pg.pglite.query<{ n: number }>("SELECT count(*)::int AS n FROM expenses"))
        .rows[0].n,
    ).toBe(0);
    const result = await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { workStatus: "DONE", paymentStatus: "LUNAS" },
      await expected("DOING"),
    );
    expect(result.data?.workStatus).toBe("DONE");
    expect(result.data?.paymentStatus).toBe("LUNAS");
    const today = (
      await pg.pglite.query<{ day: string }>(
        "SELECT to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day",
      )
    ).rows[0].day;
    expect(
      (
        await pg.pglite.query<{ amount: number; day: string }>(
          "SELECT amount, transaction_date AS day FROM expenses",
        )
      ).rows[0],
    ).toMatchObject({ amount: 200000, day: today });
  });

  it("reverses, settles again, edits price, and prevents changes after the income is closed", async () => {
    await updateWorkOrder(
      pg.db,
      1,
      1,
      true,
      { workStatus: "DONE", paymentStatus: "LUNAS" },
      await expected("DOING"),
    );
    expect(
      (
        await updateWorkOrder(
          pg.db,
          1,
          1,
          true,
          { paymentStatus: "HUTANG" },
          await expected("DONE"),
        )
      ).data?.paymentStatus,
    ).toBe("HUTANG");
    expect(
      (await pg.pglite.query<{ n: number }>("SELECT count(*)::int AS n FROM expenses"))
        .rows[0].n,
    ).toBe(0);
    expect(await settleWorkOrder(pg.db, 1, 1, false, [1])).toBe(true);
    expect(await settleWorkOrder(pg.db, 1, 1, false, [1])).toBe(false);
    expect(
      (
        await updateWorkOrder(
          pg.db,
          1,
          1,
          true,
          { totalAmount: 250000 },
          await expected("DONE"),
        )
      ).data?.totalAmount,
    ).toBe(250000);
    expect(
      (await pg.pglite.query<{ amount: number }>("SELECT amount FROM expenses"))
        .rows[0].amount,
    ).toBe(250000);
    await pg.pglite.exec("UPDATE expenses SET closing_id = 17");
    expect(
      (
        await updateWorkOrder(
          pg.db,
          1,
          1,
          true,
          { paymentStatus: "HUTANG" },
          await expected("DONE"),
        )
      ).conflict,
    ).toBe(true);
    expect(
      (await pg.pglite.query<{ amount: number }>("SELECT amount FROM expenses"))
        .rows[0].amount,
    ).toBe(250000);
  });
});
