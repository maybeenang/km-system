import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { app } from "../index";
import { createTestPg } from "../test-helpers/pglite";
import { closeMonthlyPeriod, closingPreview } from "../services/closing-service";
import { jakartaToday } from "../services/allocation-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;
let userId: number;
const secret = "full-finance-flow-secret";
const objects = new Map<string, ArrayBuffer>();
const bucket = {
  async put(key: string, data: ArrayBuffer) {
    objects.set(key, data);
  },
  async delete(key: string) {
    objects.delete(key);
  },
};

beforeEach(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec(
    "INSERT INTO clients (id, name) VALUES (1, 'Client test'); SELECT setval(pg_get_serial_sequence('clients', 'id'), 1, true);",
  );
  userId = (
    await pg.pglite.query<{ id: number }>(
      "SELECT id FROM users WHERE username = 'superadmin'",
    )
  ).rows[0].id;
  await pg.pglite.query(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('session', $1, 9999999999)",
    [userId],
  );
  objects.clear();
});

afterEach(async () => {
  await pg.close();
});

async function token() {
  return new SignJWT({
    sub: String(userId),
    sid: "session",
    type: "access",
    tokenVersion: 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

async function request(path: string, access: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${access}`);
  return app.request(
    path,
    { ...init, headers },
    {
      __TEST_DB: pg.db,
      JWT_SECRET: secret,
      PHOTOS_BUCKET: bucket as unknown as R2Bucket,
    },
  );
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

describe("finance flow on migrated database", () => {
  it("preserves a closed month while a later payment is reversed and settled again", async () => {
    const access = await token();
    const today = jakartaToday();
    const period = today.slice(0, 7);
    const [year, month] = period.split("-").map(Number);
    const previous = new Date(Date.UTC(year, month - 2, 1))
      .toISOString()
      .slice(0, 7);
    const configuration = {
      columns: [
        { id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } },
      ],
      pockets: [],
    };
    await pg.pglite.query(
      "INSERT INTO allocation_configs (branch_id, period, definition, updated_by) VALUES (1, $1, $2, $3)",
      [previous, JSON.stringify(configuration), userId],
    );
    const id = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO work_orders (branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status, completed_at) VALUES (1, 1, $1, $1, 'B OLD', 200000, 'HUTANG', 'DONE', $2) RETURNING id",
        [userId, `${previous}-02T05:00:00Z`],
      )
    ).rows[0].id;
    const previousPreview = await closingPreview(pg.db, 1, previous);
    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period: previous,
        userId,
        expected: previousPreview!,
      }),
    ).toBeTruthy();
    const before = (
      await pg.pglite.query(
        "SELECT total_jobs, total_income, total_expense FROM monthly_closings WHERE branch_id = 1 AND period = $1",
        [previous],
      )
    ).rows[0];
    expect(
      (
        await request(`/api/work-orders/${id}/settle`, access, {
          method: "POST",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/work-orders/${id}`,
          access,
          json("PATCH", { paymentStatus: "HUTANG" }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM expenses WHERE work_order_id = $1",
          [id],
        )
      ).rows[0].n,
    ).toBe(0);
    expect(
      (
        await request(`/api/work-orders/${id}/settle`, access, {
          method: "POST",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ transaction_date: string }>(
          "SELECT transaction_date FROM expenses WHERE work_order_id = $1",
          [id],
        )
      ).rows[0].transaction_date,
    ).toBe(today);
    expect(
      (
        await pg.pglite.query(
          "SELECT total_jobs, total_income, total_expense FROM monthly_closings WHERE branch_id = 1 AND period = $1",
          [previous],
        )
      ).rows[0],
    ).toEqual(before);
    const currentPreview = await closingPreview(pg.db, 1, period);
    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period,
        userId,
        expected: currentPreview!,
      }),
    ).toBeTruthy();
    expect(
      (
        await request(
          `/api/work-orders/${id}`,
          access,
          json("PATCH", { paymentStatus: "HUTANG" }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await pg.pglite.query(
          "SELECT total_jobs, total_income, total_expense FROM monthly_closings WHERE branch_id = 1 AND period = $1",
          [previous],
        )
      ).rows[0],
    ).toEqual(before);
  });

  it("creates direct paid work once and attributes income to the completion day", async () => {
    const access = await token();
    const form = new FormData();
    for (const [key, value] of Object.entries({
      branchId: "1",
      clientId: "1",
      plateNumber: "B PAID",
      totalAmount: "200000",
      paymentStatus: "LUNAS",
    }))
      form.append(key, value);
    form.append("after", new File(["after"], "after.jpg", { type: "image/jpeg" }));
    const key = crypto.randomUUID();
    const create = () =>
      request("/api/work-orders", access, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: form,
      });
    expect((await create()).status).toBe(201);
    expect((await create()).status).toBe(200);
    expect(
      (
        await pg.pglite.query(
          "SELECT count(*)::int AS n, sum(amount)::bigint AS total, max(transaction_date) AS day FROM expenses WHERE type = 'INCOME' AND work_order_id IS NOT NULL",
        )
      ).rows[0],
    ).toMatchObject({ n: 1, total: 200000, day: jakartaToday() });
  });

  it("keeps one check-in across every assigned branch without a branch selector", async () => {
    await pg.pglite.exec("INSERT INTO branches (id, name) VALUES (2, 'Cabang dua')");
    await pg.pglite.query(
      "INSERT INTO user_branches (user_id, branch_id) VALUES ($1, 2)",
      [userId],
    );
    const access = await token();
    expect(
      (await request("/api/attendances/check-in", access, { method: "POST" }))
        .status,
    ).toBe(201);
    expect(
      (
        await pg.pglite.query(
          "SELECT branch_id, status FROM attendances WHERE user_id = $1 ORDER BY branch_id",
          [userId],
        )
      ).rows,
    ).toEqual([
      { branch_id: 1, status: "CHECKED_IN" },
      { branch_id: 2, status: "CHECKED_IN" },
    ]);
    expect(
      (
        await request(
          "/api/locations",
          access,
          json("POST", { lat: -6.2, lng: 106.8 }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM location_logs WHERE user_id = $1",
          [userId],
        )
      ).rows[0].n,
    ).toBe(2);
    expect(
      (await request("/api/attendances/pause", access, { method: "POST" }))
        .status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM attendances WHERE user_id = $1 AND status = 'PAUSED'",
          [userId],
        )
      ).rows[0].n,
    ).toBe(2);
    expect(
      (await request("/api/attendances/pause", access, { method: "POST" }))
        .status,
    ).toBe(200);
    expect(
      (await request("/api/attendances/check-out", access, { method: "POST" }))
        .status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM attendances WHERE user_id = $1 AND status = 'CHECKED_OUT'",
          [userId],
        )
      ).rows[0].n,
    ).toBe(2);
  });

  it("creates a debt, records manual income and settlement, then closes without allocation", async () => {
    const access = await token();
    const today = jakartaToday();
    const period = today.slice(0, 7);
    const form = new FormData();
    for (const [key, value] of Object.entries({
      branchId: "1",
      clientId: "1",
      plateNumber: "B TEST",
      totalAmount: "200000",
      paymentStatus: "HUTANG",
    }))
      form.append(key, value);
    form.append("before", new File(["before"], "before.jpg", { type: "image/jpeg" }));
    form.append(
      "after",
      new File(["fake-image"], "after.jpg", { type: "image/jpeg" }),
    );
    const key = crypto.randomUUID();
    const create = await request("/api/work-orders", access, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: form,
    });
    expect(create.status).toBe(201);
    const work = (
      (await create.json()) as {
        data: { id: number; workStatus: string; paymentStatus: string };
      }
    ).data;
    expect(work).toMatchObject({ workStatus: "DONE", paymentStatus: "HUTANG" });
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM work_order_photos WHERE work_order_id = $1",
          [work.id],
        )
      ).rows[0].n,
    ).toBe(2);
    const replay = await request("/api/work-orders", access, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: form,
    });
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as { data: { id: number } }).data.id).toBe(
      work.id,
    );
    const incomeBody = {
      branchId: 1,
      type: "INCOME",
      title: "Pemasukan manual",
      amount: 100000,
      transactionDate: today,
    };
    const incomeKey = crypto.randomUUID();
    const incomeRequest = (body: unknown) =>
      request("/api/expenses", access, {
        ...json("POST", body),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": incomeKey,
        },
      });
    expect((await incomeRequest(incomeBody)).status).toBe(201);
    expect((await incomeRequest(incomeBody)).status).toBe(200);
    expect(
      (await incomeRequest({ ...incomeBody, amount: 100001 })).status,
    ).toBe(409);
    expect(
      (
        await request(`/api/work-orders/${work.id}/settle`, access, {
          method: "POST",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/api/work-orders/${work.id}/settle`, access, {
          method: "POST",
        })
      ).status,
    ).toBe(409);
    const preview = await closingPreview(pg.db, 1, period);
    expect(
      await closeMonthlyPeriod(pg.db, {
        branchId: 1,
        period,
        userId,
        expected: preview!,
      }),
    ).toBeTruthy();
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM allocation_snapshots",
        )
      ).rows[0].n,
    ).toBe(0);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM expenses WHERE work_order_id = $1 AND type = 'INCOME'",
          [work.id],
        )
      ).rows[0].n,
    ).toBe(1);
  });

  it("supports receivables filters, search, and finance feed category/search across branches", async () => {
    const access = await token();
    const today = jakartaToday();
    const otherClientId = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO clients (name, showroom_name) VALUES ('Siti', 'Showroom Jaya') RETURNING id",
      )
    ).rows[0].id;
    await pg.pglite.query(
      `INSERT INTO work_orders (branch_id, client_id, created_by, assigned_to, plate_number, vehicle_info, total_amount, payment_status, work_status, completed_at)
       VALUES (1, 1, $1, $1, 'B 111 AA', 'Beat', 150000, 'HUTANG', 'DONE', $2),
              (1, $3, $1, $1, 'B 222 BB', 'Vario', 200000, 'NA', 'DONE', $2)`,
      [userId, `${today}T05:00:00Z`, otherClientId],
    );
    await pg.pglite.query(
      `INSERT INTO expenses (branch_id, created_by, type, title, category, amount, transaction_date)
       VALUES (1, $1, 'EXPENSE', 'Beli Oli', 'Sparepart', 50000, $2),
              (1, $1, 'INCOME', 'Tambal Ban', NULL, 25000, $2)`,
      [userId, today],
    );

    const byStatusRes = await request(
      "/api/work-orders/receivables?paymentStatus=NA",
      access,
    );
    expect(byStatusRes.status).toBe(200);
    const byStatus = (await byStatusRes.json()) as {
      data: { clientId: number | null; workOrders: { plateNumber: string | null }[] }[];
    };
    expect(byStatus.data).toHaveLength(1);
    expect(byStatus.data[0].clientId).toBe(otherClientId);

    const byClientRes = await request(
      `/api/work-orders/receivables?clientId=1&q=${encodeURIComponent("B 111")}`,
      access,
    );
    expect(byClientRes.status).toBe(200);
    const byClient = (await byClientRes.json()) as {
      data: { workOrders: { plateNumber: string | null }[] }[];
    };
    expect(byClient.data).toHaveLength(1);
    expect(byClient.data[0].workOrders[0].plateNumber).toBe("B 111 AA");

    const feedByCategory = await request(
      "/api/expenses/feed?type=EXPENSE&category=Sparepart&q=Oli",
      access,
    );
    expect(feedByCategory.status).toBe(200);
    const feedJson = (await feedByCategory.json()) as {
      data: { title: string; category: string | null }[];
    };
    expect(feedJson.data).toHaveLength(1);
    expect(feedJson.data[0]).toMatchObject({
      title: "Beli Oli",
      category: "Sparepart",
    });
  });

  it("keeps clientId and plateNumber required via API while supporting null DB rows in list, receivables, settle, and closings", async () => {
    const access = await token();
    expect(
      (
        await request(
          "/api/work-orders",
          access,
          json("POST", { branchId: 1, plateNumber: "B 1234 XX" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          "/api/work-orders",
          access,
          json("POST", { branchId: 1, clientId: 1, plateNumber: "   " }),
        )
      ).status,
    ).toBe(400);

    const period = jakartaToday().slice(0, 7);
    const completedAt = `${period}-05T05:00:00Z`;
    const debtOne = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO work_orders (branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status, completed_at) VALUES (1, NULL, $1, NULL, NULL, 200000, 'HUTANG', 'DONE', $2) RETURNING id",
        [userId, completedAt],
      )
    ).rows[0].id;
    const debtTwo = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO work_orders (branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status, completed_at) VALUES (1, NULL, $1, NULL, NULL, 200000, 'HUTANG', 'DONE', $2) RETURNING id",
        [userId, completedAt],
      )
    ).rows[0].id;
    const paidNull = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO work_orders (branch_id, client_id, created_by, assigned_to, plate_number, total_amount, payment_status, work_status, completed_at) VALUES (1, NULL, $1, NULL, NULL, 200000, 'LUNAS', 'DONE', $2) RETURNING id",
        [userId, completedAt],
      )
    ).rows[0].id;
    await pg.pglite.query(
      "INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date) VALUES (1, $1, $2, 'INCOME', $3, 200000, $4)",
      [userId, paidNull, `Pembayaran WO #${paidNull}`, `${period}-05`],
    );

    const listRes = await request("/api/work-orders?branchId=1", access);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      data: {
        id: number;
        clientId: number | null;
        clientName: string | null;
        plateNumber: string | null;
      }[];
    };
    expect(listJson.data.find((item) => item.id === debtOne)).toMatchObject({
      clientId: null,
      clientName: null,
      plateNumber: null,
    });

    const detailRes = await request(`/api/work-orders/${debtOne}`, access);
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()) as { data: unknown }).toMatchObject({
      data: { id: debtOne, clientId: null, clientName: null, plateNumber: null },
    });

    const page1Res = await request(
      "/api/work-orders/receivables?branchId=1&limit=1",
      access,
    );
    expect(page1Res.status).toBe(200);
    const page1 = (await page1Res.json()) as {
      data: {
        clientId: number | null;
        clientName: string | null;
        count: number;
        total: number;
        workOrders: { id: number; plateNumber: string | null }[];
      }[];
      nextCursor: string | null;
      hasMore: boolean;
    };
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe(`0:${debtTwo}`);
    expect(page1.data[0]).toMatchObject({
      clientId: null,
      clientName: null,
      count: 2,
      total: 400000,
    });
    expect(page1.data[0].workOrders[0]).toMatchObject({
      id: debtTwo,
      plateNumber: null,
    });

    const page2Res = await request(
      `/api/work-orders/receivables?branchId=1&limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      access,
    );
    expect(page2Res.status).toBe(200);
    const page2 = (await page2Res.json()) as typeof page1;
    expect(page2.hasMore).toBe(false);
    expect(page2.data[0].workOrders[0].id).toBe(debtOne);

    const settleRes = await request(
      `/api/work-orders/${debtOne}/settle`,
      access,
      { method: "POST" },
    );
    expect(settleRes.status).toBe(200);
    expect(
      (
        await pg.pglite.query<{ title: string }>(
          "SELECT title FROM expenses WHERE work_order_id = $1 AND type = 'INCOME'",
          [debtOne],
        )
      ).rows[0],
    ).toEqual({ title: `Pelunasan WO #${debtOne}` });

    const preview = await closingPreview(pg.db, 1, period);
    const closed = (await closeMonthlyPeriod(pg.db, {
      branchId: 1,
      period,
      userId,
      expected: preview!,
    })) as { id: number } | null;
    expect(closed).toBeTruthy();

    const closingRes = await request(`/api/closings/${closed!.id}`, access);
    expect(closingRes.status).toBe(200);
    const closingJson = (await closingRes.json()) as {
      data: {
        totalJobs: number;
        paymentSummary: {
          paymentStatus: string;
          count: number;
          total: number;
        }[];
        closingDebts: {
          clientId: number | null;
          clientName: string | null;
          count: number;
          total: number;
        }[];
      };
    };
    expect(closingJson.data.totalJobs).toBe(3);
    expect(closingJson.data.paymentSummary).toEqual(
      expect.arrayContaining([
        { paymentStatus: "LUNAS", count: 2, total: 400000 },
        { paymentStatus: "HUTANG", count: 1, total: 200000 },
      ]),
    );
    expect(closingJson.data.closingDebts).toEqual([
      expect.objectContaining({
        clientId: null,
        clientName: null,
        count: 1,
        total: 200000,
      }),
    ]);
  });

  it("allows optional plateNumber when assigning a work order and requires it on DONE", async () => {
    const access = await token();
    const techId = (
      await pg.pglite.query<{ id: number }>(
        "INSERT INTO users (name, username, password_hash, role_id, is_active) VALUES ('Teknisi', 'teknisi', 'hash', 1, true) RETURNING id",
      )
    ).rows[0].id;
    await pg.pglite.query(
      "INSERT INTO user_branches (user_id, branch_id) VALUES ($1, 1)",
      [techId],
    );
    await pg.pglite.query(
      "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('tech-session', $1, 9999999999)",
      [techId],
    );
    const techAccess = await new SignJWT({
      sub: String(techId),
      sid: "tech-session",
      type: "access",
      tokenVersion: 0,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));

    const assignRes = await request(
      "/api/work-orders",
      access,
      json("POST", { branchId: 1, clientId: 1, assignedTo: techId }),
    );
    expect(assignRes.status).toBe(201);
    const assigned = (
      (await assignRes.json()) as {
        data: { id: number; plateNumber: string | null; workStatus: string };
      }
    ).data;
    expect(assigned).toMatchObject({
      plateNumber: null,
      workStatus: "PENDING",
    });

    const editPendingRes = await request(
      `/api/work-orders/${assigned.id}`,
      access,
      json("PATCH", { plateNumber: null, description: "Tanpa plat dulu" }),
    );
    expect(editPendingRes.status).toBe(200);

    expect(
      (
        await request(`/api/work-orders/${assigned.id}/accept`, techAccess, {
          method: "POST",
        })
      ).status,
    ).toBe(200);

    const form = new FormData();
    form.append("type", "AFTER");
    form.append(
      "photo",
      new File([new Uint8Array([1, 2, 3])], "after.jpg", { type: "image/jpeg" }),
    );
    expect(
      (
        await request(`/api/work-orders/${assigned.id}/photos`, techAccess, {
          method: "POST",
          body: form,
        })
      ).status,
    ).toBe(201);

    const missingPlateDone = await request(
      `/api/work-orders/${assigned.id}`,
      techAccess,
      json("PATCH", { workStatus: "DONE" }),
    );
    expect(missingPlateDone.status).toBe(400);

    const doneWithPlate = await request(
      `/api/work-orders/${assigned.id}`,
      techAccess,
      json("PATCH", { workStatus: "DONE", plateNumber: "B 9999 XY" }),
    );
    expect(doneWithPlate.status).toBe(200);
    expect(
      (
        (await doneWithPlate.json()) as {
          data: { plateNumber: string; workStatus: string };
        }
      ).data,
    ).toMatchObject({ plateNumber: "B 9999 XY", workStatus: "DONE" });
  });

  it("supports detail, update, and delete for manual expenses including receipt blob cleanup", async () => {
    const access = await token();
    const today = jakartaToday();

    const createRes = await request(
      "/api/expenses",
      access,
      json("POST", {
        branchId: 1,
        type: "EXPENSE",
        title: "Beli Kabel",
        amount: 45000,
        category: "Sparepart",
        notes: "Kabel body",
        transactionDate: today,
      }),
    );
    expect(createRes.status).toBe(201);
    const expId = ((await createRes.json()) as { data: { id: number } }).data.id;

    const form = new FormData();
    form.append(
      "photo",
      new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
        type: "image/jpeg",
      }),
    );
    const receiptRes = await request(`/api/expenses/${expId}/receipt`, access, {
      method: "POST",
      body: form,
    });
    expect(receiptRes.status).toBe(201);
    const receiptKey = (
      (await receiptRes.json()) as { data: { receiptKey: string } }
    ).data.receiptKey;
    expect(objects.has(receiptKey)).toBe(true);

    const detailRes = await request(`/api/expenses/${expId}`, access);
    expect(detailRes.status).toBe(200);
    expect(await detailRes.json()).toMatchObject({
      data: {
        id: expId,
        title: "Beli Kabel",
        amount: 45000,
        receiptKey,
      },
    });

    const patchRes = await request(
      `/api/expenses/${expId}`,
      access,
      json("PATCH", { title: "Beli Kabel 2 Roll", amount: 80000 }),
    );
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toMatchObject({
      data: {
        id: expId,
        title: "Beli Kabel 2 Roll",
        amount: 80000,
        receiptKey,
      },
    });

    const deleteRes = await request(`/api/expenses/${expId}`, access, {
      method: "DELETE",
    });
    expect(deleteRes.status).toBe(200);
    expect(objects.has(receiptKey)).toBe(false);
    expect((await request(`/api/expenses/${expId}`, access)).status).toBe(404);
  });
});
