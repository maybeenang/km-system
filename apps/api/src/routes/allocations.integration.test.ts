// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import { PERMISSIONS, type AllocationConfiguration } from "@bengkel/shared";
import type { AppEnv } from "../types/env";
import route from "./allocations";
import { app as fullApp } from "../index";
import { jakartaToday } from "../services/allocation-service";

let sqlite: InstanceType<typeof DatabaseSync>;
let db: D1Database;
const secret = "allocation-route-test-secret";
const app = new Hono<AppEnv>().route("/api/allocations", route);
const config: AllocationConfiguration = { columns: [
  { id: "makan", name: "Makan", expression: { type: "multiply", expression: { type: "jobs" }, numerator: 10000, denominator: 1 } },
  { id: "zakat", name: "Zakat", expression: { type: "multiply", expression: { type: "income" }, numerator: 25, denominator: 1000 } },
  { id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } },
], pockets: [{ id: "a", name: "Kantong A", columnIds: ["zakat"] }] };
function statement(sql: string, values: unknown[] = []) {
  return {
    bind(...args: unknown[]) { return statement(sql, args); },
    async first() { return sqlite.prepare(sql).get(...values) ?? null; },
    async raw() { const query = sqlite.prepare(sql); query.setReturnArrays(true); return query.all(...values); },
    execute() { return sqlite.prepare(sql).run(...values); },
  };
}
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE branches(id INTEGER PRIMARY KEY); INSERT INTO branches VALUES (1), (2);
    CREATE TABLE roles(id INTEGER PRIMARY KEY, name TEXT); INSERT INTO roles VALUES(1,'owner');
    CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, username TEXT, phone TEXT, email TEXT, token_version INTEGER, role_id INTEGER, is_active INTEGER);
    INSERT INTO users VALUES(1,'Owner','owner',NULL,NULL,0,1,1);
    CREATE TABLE auth_sessions(id TEXT PRIMARY KEY, user_id INTEGER, expires_at INTEGER); INSERT INTO auth_sessions VALUES('session',1,9999999999);
    CREATE TABLE permissions(id INTEGER PRIMARY KEY, slug TEXT); CREATE TABLE role_permissions(role_id INTEGER, permission_id INTEGER);
    CREATE TABLE user_permissions(user_id INTEGER, permission_id INTEGER); CREATE TABLE user_branches(user_id INTEGER, branch_id INTEGER);
    INSERT INTO user_branches VALUES (1,1);
    CREATE TABLE audit_logs(id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, entity TEXT, payload TEXT);
    CREATE TABLE allocation_configs(id INTEGER PRIMARY KEY, branch_id INTEGER, period TEXT, definition TEXT, revision INTEGER DEFAULT 1, updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(branch_id, period));
    CREATE TABLE allocation_snapshots(closing_id INTEGER PRIMARY KEY, definition TEXT, result TEXT);
    CREATE TABLE monthly_closings(id INTEGER PRIMARY KEY, branch_id INTEGER, period TEXT);
    CREATE TABLE expenses(id INTEGER PRIMARY KEY, branch_id INTEGER, type TEXT, amount INTEGER, transaction_date TEXT, created_at TEXT);
    CREATE TABLE work_orders(id INTEGER PRIMARY KEY, branch_id INTEGER, work_status TEXT, completed_at TEXT);`);
  db = { prepare: (sql: string) => statement(sql), batch: async (items: Array<{execute(): unknown}>) => {
    sqlite.exec("BEGIN");
    try { const results = items.map((item) => item.execute()); sqlite.exec("COMMIT"); return results; }
    catch (error) { sqlite.exec("ROLLBACK"); throw error; }
  } } as unknown as D1Database;
});
afterEach(() => sqlite.close());
async function token() { return new SignJWT({ sub: "1", sid: "session", type: "access", tokenVersion: 0 }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret)); }
function grant(permissions: string[]) {
  sqlite.exec("DELETE FROM permissions; DELETE FROM user_permissions");
  permissions.forEach((permission, index) => { sqlite.prepare("INSERT INTO permissions VALUES (?,?)").run(index + 1, permission); sqlite.prepare("INSERT INTO user_permissions VALUES (1,?)").run(index + 1); });
}
async function request(path: string, access: string, method = "GET", body?: unknown) {
  return app.request(path, { method, headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }, { DB: db, JWT_SECRET: secret });
}

describe("allocation API with live session and D1 semantics", () => {
  it("requires an authorized branch on all financial, job and location lists", async () => {
    const access = await token();
    grant(Object.values(PERMISSIONS));
    // This role does not have all-branch access; membership remains branch 1.
    sqlite.prepare("DELETE FROM user_permissions WHERE permission_id = (SELECT id FROM permissions WHERE slug = ?)").run(PERMISSIONS.BRANCH_VIEW_ALL);
    const paths = ["/api/work-orders", "/api/work-orders/summary/me", "/api/work-orders/summary/dashboard", "/api/work-orders/receivables", "/api/work-orders/receivables/summary", "/api/expenses", "/api/expenses/feed", "/api/expenses/profit", "/api/expenses/cash-flow/current", "/api/closings", "/api/closings/issues", "/api/locations", "/api/locations/users/1/history?date=2026-01-01"];
    for (const path of paths) {
      const get = (suffix: string) => fullApp.request(`${path}${path.includes("?") ? "&" : "?"}${suffix}`, { headers: { Authorization: `Bearer ${access}` } }, { DB: db, JWT_SECRET: secret });
      expect((await get("")).status, path).toBe(400);
      expect((await get("branchId=2")).status, path).toBe(403);
      expect((await get("branchId=1&branchId=2")).status, path).toBe(400);
    }
    expect((await fullApp.request("/api/settings/base_price?branchId=2", { headers: { Authorization: `Bearer ${access}` } }, { DB: db, JWT_SECRET: secret })).status).toBe(403);
    expect((await fullApp.request("/api/settings/base_price?branchId=invalid", { headers: { Authorization: `Bearer ${access}` } }, { DB: db, JWT_SECRET: secret })).status).toBe(400);
    grant([]);
    expect((await fullApp.request("/api/settings/overrides", { headers: { Authorization: `Bearer ${access}` } }, { DB: db, JWT_SECRET: secret })).status).toBe(403);
  });
  it("validates permissions, branch scope, simulation, optimistic saves and daily report", async () => {
    const access = await token();
    const today = jakartaToday();
    const period = today.slice(0, 7);
    sqlite.prepare("INSERT INTO expenses VALUES (1,1,'INCOME',600000,?,?)").run(today, today);
    sqlite.prepare("INSERT INTO work_orders VALUES (1,1,'DONE',?)").run(`${today}T05:00:00Z`);
    grant([PERMISSIONS.CMS_MANAGE_ACCESS]);
    expect((await request(`/api/allocations?branchId=1&period=${period}`, access)).status).toBe(403);
    expect((await request("/api/allocations/simulate", access, "POST", { branchId: 1, configuration: config })).status).toBe(403);
    grant([PERMISSIONS.CMS_MANAGE_ACCESS, PERMISSIONS.REPORT_VIEW_PROFIT]);
    expect((await request(`/api/allocations?branchId=2&period=${period}`, access)).status).toBe(403);
    expect((await request("/api/allocations/simulate", access, "POST", { branchId: 1, configuration: config })).status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n FROM allocation_configs").get()?.n).toBe(0);
    const save = await request("/api/allocations", access, "PUT", { branchId: 1, configuration: config, expectedRevision: null });
    expect(save.status).toBe(200);
    expect((await save.json() as { data: { revision: number } }).data.revision).toBe(1);
    expect((await request("/api/allocations", access, "PUT", { branchId: 1, configuration: config, expectedRevision: null })).status).toBe(409);
    const report = await request(`/api/allocations?branchId=1&period=${period}`, access);
    expect(report.status).toBe(200);
    const payload = await report.json() as { data: { result: { days: { date: string; income: number; jobs: number; columns: Record<string, number> }[] } } };
    expect(payload.data.result.days.at(-1)).toMatchObject({ date: today, income: 600000, jobs: 1, columns: { makan: 10000, zakat: 15000, rutin: 150000 } });
    expect((await request("/api/allocations", access, "PUT", { branchId: 1, configuration: { columns: [{ id: "x", name: "X", expression: { type: "column", id: "x" } }], pockets: [] }, expectedRevision: 1 })).status).toBe(400);
    sqlite.prepare("INSERT INTO monthly_closings(branch_id,period) VALUES(1,?)").run(period);
    expect((await request("/api/allocations", access, "PUT", { branchId: 1, configuration: config, expectedRevision: 1 })).status).toBe(409);
  });
});
