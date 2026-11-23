// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
// @ts-expect-error Workers typecheck does not include Node's built-in filesystem types.
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { app } from "../index";
import { closeMonthlyPeriod, closingPreview } from "../services/closing-service";
import { jakartaToday } from "../services/allocation-service";

let sqlite: InstanceType<typeof DatabaseSync>;
let db: D1Database;
let userId: number;
const secret = "full-finance-flow-secret";
function statement(sql: string, values: unknown[] = []) {
  return {
    bind(...args: unknown[]) { return statement(sql, args); },
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async raw() { const query = sqlite.prepare(sql); query.setReturnArrays(true); return query.all(...values); },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { return this.execute(); },
    execute() { const query = sqlite.prepare(sql); return query.columns().length ? { results: query.all(...values) } : { results: [], meta: { changes: Number(query.run(...values).changes) } }; },
  };
}
const objects = new Map<string, ArrayBuffer>();
const bucket = { async put(key: string, data: ArrayBuffer) { objects.set(key, data); }, async delete(key: string) { objects.delete(key); } };
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  const directory = new URL("../../drizzle/", import.meta.url);
  for (const file of readdirSync(directory).filter((name: string) => /^\d+.*\.sql$/.test(name)).sort()) sqlite.exec(readFileSync(new URL(file, directory), "utf8"));
  sqlite.exec(readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO clients(id,name) VALUES (1,'Client test')");
  userId = Number(sqlite.prepare("SELECT id FROM users WHERE username='superadmin'").get()?.id);
  sqlite.prepare("INSERT INTO auth_sessions(id,user_id,expires_at) VALUES('session',?,9999999999)").run(userId);
  db = { prepare: (sql: string) => statement(sql), batch: async (items: Array<{execute(): unknown}>) => {
    sqlite.exec("BEGIN");
    try { const result = items.map((item) => item.execute()); sqlite.exec("COMMIT"); return result; }
    catch (error) { sqlite.exec("ROLLBACK"); throw error; }
  } } as unknown as D1Database;
  objects.clear();
});
afterEach(() => sqlite.close());
async function token() { return new SignJWT({ sub: String(userId), sid: "session", type: "access", tokenVersion: 0 }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret)); }
async function request(path: string, access: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers); headers.set("Authorization", `Bearer ${access}`);
  return app.request(path, { ...init, headers }, { DB: db, JWT_SECRET: secret, PHOTOS_BUCKET: bucket as unknown as R2Bucket });
}
function json(method: string, body: unknown): RequestInit { return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }; }

describe("finance flow on migrated database", () => {
  it("preserves a closed month while a later payment is reversed and settled again", async () => {
    const access = await token();
    const today = jakartaToday();
    const period = today.slice(0, 7);
    const [year, month] = period.split("-").map(Number);
    const previous = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
    const configuration = { columns: [{ id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } }], pockets: [] };
    sqlite.prepare("INSERT INTO allocation_configs(branch_id,period,definition,updated_by) VALUES(1,?,?,?)").run(previous, JSON.stringify(configuration), userId);
    const work = sqlite.prepare("INSERT INTO work_orders(branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,completed_at) VALUES(1,1,?,?,'B OLD',200000,'HUTANG','DONE',?) RETURNING id").get(userId, userId, `${previous}-02 05:00:00`);
    const id = Number(work?.id);
    const previousPreview = await closingPreview(db, 1, previous);
    expect(await closeMonthlyPeriod(db, { branchId: 1, period: previous, userId, expected: previousPreview! })).toBeTruthy();
    const before = await (await request(`/api/allocations?branchId=1&period=${previous}`, access)).json();
    expect((await request(`/api/work-orders/${id}/settle`, access, { method: "POST" })).status).toBe(200);
    expect((await request(`/api/work-orders/${id}`, access, json("PATCH", { paymentStatus: "HUTANG" }))).status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses WHERE work_order_id=?").get(id)?.n).toBe(0);
    expect((await request(`/api/work-orders/${id}/settle`, access, { method: "POST" })).status).toBe(200);
    expect(sqlite.prepare("SELECT transaction_date FROM expenses WHERE work_order_id=?").get(id)?.transaction_date).toBe(today);
    expect(await (await request(`/api/allocations?branchId=1&period=${previous}`, access)).json()).toEqual(before);
    const currentPreview = await closingPreview(db, 1, period);
    expect(await closeMonthlyPeriod(db, { branchId: 1, period, userId, expected: currentPreview! })).toBeTruthy();
    expect((await request(`/api/work-orders/${id}`, access, json("PATCH", { paymentStatus: "HUTANG" }))).status).toBe(409);
    expect(await (await request(`/api/allocations?branchId=1&period=${previous}`, access)).json()).toEqual(before);
  });
  it("creates direct paid work once and attributes income to the completion day", async () => {
    const access = await token();
    const form = new FormData();
    for (const [key, value] of Object.entries({ branchId: "1", clientId: "1", plateNumber: "B PAID", totalAmount: "200000", paymentStatus: "LUNAS" })) form.append(key, value);
    form.append("after", new File(["after"], "after.jpg", { type: "image/jpeg" }));
    const key = crypto.randomUUID();
    const create = () => request("/api/work-orders", access, { method: "POST", headers: { "Idempotency-Key": key }, body: form });
    expect((await create()).status).toBe(201);
    expect((await create()).status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n, sum(amount) AS total, max(transaction_date) AS day FROM expenses WHERE type='INCOME' AND work_order_id IS NOT NULL").get()).toMatchObject({ n: 1, total: 200000, day: jakartaToday() });
  });
  it("keeps one check-in across every assigned branch without a branch selector", async () => {
    sqlite.exec("INSERT INTO branches(id,name) VALUES (2,'Cabang dua')");
    sqlite.prepare("INSERT INTO user_branches(user_id,branch_id) VALUES (?,2)").run(userId);
    const access = await token();
    expect((await request("/api/attendances/check-in", access, { method: "POST" })).status).toBe(201);
    expect(sqlite.prepare("SELECT branch_id,status FROM attendances WHERE user_id=? ORDER BY branch_id").all(userId)).toEqual([{ branch_id: 1, status: "CHECKED_IN" }, { branch_id: 2, status: "CHECKED_IN" }]);
    expect((await request("/api/locations", access, json("POST", { lat: -6.2, lng: 106.8 }))).status).toBe(201);
    expect(sqlite.prepare("SELECT count(*) AS n FROM location_logs WHERE user_id=?").get(userId)?.n).toBe(2);
    expect((await request("/api/attendances/pause", access, { method: "POST" })).status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n FROM attendances WHERE user_id=? AND status='PAUSED'").get(userId)?.n).toBe(2);
    expect((await request("/api/attendances/pause", access, { method: "POST" })).status).toBe(200);
    expect((await request("/api/attendances/check-out", access, { method: "POST" })).status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n FROM attendances WHERE user_id=? AND status='CHECKED_OUT'").get(userId)?.n).toBe(2);
  });
  it("creates a debt, counts completed work, records manual income and settlement, then snapshots allocation", async () => {
    const access = await token();
    const today = jakartaToday(); const period = today.slice(0, 7);
    const configuration = { columns: [
      { id: "makan", name: "Makan", expression: { type: "multiply", expression: { type: "jobs" }, numerator: 10000, denominator: 1 } },
      { id: "zakat", name: "Zakat", expression: { type: "multiply", expression: { type: "income" }, numerator: 25, denominator: 1000 } },
      { id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } },
    ], pockets: [] };
    expect((await request("/api/allocations", access, json("PUT", { branchId: 1, configuration, expectedRevision: null }))).status).toBe(200);
    const form = new FormData();
    for (const [key, value] of Object.entries({ branchId: "1", clientId: "1", plateNumber: "B TEST", totalAmount: "200000", paymentStatus: "HUTANG" })) form.append(key, value);
    form.append("before", new File(["before"], "before.jpg", { type: "image/jpeg" }));
    form.append("after", new File(["fake-image"], "after.jpg", { type: "image/jpeg" }));
    const key = crypto.randomUUID();
    const create = await request("/api/work-orders", access, { method: "POST", headers: { "Idempotency-Key": key }, body: form });
    expect(create.status).toBe(201);
    const work = (await create.json() as { data: { id: number; workStatus: string; paymentStatus: string } }).data;
    expect(work).toMatchObject({ workStatus: "DONE", paymentStatus: "HUTANG" });
    expect(sqlite.prepare("SELECT count(*) AS n FROM work_order_photos WHERE work_order_id=?").get(work.id)?.n).toBe(2);
    const replay = await request("/api/work-orders", access, { method: "POST", headers: { "Idempotency-Key": key }, body: form });
    expect(replay.status).toBe(200);
    expect((await replay.json() as { data: { id: number } }).data.id).toBe(work.id);
    let report = await request(`/api/allocations?branchId=1&period=${period}`, access);
    let data = (await report.json() as { data: { result: { days: { jobs: number; income: number; columns: Record<string, number> }[] } } }).data;
    expect(data.result.days.at(-1)).toMatchObject({ jobs: 1, income: 0, columns: { makan: 10000, rutin: 150000 } });
    const incomeBody = { branchId: 1, type: "INCOME", title: "Pemasukan manual", amount: 100000, transactionDate: today };
    const incomeKey = crypto.randomUUID();
    const incomeRequest = (body: unknown) => request("/api/expenses", access, { ...json("POST", body), headers: { "Content-Type": "application/json", "Idempotency-Key": incomeKey } });
    expect((await incomeRequest(incomeBody)).status).toBe(201);
    expect((await incomeRequest(incomeBody)).status).toBe(200);
    expect((await incomeRequest({ ...incomeBody, amount: 100001 })).status).toBe(409);
    expect((await request(`/api/work-orders/${work.id}/settle`, access, { method: "POST" })).status).toBe(200);
    expect((await request(`/api/work-orders/${work.id}/settle`, access, { method: "POST" })).status).toBe(409);
    report = await request(`/api/allocations?branchId=1&period=${period}`, access);
    data = (await report.json() as { data: typeof data }).data;
    expect(data.result.days.at(-1)).toMatchObject({ jobs: 1, income: 300000, columns: { makan: 10000, zakat: 7500, rutin: 150000 } });
    const preview = await closingPreview(db, 1, period);
    expect(await closeMonthlyPeriod(db, { branchId: 1, period, userId, expected: preview! })).toBeTruthy();
    expect((await request("/api/allocations", access, json("PUT", { branchId: 1, configuration, expectedRevision: 1 }))).status).toBe(409);
    const closed = await request(`/api/allocations?branchId=1&period=${period}`, access);
    expect((await closed.json() as { data: { status: string } }).data.status).toBe("closed");
    expect(sqlite.prepare("SELECT count(*) AS n FROM expenses WHERE work_order_id=? AND type='INCOME'").get(work.id)?.n).toBe(1);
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
    const completedAt = `${period}-05 05:00:00`;
    const debtOne = Number(
      sqlite
        .prepare(
          "INSERT INTO work_orders(branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,completed_at) VALUES(1,NULL,?,NULL,NULL,200000,'HUTANG','DONE',?) RETURNING id",
        )
        .get(userId, completedAt)?.id,
    );
    const debtTwo = Number(
      sqlite
        .prepare(
          "INSERT INTO work_orders(branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,completed_at) VALUES(1,NULL,?,NULL,NULL,200000,'HUTANG','DONE',?) RETURNING id",
        )
        .get(userId, completedAt)?.id,
    );
    const paidNull = Number(
      sqlite
        .prepare(
          "INSERT INTO work_orders(branch_id,client_id,created_by,assigned_to,plate_number,total_amount,payment_status,work_status,completed_at) VALUES(1,NULL,?,NULL,NULL,200000,'LUNAS','DONE',?) RETURNING id",
        )
        .get(userId, completedAt)?.id,
    );
    sqlite
      .prepare(
        "INSERT INTO expenses(branch_id,created_by,work_order_id,type,title,amount,transaction_date) VALUES(1,?,?,'INCOME',?,200000,?)",
      )
      .run(userId, paidNull, `Pembayaran WO #${paidNull}`, `${period}-05`);

    const listRes = await request("/api/work-orders?branchId=1", access);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      data: { id: number; clientId: number | null; clientName: string | null; plateNumber: string | null }[];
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

    const page1Res = await request("/api/work-orders/receivables?branchId=1&limit=1", access);
    expect(page1Res.status).toBe(200);
    const page1 = (await page1Res.json()) as {
      data: { clientId: number | null; clientName: string | null; count: number; total: number; workOrders: { id: number; plateNumber: string | null }[] }[];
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
    expect(page1.data[0].workOrders[0]).toMatchObject({ id: debtTwo, plateNumber: null });

    const page2Res = await request(
      `/api/work-orders/receivables?branchId=1&limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      access,
    );
    expect(page2Res.status).toBe(200);
    const page2 = (await page2Res.json()) as typeof page1;
    expect(page2.hasMore).toBe(false);
    expect(page2.data[0].workOrders[0].id).toBe(debtOne);

    const settleRes = await request(`/api/work-orders/${debtOne}/settle`, access, { method: "POST" });
    expect(settleRes.status).toBe(200);
    expect(
      sqlite.prepare("SELECT title FROM expenses WHERE work_order_id=? AND type='INCOME'").get(debtOne),
    ).toEqual({ title: `Pelunasan WO #${debtOne}` });

    const preview = await closingPreview(db, 1, period);
    const closed = (await closeMonthlyPeriod(db, {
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
        paymentSummary: { paymentStatus: string; count: number; total: number }[];
        closingDebts: { clientId: number | null; clientName: string | null; count: number; total: number }[];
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
    const techId = Number(
      sqlite
        .prepare(
          "INSERT INTO users(name,username,password_hash,role_id,is_active) VALUES('Teknisi','teknisi','hash',1,1) RETURNING id",
        )
        .get()?.id,
    );
    sqlite
      .prepare("INSERT INTO user_branches(user_id,branch_id) VALUES(?,1)")
      .run(techId);
    sqlite
      .prepare("INSERT INTO auth_sessions(id,user_id,expires_at) VALUES('tech-session',?,9999999999)")
      .run(techId);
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
    const assigned = (await assignRes.json()) as {
      data: { id: number; plateNumber: string | null; workStatus: string };
    };
    expect(assigned.data).toMatchObject({
      plateNumber: null,
      workStatus: "PENDING",
    });

    const editPendingRes = await request(
      `/api/work-orders/${assigned.data.id}`,
      access,
      json("PATCH", { plateNumber: null, description: "Tanpa plat dulu" }),
    );
    expect(editPendingRes.status).toBe(200);

    expect(
      (
        await request(`/api/work-orders/${assigned.data.id}/accept`, techAccess, {
          method: "POST",
        })
      ).status,
    ).toBe(200);

    const form = new FormData();
    form.append("type", "AFTER");
    form.append("photo", new File([new Uint8Array([1, 2, 3])], "after.jpg", { type: "image/jpeg" }));
    expect(
      (
        await request(`/api/work-orders/${assigned.data.id}/photos`, techAccess, {
          method: "POST",
          body: form,
        })
      ).status,
    ).toBe(201);

    const missingPlateDone = await request(
      `/api/work-orders/${assigned.data.id}`,
      techAccess,
      json("PATCH", { workStatus: "DONE" }),
    );
    expect(missingPlateDone.status).toBe(400);

    const doneWithPlate = await request(
      `/api/work-orders/${assigned.data.id}`,
      techAccess,
      json("PATCH", { workStatus: "DONE", plateNumber: "B 9999 XY" }),
    );
    expect(doneWithPlate.status).toBe(200);
    expect(
      ((await doneWithPlate.json()) as { data: { plateNumber: string; workStatus: string } }).data,
    ).toMatchObject({ plateNumber: "B 9999 XY", workStatus: "DONE" });
  });
});
