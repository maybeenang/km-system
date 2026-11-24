// @ts-expect-error The Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { PERMISSIONS, type ReceivablesPage } from "@bengkel/shared";
import { app } from "../index";
import { mergeClientGroups } from "../../../web/src/lib/receivables";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`
  CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT, showroom_name TEXT);
  CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, username TEXT, phone TEXT, email TEXT, role_id INTEGER, is_active INTEGER NOT NULL, token_version INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE auth_sessions (id TEXT PRIMARY KEY, user_id INTEGER, expires_at INTEGER);
  CREATE TABLE permissions (id INTEGER PRIMARY KEY, slug TEXT);
  CREATE TABLE role_permissions (role_id INTEGER, permission_id INTEGER);
  CREATE TABLE user_permissions (user_id INTEGER, permission_id INTEGER);
  CREATE TABLE user_branches (user_id INTEGER, branch_id INTEGER);
  INSERT INTO roles VALUES (1, 'owner');
  INSERT INTO users (id, name, username, role_id, is_active) VALUES (1, 'Test', 'test', 1, 1);
  INSERT INTO auth_sessions VALUES ('test-session', 1, 9999999999);
  CREATE TABLE work_orders (
    id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, branch_id INTEGER NOT NULL,
    plate_number TEXT NOT NULL, vehicle_info TEXT, payment_status TEXT NOT NULL,
    work_status TEXT NOT NULL, closing_id INTEGER, completed_at TEXT, total_amount INTEGER NOT NULL
  );
  INSERT INTO clients VALUES (1, 'Client A', 'Showroom A'), (2, 'Client B', NULL), (3, 'Client C', NULL);
`);
const insert = sqlite.prepare(
  "INSERT INTO work_orders (id, client_id, branch_id, plate_number, vehicle_info, payment_status, work_status, closing_id, total_amount) VALUES (?, ?, ?, ?, NULL, ?, ?, NULL, ?)",
);
let id = 1;
for (const [clientId, count] of [
  [1, 7],
  [2, 7],
  [3, 16],
]) {
  for (let i = 0; i < count; i++)
    insert.run(
      id++,
      clientId,
      1,
      `TEST ${id}`,
      i % 2 ? "NA" : "HUTANG",
      "DONE",
      100000,
    );
}
insert.run(id++, 1, 2, "OTHER BRANCH", "HUTANG", "DONE", 900000);
insert.run(id++, 1, 1, "PAID", "LUNAS", "DONE", 900000);
insert.run(id++, 1, 1, "IN PROGRESS", "NA", "DOING", 900000);

const DB = {
  prepare(query: string) {
    return {
      bind(...values: (string | number | null)[]) {
        return {
          async first() {
            return sqlite.prepare(query).get(...values) ?? null;
          },
          async raw() {
            const statement = sqlite.prepare(query);
            statement.setReturnArrays(true);
            return statement.all(...values);
          },
        };
      },
    };
  },
} as unknown as D1Database;
const JWT_SECRET = "integration-test-secret";
async function token(permissions: string[], branchIds = [1]) {
  sqlite.exec(
    "DELETE FROM permissions; DELETE FROM user_permissions; DELETE FROM user_branches",
  );
  const addPermission = sqlite.prepare(
    "INSERT INTO permissions (id, slug) VALUES (?, ?)",
  );
  const addUserPermission = sqlite.prepare(
    "INSERT INTO user_permissions VALUES (1, ?)",
  );
  permissions.forEach((permission, index) => {
    addPermission.run(index + 1, permission);
    addUserPermission.run(index + 1);
  });
  const addBranch = sqlite.prepare("INSERT INTO user_branches VALUES (1, ?)");
  branchIds.forEach((id) => addBranch.run(id));
  return new SignJWT({
    sub: "1",
    type: "access",
    sid: "test-session",
    tokenVersion: 0,
    username: "test",
    name: "Test",
    roleId: 1,
    roleName: "owner",
    permissions,
    branchIds,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(JWT_SECRET));
}
async function request(path: string, accessToken: string) {
  return app.request(
    path,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    { DB, JWT_SECRET },
  );
}
afterAll(() => sqlite.close());

describe("Grouped receivables API", () => {
  it("paginates individual work orders across client boundaries and preserves full totals", async () => {
    const access = await token([
      PERMISSIONS.EXP_VIEW_ALL,
      PERMISSIONS.WO_VIEW_PRICE,
    ]);
    const first = await request(
      "/api/work-orders/receivables?branchId=1&limit=10",
      access,
    );
    expect(first.status).toBe(200);
    const page1 = (await first.json()) as ReceivablesPage;
    expect(
      page1.data.map((group) => [
        group.clientId,
        group.workOrders.length,
        group.count,
        group.total,
      ]),
    ).toEqual([
      [1, 7, 7, 700000],
      [2, 3, 7, 700000],
    ]);
    expect(page1.hasMore).toBe(true);
    const second = await request(
      `/api/work-orders/receivables?branchId=1&limit=10&cursor=${page1.nextCursor}`,
      access,
    );
    const page2 = (await second.json()) as ReceivablesPage;
    expect(
      page2.data.map((group) => [
        group.clientId,
        group.workOrders.length,
        group.count,
        group.total,
      ]),
    ).toEqual([
      [2, 4, 7, 700000],
      [3, 6, 16, 1600000],
    ]);
    const third = await request(
      `/api/work-orders/receivables?branchId=1&limit=10&cursor=${page2.nextCursor}`,
      access,
    );
    const page3 = (await third.json()) as ReceivablesPage;
    expect(
      page3.data.map((group) => [
        group.clientId,
        group.workOrders.length,
        group.count,
        group.total,
      ]),
    ).toEqual([[3, 10, 16, 1600000]]);
    expect(page3.hasMore).toBe(false);
    expect(page3.nextCursor).toBeNull();
    const ids = [page1, page2, page3].flatMap((page) =>
      page.data.flatMap((group) => group.workOrders.map((wo) => wo.id)),
    );
    expect(new Set(ids).size).toBe(30);
    const groups = mergeClientGroups([page1.data, page2.data, page3.data]);
    expect(
      groups.map((group) => [
        group.clientId,
        group.workOrders.length,
        group.count,
        group.total,
      ]),
    ).toEqual([
      [1, 7, 7, 700000],
      [2, 7, 7, 700000],
      [3, 16, 16, 1600000],
    ]);
    expect(page1.data[1].workOrders).toHaveLength(3);
    sqlite
      .prepare("UPDATE work_orders SET payment_status = 'LUNAS' WHERE id = ?")
      .run(ids[0]);
    const refreshed = await request(
      "/api/work-orders/receivables?branchId=1&limit=10",
      access,
    );
    const refreshedPage = (await refreshed.json()) as ReceivablesPage;
    expect(refreshedPage.data[0]).toMatchObject({ count: 6, total: 600000 });
    expect(
      refreshedPage.data[0].workOrders.some((wo) => wo.id === ids[0]),
    ).toBe(false);
    sqlite
      .prepare("UPDATE work_orders SET payment_status = 'HUTANG' WHERE id = ?")
      .run(ids[0]);
  });

  it("enforces permission, branch scope, hidden prices and valid cursors", async () => {
    const noAccess = await token([]);
    expect(
      (await request("/api/work-orders/receivables", noAccess)).status,
    ).toBe(403);
    const limited = await token([PERMISSIONS.EXP_VIEW_ALL]);
    const response = await request(
      "/api/work-orders/receivables?branchId=2",
      limited,
    );
    expect(response.status).toBe(403);
    const hidden = await request(
      "/api/work-orders/receivables?branchId=1&limit=1",
      limited,
    );
    const group = ((await hidden.json()) as ReceivablesPage).data[0];
    expect(group.total).toBeNull();
    expect(group.workOrders[0].totalAmount).toBeNull();
    expect(
      (await request("/api/work-orders/receivables?branchId=1&cursor=invalid", limited))
        .status,
    ).toBe(400);
    const noBranches = await token([PERMISSIONS.EXP_VIEW_ALL], []);
    expect((await request("/api/work-orders/receivables?branchId=1", noBranches)).status).toBe(403);
  });
});
