import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { PERMISSIONS, type ReceivablesPage } from "@bengkel/shared";
import { app } from "../index";
import { createTestPg } from "../test-helpers/pglite";
import { mergeClientGroups } from "../../../web/src/lib/receivables";

let pg: Awaited<ReturnType<typeof createTestPg>>;
const JWT_SECRET = "integration-test-secret";

beforeAll(async () => {
  pg = await createTestPg();
  await pg.pglite.exec(`
    INSERT INTO branches (id, name) VALUES (1, 'Cabang 1'), (2, 'Cabang 2');
    INSERT INTO roles (id, name) VALUES (1, 'owner');
    INSERT INTO users (id, name, username, password_hash, role_id, is_active, token_version)
      VALUES (1, 'Test', 'test', 'hash', 1, true, 0);
    INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('test-session', 1, 9999999999);
    INSERT INTO clients (id, name, showroom_name) VALUES
      (1, 'Client A', 'Showroom A'),
      (2, 'Client B', NULL),
      (3, 'Client C', NULL);
  `);
  let id = 1;
  for (const [clientId, count] of [
    [1, 7],
    [2, 7],
    [3, 16],
  ]) {
    for (let i = 0; i < count; i++) {
      await pg.pglite.query(
        "INSERT INTO work_orders (id, client_id, branch_id, created_by, plate_number, vehicle_info, payment_status, work_status, closing_id, total_amount) VALUES ($1, $2, 1, 1, $3, NULL, $4, 'DONE', NULL, 100000)",
        [id++, clientId, `TEST ${id}`, i % 2 ? "NA" : "HUTANG"],
      );
    }
  }
  await pg.pglite.query(
    "INSERT INTO work_orders (id, client_id, branch_id, created_by, plate_number, payment_status, work_status, total_amount) VALUES ($1, 1, 2, 1, 'OTHER BRANCH', 'HUTANG', 'DONE', 900000)",
    [id++],
  );
  await pg.pglite.query(
    "INSERT INTO work_orders (id, client_id, branch_id, created_by, plate_number, payment_status, work_status, total_amount) VALUES ($1, 1, 1, 1, 'PAID', 'LUNAS', 'DONE', 900000)",
    [id++],
  );
  await pg.pglite.query(
    "INSERT INTO work_orders (id, client_id, branch_id, created_by, plate_number, payment_status, work_status, total_amount) VALUES ($1, 1, 1, 1, 'IN PROGRESS', 'NA', 'DOING', 900000)",
    [id++],
  );
});

afterAll(async () => {
  await pg.close();
});

async function token(permissions: string[], branchIds = [1]) {
  await pg.pglite.exec(
    "DELETE FROM user_permissions; DELETE FROM permissions; DELETE FROM user_branches;",
  );
  for (let i = 0; i < permissions.length; i++) {
    await pg.pglite.query(
      "INSERT INTO permissions (id, slug) VALUES ($1, $2)",
      [i + 1, permissions[i]],
    );
    await pg.pglite.query(
      "INSERT INTO user_permissions (user_id, permission_id) VALUES (1, $1)",
      [i + 1],
    );
  }
  for (const branchId of branchIds) {
    await pg.pglite.query(
      "INSERT INTO user_branches (user_id, branch_id) VALUES (1, $1)",
      [branchId],
    );
  }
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
    { __TEST_DB: pg.db, JWT_SECRET },
  );
}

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
    await pg.pglite.query(
      "UPDATE work_orders SET payment_status = 'LUNAS' WHERE id = $1",
      [ids[0]],
    );
    const refreshed = await request(
      "/api/work-orders/receivables?branchId=1&limit=10",
      access,
    );
    const refreshedPage = (await refreshed.json()) as ReceivablesPage;
    expect(refreshedPage.data[0]).toMatchObject({ count: 6, total: 600000 });
    expect(
      refreshedPage.data[0].workOrders.some((wo) => wo.id === ids[0]),
    ).toBe(false);
    await pg.pglite.query(
      "UPDATE work_orders SET payment_status = 'HUTANG' WHERE id = $1",
      [ids[0]],
    );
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
      (
        await request(
          "/api/work-orders/receivables?branchId=1&cursor=invalid",
          limited,
        )
      ).status,
    ).toBe(400);
    const noBranches = await token([PERMISSIONS.EXP_VIEW_ALL], []);
    expect(
      (await request("/api/work-orders/receivables?branchId=1", noBranches))
        .status,
    ).toBe(403);
  });
});
