import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import { PERMISSIONS, type AllocationConfiguration } from "@bengkel/shared";
import { createTestPg } from "../test-helpers/pglite";
import type { AppEnv } from "../types/env";
import route from "./allocations";
import { app as fullApp } from "../index";
import { jakartaToday } from "../services/allocation-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;
const secret = "allocation-route-test-secret";
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
  c.set("db", c.env.__TEST_DB!);
  await next();
});
app.route("/api/allocations", route);

const config: AllocationConfiguration = {
  columns: [
    {
      id: "makan",
      name: "Makan",
      expression: {
        type: "multiply",
        expression: { type: "jobs" },
        numerator: 10000,
        denominator: 1,
      },
    },
    {
      id: "zakat",
      name: "Zakat",
      expression: {
        type: "multiply",
        expression: { type: "income" },
        numerator: 25,
        denominator: 1000,
      },
    },
    { id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } },
  ],
  pockets: [{ id: "a", name: "Kantong A", columnIds: ["zakat"] }],
};

beforeEach(async () => {
  pg = await createTestPg();
  await pg.pglite.exec(`
    INSERT INTO branches (id, name) VALUES (1, 'Cabang 1'), (2, 'Cabang 2');
    INSERT INTO roles (id, name) VALUES (1, 'owner');
    INSERT INTO users (id, name, username, phone, email, password_hash, token_version, role_id, is_active)
      VALUES (1, 'Owner', 'owner', NULL, NULL, 'hash', 0, 1, true);
    INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('session', 1, 9999999999);
    INSERT INTO user_branches (user_id, branch_id) VALUES (1, 1);
  `);
});

afterEach(async () => {
  await pg.close();
});

async function token() {
  return new SignJWT({
    sub: "1",
    sid: "session",
    type: "access",
    tokenVersion: 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

async function grant(permissions: string[]) {
  await pg.pglite.exec("DELETE FROM user_permissions; DELETE FROM permissions;");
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
}

async function request(
  path: string,
  access: string,
  method = "GET",
  body?: unknown,
) {
  return app.request(
    path,
    {
      method,
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
    { __TEST_DB: pg.db, JWT_SECRET: secret },
  );
}

describe("allocation API with live session and Postgres semantics", () => {
  it("allows omitted branchId on multi-branch lists while enforcing strict branchId on allocations and scoping explicit branch queries", async () => {
    const access = await token();
    await grant(Object.values(PERMISSIONS));
    // This role does not have all-branch access; membership remains branch 1.
    await pg.pglite.query(
      "DELETE FROM user_permissions WHERE permission_id = (SELECT id FROM permissions WHERE slug = $1)",
      [PERMISSIONS.BRANCH_VIEW_ALL],
    );
    const paths = [
      "/api/work-orders",
      "/api/work-orders/summary/me",
      "/api/work-orders/summary/dashboard",
      "/api/work-orders/receivables",
      "/api/work-orders/receivables/summary",
      "/api/expenses",
      "/api/expenses/feed",
      "/api/expenses/profit",
      "/api/expenses/cash-flow/current",
      "/api/closings",
      "/api/closings/issues",
      "/api/locations",
      "/api/locations/users/1/history?date=2026-01-01",
    ];
    for (const path of paths) {
      const get = (suffix: string) =>
        fullApp.request(
          `${path}${suffix ? `${path.includes("?") ? "&" : "?"}${suffix}` : ""}`,
          { headers: { Authorization: `Bearer ${access}` } },
          { __TEST_DB: pg.db, JWT_SECRET: secret },
        );
      expect((await get("")).status, path).toBe(200);
      expect((await get("branchId=1")).status, path).toBe(200);
      expect((await get("branchId=2")).status, path).toBe(403);
      expect((await get("branchId=1&branchId=2")).status, path).toBe(400);
    }
    expect(
      (
        await fullApp.request(
          "/api/allocations?period=2026-01",
          { headers: { Authorization: `Bearer ${access}` } },
          { __TEST_DB: pg.db, JWT_SECRET: secret },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await fullApp.request(
          "/api/settings/base_price?branchId=2",
          { headers: { Authorization: `Bearer ${access}` } },
          { __TEST_DB: pg.db, JWT_SECRET: secret },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await fullApp.request(
          "/api/settings/base_price?branchId=invalid",
          { headers: { Authorization: `Bearer ${access}` } },
          { __TEST_DB: pg.db, JWT_SECRET: secret },
        )
      ).status,
    ).toBe(400);
    await grant([]);
    expect(
      (
        await fullApp.request(
          "/api/settings/overrides",
          { headers: { Authorization: `Bearer ${access}` } },
          { __TEST_DB: pg.db, JWT_SECRET: secret },
        )
      ).status,
    ).toBe(403);
  });

  it("validates permissions, branch scope, simulation, optimistic saves and daily report", async () => {
    const access = await token();
    const today = jakartaToday();
    const period = today.slice(0, 7);
    await pg.pglite.query(
      "INSERT INTO expenses (id, branch_id, created_by, type, title, amount, transaction_date, created_at) VALUES (1, 1, 1, 'INCOME', 'Inc', 600000, $1, now())",
      [today],
    );
    await pg.pglite.query(
      "INSERT INTO work_orders (id, branch_id, created_by, work_status, completed_at) VALUES (1, 1, 1, 'DONE', $1)",
      [`${today}T05:00:00Z`],
    );
    await grant([PERMISSIONS.CMS_MANAGE_ACCESS]);
    expect(
      (await request(`/api/allocations?branchId=1&period=${period}`, access))
        .status,
    ).toBe(403);
    expect(
      (
        await request("/api/allocations/simulate", access, "POST", {
          branchId: 1,
          configuration: config,
        })
      ).status,
    ).toBe(403);
    await grant([PERMISSIONS.CMS_MANAGE_ACCESS, PERMISSIONS.REPORT_VIEW_PROFIT]);
    expect(
      (await request(`/api/allocations?branchId=2&period=${period}`, access))
        .status,
    ).toBe(403);
    expect(
      (
        await request("/api/allocations/simulate", access, "POST", {
          branchId: 1,
          configuration: config,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM allocation_configs",
        )
      ).rows[0].n,
    ).toBe(0);
    const save = await request("/api/allocations", access, "PUT", {
      branchId: 1,
      configuration: config,
      expectedRevision: null,
    });
    expect(save.status).toBe(200);
    expect(((await save.json()) as { data: { revision: number } }).data.revision).toBe(
      1,
    );
    expect(
      (
        await request("/api/allocations", access, "PUT", {
          branchId: 1,
          configuration: config,
          expectedRevision: null,
        })
      ).status,
    ).toBe(409);
    const report = await request(
      `/api/allocations?branchId=1&period=${period}`,
      access,
    );
    expect(report.status).toBe(200);
    const payload = (await report.json()) as {
      data: {
        result: {
          days: {
            date: string;
            income: number;
            jobs: number;
            columns: Record<string, number>;
          }[];
        };
      };
    };
    expect(payload.data.result.days.at(-1)).toMatchObject({
      date: today,
      income: 600000,
      jobs: 1,
      columns: { makan: 10000, zakat: 15000, rutin: 150000 },
    });
    expect(
      (
        await request("/api/allocations", access, "PUT", {
          branchId: 1,
          configuration: {
            columns: [{ id: "x", name: "X", expression: { type: "column", id: "x" } }],
            pockets: [],
          },
          expectedRevision: 1,
        })
      ).status,
    ).toBe(400);
    await pg.pglite.query(
      "INSERT INTO monthly_closings (branch_id, period, closed_by) VALUES (1, $1, 1)",
      [period],
    );
    expect(
      (
        await request("/api/allocations", access, "PUT", {
          branchId: 1,
          configuration: config,
          expectedRevision: 1,
        })
      ).status,
    ).toBe(409);
  });
});
