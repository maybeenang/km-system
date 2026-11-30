import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { PERMISSIONS } from "@bengkel/shared";
import { createTestPg } from "../test-helpers/pglite";

const routeUser = vi.hoisted(() => ({
  current: null as null | {
    id: number;
    username: string;
    name: string;
    phone: string | null;
    roleId: number;
    roleName: string;
    permissions: string[];
    branchIds: number[];
    tokenVersion: number;
  },
}));

vi.mock("../services/auth-service", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../services/auth-service")>();
  return {
    ...original,
    buildUserSession: (
      ...args: Parameters<typeof original.buildUserSession>
    ) =>
      routeUser.current
        ? Promise.resolve(routeUser.current)
        : original.buildUserSession(...args),
  };
});

import { app } from "../index";

const JWT_SECRET = "test-secret-key-for-vitest";
let pg: Awaited<ReturnType<typeof createTestPg>>;

async function makeToken(
  permissions: string[] = Object.values(PERMISSIONS),
  branchIds = [1],
  roleName = "super-admin",
) {
  const secret = new TextEncoder().encode(JWT_SECRET);
  return new SignJWT({
    sub: "1",
    type: "access",
    sid: "test-session",
    tokenVersion: 0,
    username: "superadmin",
    name: "Super Admin",
    roleId: 1,
    roleName,
    permissions,
    branchIds,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret);
}

function req(path: string, init: RequestInit = {}, token?: string) {
  routeUser.current = null;
  if (token) {
    const claims = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    ) as {
      username: string;
      name: string;
      roleId: number;
      roleName: string;
      permissions: string[];
      branchIds: number[];
    };
    routeUser.current = { ...claims, id: 1, phone: null, tokenVersion: 0 };
  }
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.request(
    path,
    { ...init, headers },
    { JWT_SECRET, __TEST_DB: pg.db },
  );
}

async function seedClient(name = "Budi"): Promise<number> {
  const res = await pg.pglite.query<{ id: number }>(
    "INSERT INTO clients (name, phone) VALUES ($1, $2) RETURNING id",
    [name, "0812345"],
  );
  return res.rows[0]!.id;
}

async function seedEmployee(
  username: string,
  branchId = 1,
  isActive = true,
): Promise<number> {
  const res = await pg.pglite.query<{ id: number }>(
    `INSERT INTO users (name, username, password_hash, role_id, is_active)
     VALUES ($1, $2, 'hash', 3, $3) RETURNING id`,
    [username, username, isActive],
  );
  const userId = res.rows[0]!.id;
  await pg.pglite.query(
    "INSERT INTO user_branches (user_id, branch_id) VALUES ($1, $2)",
    [userId, branchId],
  );
  return userId;
}

beforeEach(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('test-session', 1, 9999999999);",
  );
});

afterEach(async () => {
  routeUser.current = null;
  await pg.close();
});

describe("Health", () => {
  it("GET /api/health", async () => {
    const res = await req("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      service: "@bengkel/api",
      permissionsCount: 15,
    });
  });
});

describe("Auth Routes", () => {
  it("POST /api/auth/login - success", async () => {
    const res = await req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: "superadmin",
        password: "password123",
        rememberMe: true,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      accessToken: string;
      user: { permissions: string[] };
    };
    expect(body.accessToken).toBeTruthy();
    expect(body.user.permissions).toContain("wo-create");
    const setCookieHeader = res.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("refresh_token=");
    const cookieMatch = setCookieHeader.match(/refresh_token=([^;]+)/);
    expect(cookieMatch?.[1]).toBeTruthy();

    const refreshRes = await req("/api/auth/refresh", {
      method: "POST",
      headers: { Cookie: `refresh_token=${cookieMatch![1]}` },
    });
    expect(refreshRes.status).toBe(200);

    expect(
      (
        await req("/api/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken: "invalid.token" }),
        })
      ).status,
    ).toBe(401);

    const logoutRes = await req("/api/auth/logout", { method: "POST" });
    expect(logoutRes.status).toBe(200);
  });

  it("POST /api/auth/login - inactive user returns 401", async () => {
    const res = await req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: "__system_automatic_closing__",
        password: "y",
      }),
    });
    expect(res.status).toBe(401);
  });

  it("POST /api/auth/login - wrong password returns 401", async () => {
    const res = await req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "superadmin", password: "wrong" }),
    });
    expect(res.status).toBe(401);
  });

  it("GET /api/auth/me", async () => {
    const token = await makeToken();
    const res = await req("/api/auth/me", {}, token);
    expect(res.status).toBe(200);
  });
});

describe("Branches Routes", () => {
  it("GET /api/branches - branch-view_all", async () => {
    const token = await makeToken([PERMISSIONS.BRANCH_VIEW_ALL]);
    const res = await req("/api/branches?cursor=10&limit=10", {}, token);
    expect(res.status).toBe(200);
  });

  it("GET /api/branches - scoped empty branchIds", async () => {
    const token = await makeToken([], [], "karyawan");
    const res = await req("/api/branches", {}, token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: [],
      nextCursor: null,
      hasMore: false,
    });
  });

  it("GET /api/branches - scoped branchIds", async () => {
    const token = await makeToken([], [1]);
    const res = await req("/api/branches", {}, token);
    expect(res.status).toBe(200);
  });

  it("POST/PATCH/DELETE /api/branches", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    const createRes = await req(
      "/api/branches",
      { method: "POST", body: JSON.stringify({ name: "Selatan" }) },
      token,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: number } };

    expect(
      (
        await req(
          "/api/branches/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/branches/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await req(
          `/api/branches/${created.data.id}`,
          { method: "PATCH", body: JSON.stringify({ name: "Barat" }) },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/branches/abc", { method: "DELETE" }, token)).status,
    ).toBe(400);

    expect(
      (await req("/api/branches/99", { method: "DELETE" }, token)).status,
    ).toBe(404);

    expect(
      (
        await req(
          `/api/branches/${created.data.id}`,
          { method: "DELETE" },
          token,
        )
      ).status,
    ).toBe(200);
  });
});

describe("Clients Routes", () => {
  it("rejects client edits without assignment or access management permission", async () => {
    const clientId = await seedClient("Budi");
    const token = await makeToken([], [1], "karyawan");
    const response = await req(
      `/api/clients/${clientId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ name: "Changed" }),
      },
      token,
    );
    expect(response.status).toBe(403);
  });

  it("GET/POST/PATCH/DELETE /api/clients", async () => {
    await seedClient("Budi");
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    expect((await req("/api/clients?q=Budi&cursor=5", {}, token)).status).toBe(
      200,
    );
    expect((await req("/api/clients", {}, token)).status).toBe(200);

    expect(
      (
        await req(
          "/api/clients",
          { method: "POST", body: JSON.stringify({ name: "Andi" }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/clients",
          {
            method: "POST",
            body: JSON.stringify({ name: "Andi", phone: "   " }),
          },
          token,
        )
      ).status,
    ).toBe(400);

    const createRes = await req(
      "/api/clients",
      {
        method: "POST",
        body: JSON.stringify({ name: "Andi", phone: "08123456789" }),
      },
      token,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: number } };

    expect(
      (
        await req(
          "/api/clients/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/clients/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await req(
          `/api/clients/${created.data.id}`,
          { method: "PATCH", body: JSON.stringify({ name: "Andi2" }) },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/clients/abc", { method: "DELETE" }, token)).status,
    ).toBe(400);

    expect(
      (await req("/api/clients/99", { method: "DELETE" }, token)).status,
    ).toBe(404);

    expect(
      (
        await req(
          `/api/clients/${created.data.id}`,
          { method: "DELETE" },
          token,
        )
      ).status,
    ).toBe(200);
  });
});

describe("RBAC Routes", () => {
  it("GET roles, permissions, PUT role permissions", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    expect((await req("/api/rbac/roles", {}, token)).status).toBe(200);
    expect((await req("/api/rbac/permissions", {}, token)).status).toBe(200);

    expect(
      (
        await req(
          "/api/rbac/roles/abc/permissions",
          { method: "PUT", body: JSON.stringify({ permissionIds: [1] }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/rbac/roles/99/permissions",
          { method: "PUT", body: JSON.stringify({ permissionIds: [1] }) },
          token,
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await req(
          "/api/rbac/roles/3/permissions",
          { method: "PUT", body: JSON.stringify({ permissionIds: [1] }) },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await req(
          "/api/rbac/roles",
          { method: "POST", body: JSON.stringify({ name: "super-admin" }) },
          token,
        )
      ).status,
    ).toBe(409);

    expect(
      (
        await req(
          "/api/rbac/roles",
          {
            method: "POST",
            body: JSON.stringify({ name: "supervisor", permissionIds: [1] }),
          },
          token,
        )
      ).status,
    ).toBe(201);
  });
});

describe("Users Routes", () => {
  it("GET/POST/PATCH /api/users", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    expect((await req("/api/users?cursor=10", {}, token)).status).toBe(200);

    expect(
      (
        await req(
          "/api/users",
          {
            method: "POST",
            body: JSON.stringify({
              name: "A",
              username: "superadmin",
              password: "password123",
              roleId: 1,
            }),
          },
          token,
        )
      ).status,
    ).toBe(409);

    const createRes = await req(
      "/api/users",
      {
        method: "POST",
        body: JSON.stringify({
          name: "Andi",
          username: "andi",
          password: "password123",
          roleId: 3,
          branchIds: [1],
          permissionIds: [1],
        }),
      },
      token,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: number } };

    expect(
      (
        await req(
          "/api/users/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/users/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await req(
          `/api/users/${created.data.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              name: "Andi2",
              phone: "0812",
              password: "newpassword",
              roleId: 2,
              isActive: true,
              branchIds: [1],
              permissionIds: [1],
            }),
          },
          token,
        )
      ).status,
    ).toBe(200);
  });
});

describe("Settings Routes", () => {
  it("GET /api/settings, GET /api/settings/:key, POST /keys, PUT /values", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    expect(
      (await req("/api/settings?branchId=1&group=none", {}, token)).status,
    ).toBe(200);

    expect(
      (
        await req(
          "/api/settings?branchId=1&keys=base_price,company_name,damage_types",
          {},
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/settings/missing?branchId=1", {}, token)).status,
    ).toBe(404);

    expect(
      (await req("/api/settings/base_price?branchId=1", {}, token)).status,
    ).toBe(200);

    expect(
      (
        await req(
          "/api/settings/keys",
          {
            method: "POST",
            body: JSON.stringify({ key: "base_price", label: "K1" }),
          },
          token,
        )
      ).status,
    ).toBe(409);

    expect(
      (
        await req(
          "/api/settings/keys",
          { method: "POST", body: JSON.stringify({ key: "k4", label: "K4" }) },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/settings/values",
          {
            method: "PUT",
            body: JSON.stringify({ key: "missing", value: "x" }),
          },
          token,
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await req(
          "/api/settings/values",
          {
            method: "PUT",
            body: JSON.stringify({ key: "k4", value: "created" }),
          },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/settings/values",
          {
            method: "PUT",
            body: JSON.stringify({ key: "k4", value: "updated" }),
          },
          token,
        )
      ).status,
    ).toBe(200);
  });
});

describe("Work Orders Routes", () => {
  it("requires report permission for the dashboard summary", async () => {
    const token = await makeToken([], [1], "karyawan");
    expect(
      (await req("/api/work-orders/summary/dashboard", {}, token)).status,
    ).toBe(403);
  });

  it("validates bulk receivable settlement permission and selection", async () => {
    const clientId = await seedClient("Budi");
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, total_amount, created_by)
       VALUES (1, 1, $1, 'B1AAA', 'DONE', 'HUTANG', 100000, 1),
              (2, 1, $1, 'B2BBB', 'DONE', 'HUTANG', 150000, 1)`,
      [clientId],
    );

    const noPermission = await makeToken([], [1], "owner");
    const allowed = await makeToken(
      [PERMISSIONS.WO_STATUS_LUNAS],
      [1],
      "owner",
    );
    const request = (token: string, ids: number[]) =>
      req(
        "/api/work-orders/bulk-settle",
        { method: "POST", body: JSON.stringify({ ids, branchId: 1 }) },
        token,
      );
    expect((await request(noPermission, [1])).status).toBe(403);
    expect((await request(allowed, [])).status).toBe(400);
    expect((await request(allowed, [1, 1])).status).toBe(400);
    expect(
      (
        await request(
          allowed,
          Array.from({ length: 501 }, (_, i) => i + 1),
        )
      ).status,
    ).toBe(400);
    const response = await request(allowed, [1, 2]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updated: 2 });
  });

  it("reassigns only rejected work to an active member of its branch", async () => {
    await pg.pglite.exec("INSERT INTO branches (id, name) VALUES (2, 'Cabang 2');");
    const clientId = await seedClient("Budi");
    const empA = await seedEmployee("emp_a", 1, true);
    const empB = await seedEmployee("emp_b", 1, true);
    const empOtherBranch = await seedEmployee("emp_other", 2, true);
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, assigned_to, reject_reason, created_by)
       VALUES (1, 1, $1, 'B1111AA', 'REJECTED', 'NA', $2, 'Tidak bisa', 1),
              (2, 1, $1, 'B2222BB', 'PENDING', 'NA', $2, NULL, 1)`,
      [clientId, empA],
    );

    const token = await makeToken([PERMISSIONS.WO_ASSIGN], [1], "owner");
    const request = (woId: number, assignedTo: number) =>
      req(
        `/api/work-orders/${woId}/reassign`,
        {
          method: "POST",
          body: JSON.stringify({ assignedTo }),
        },
        token,
      );

    expect((await request(1, empA)).status).toBe(400);
    expect((await request(1, empOtherBranch)).status).toBe(400);
    expect((await request(2, empB)).status).toBe(409);

    const okRes = await request(1, empB);
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });

    await pg.pglite.exec(
      "INSERT INTO monthly_closings (id, branch_id, period, total_jobs, total_income, total_expense, net_profit, closed_by) VALUES (5, 1, '2026-01', 1, 0, 0, 0, 1);",
    );
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, assigned_to, closing_id, created_by)
       VALUES (3, 1, $1, 'B3333CC', 'REJECTED', 'NA', $2, 5, 1)`,
      [clientId, empA],
    );
    expect((await request(3, empB)).status).toBe(409);
  });

  it("enforces assignment permission, branch scope and the request schema", async () => {
    await pg.pglite.exec("INSERT INTO branches (id, name) VALUES (2, 'Cabang 2');");
    const clientId = await seedClient("Budi");
    const empBranch2 = await seedEmployee("emp2", 2, true);
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, assigned_to, created_by)
       VALUES (1, 2, $1, 'B9999ZZ', 'REJECTED', 'NA', $2, 1)`,
      [clientId, empBranch2],
    );

    const body = JSON.stringify({ assignedTo: empBranch2 });
    const noPermission = await makeToken([], [1], "owner");
    expect(
      (
        await req(
          "/api/work-orders/1/reassign",
          { method: "POST", body },
          noPermission,
        )
      ).status,
    ).toBe(403);

    const scoped = await makeToken([PERMISSIONS.WO_ASSIGN], [1], "owner");
    expect(
      (
        await req(
          "/api/work-orders/1/reassign",
          { method: "POST", body },
          scoped,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          "/api/work-orders/1/reassign",
          {
            method: "POST",
            body: JSON.stringify({ assignedTo: empBranch2, branchId: 1 }),
          },
          scoped,
        )
      ).status,
    ).toBe(400);
  });

  it("GET/POST/PATCH/DELETE /api/work-orders", async () => {
    const clientId = await seedClient("C");
    const assigneeId = await seedEmployee("worker", 1, true);
    const token = await makeToken();

    expect(
      (
        await req(
          "/api/work-orders?branchId=1&workStatus=PENDING&paymentStatus=NA&q=B1234&cursor=5",
          {},
          token,
        )
      ).status,
    ).toBe(200);

    const noBranchToken = await makeToken(
      [PERMISSIONS.WO_CREATE],
      [],
      "karyawan",
    );
    expect(
      (await req("/api/work-orders?branchId=1", {}, noBranchToken)).status,
    ).toBe(403);

    const basicToken = await makeToken([], [1], "karyawan");
    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              clientId,
              plateNumber: "B1234CD",
            }),
          },
          basicToken,
        )
      ).status,
    ).toBe(403);

    const createRes = await req(
      "/api/work-orders",
      {
        method: "POST",
        body: JSON.stringify({
          branchId: 1,
          clientId,
          plateNumber: "B1234CD",
          totalAmount: 100000,
          assignedTo: assigneeId,
        }),
      },
      token,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: number } };
    const woId = created.data.id;

    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              clientId,
              plateNumber: "B1234CD",
            }),
          },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/work-orders/abc",
          { method: "PATCH", body: JSON.stringify({}) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          { method: "PATCH", body: JSON.stringify({ totalAmount: 50000 }) },
          basicToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          {
            method: "PATCH",
            body: JSON.stringify({ paymentStatus: "HUTANG" }),
          },
          basicToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          basicToken,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await req(
          "/api/work-orders/999",
          { method: "PATCH", body: JSON.stringify({ workStatus: "DOING" }) },
          token,
        )
      ).status,
    ).toBe(404);

    // Move WO to DONE before payment transitions
    await pg.pglite.query(
      "UPDATE work_orders SET work_status = 'DONE', completed_at = now() WHERE id = $1",
      [woId],
    );

    // LUNAS -> insert INCOME
    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          token,
        )
      ).status,
    ).toBe(200);

    // LUNAS -> update existing INCOME
    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              paymentStatus: "LUNAS",
              totalAmount: 150000,
            }),
          },
          token,
        )
      ).status,
    ).toBe(200);

    // HUTANG -> delete INCOME
    expect(
      (
        await req(
          `/api/work-orders/${woId}`,
          {
            method: "PATCH",
            body: JSON.stringify({ paymentStatus: "HUTANG" }),
          },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/work-orders/abc", { method: "DELETE" }, token)).status,
    ).toBe(400);
    expect(
      (await req("/api/work-orders/999", { method: "DELETE" }, token)).status,
    ).toBe(404);
    expect(
      (await req(`/api/work-orders/${woId}`, { method: "DELETE" }, token))
        .status,
    ).toBe(200);
  });

  it("accept/reject /api/work-orders/:id", async () => {
    const clientId = await seedClient("C");
    const otherEmp = await seedEmployee("other_emp", 1, true);
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, assigned_to, created_by)
       VALUES (1, 1, $1, 'B1AAA', 'PENDING', 'NA', 1, 1),
              (2, 1, $1, 'B2BBB', 'PENDING', 'NA', $2, 1)`,
      [clientId, otherEmp],
    );
    const token = await makeToken();

    expect(
      (await req("/api/work-orders/1/accept", { method: "POST" }, token))
        .status,
    ).toBe(200);

    expect(
      (
        await req(
          "/api/work-orders/1/reject",
          { method: "POST", body: JSON.stringify({ reason: "tidak bisa" }) },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/work-orders/2/reject",
          { method: "POST", body: JSON.stringify({ reason: "tidak bisa" }) },
          token,
        )
      ).status,
    ).toBe(403);
  });

  it("enforces check-in gate, HUTANG default, payment proof on LUNAS, photo edit/delete, and income cleanup on WO delete", async () => {
    const clientId = await seedClient("Dina");
    const karyawanToken = await makeToken(
      [PERMISSIONS.WO_CREATE, PERMISSIONS.WO_STATUS_LUNAS],
      [1],
      "karyawan",
    );

    const makeForm = (extra: Record<string, string> = {}, withProof = false) => {
      const form = new FormData();
      form.append("branchId", "1");
      form.append("clientId", String(clientId));
      form.append("plateNumber", "B 5555 KK");
      form.append(
        "after",
        new File([new Uint8Array([1, 2, 3])], "after.jpg", {
          type: "image/jpeg",
        }),
      );
      if (withProof) {
        form.append(
          "before",
          new File([new Uint8Array([4, 5, 6])], "proof.jpg", {
            type: "image/jpeg",
          }),
        );
      }
      for (const [k, v] of Object.entries(extra)) form.append(k, v);
      return form;
    };

    // Blocked when checked out
    expect(
      (
        await req(
          "/api/work-orders",
          { method: "POST", body: makeForm() },
          karyawanToken,
        )
      ).status,
    ).toBe(403);

    // Check in, then pause -> blocked while paused
    expect(
      (await req("/api/attendances/check-in", { method: "POST" }, karyawanToken))
        .status,
    ).toBe(201);
    expect(
      (await req("/api/attendances/pause", { method: "POST" }, karyawanToken))
        .status,
    ).toBe(200);
    expect(
      (
        await req(
          "/api/work-orders",
          { method: "POST", body: makeForm() },
          karyawanToken,
        )
      ).status,
    ).toBe(403);

    // Resume -> succeeds and defaults to HUTANG even without wo-status_hutang
    expect(
      (await req("/api/attendances/pause", { method: "POST" }, karyawanToken))
        .status,
    ).toBe(200);
    const defaultHutangRes = await req(
      "/api/work-orders",
      { method: "POST", body: makeForm() },
      karyawanToken,
    );
    expect(defaultHutangRes.status).toBe(201);
    const createdWo = (
      (await defaultHutangRes.json()) as {
        data: { id: number; paymentStatus: string; workStatus: string };
      }
    ).data;
    expect(createdWo.paymentStatus).toBe("HUTANG");
    expect(createdWo.workStatus).toBe("DONE");

    // Non-wo-assign creating LUNAS without payment proof gets 400
    expect(
      (
        await req(
          "/api/work-orders",
          { method: "POST", body: makeForm({ paymentStatus: "LUNAS" }) },
          karyawanToken,
        )
      ).status,
    ).toBe(400);

    // Non-wo-assign editing DONE WO to LUNAS without proof gets 400
    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}`,
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          karyawanToken,
        )
      ).status,
    ).toBe(400);

    // Upload payment proof (allowed on DONE WO) then mark LUNAS -> succeeds
    const proofForm = new FormData();
    proofForm.append("type", "BEFORE");
    proofForm.append(
      "photo",
      new File([new Uint8Array([7, 8, 9])], "proof.jpg", {
        type: "image/jpeg",
      }),
    );
    const uploadProofRes = await req(
      `/api/work-orders/${createdWo.id}/photos`,
      { method: "POST", body: proofForm },
      karyawanToken,
    );
    expect(uploadProofRes.status).toBe(201);
    const proofPhoto = ((await uploadProofRes.json()) as { data: { id: number } })
      .data;

    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}`,
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          karyawanToken,
        )
      ).status,
    ).toBe(200);

    // Cannot delete required AFTER photo on DONE WO or required BEFORE on LUNAS for non-wo-assign
    const photosRes = await req(
      `/api/work-orders/${createdWo.id}/photos`,
      {},
      karyawanToken,
    );
    const allPhotos = (
      (await photosRes.json()) as { data: { id: number; type: string }[] }
    ).data;
    const afterPhoto = allPhotos.find((p) => p.type === "AFTER")!;
    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}/photos/${afterPhoto.id}`,
          { method: "DELETE" },
          karyawanToken,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}/photos/${proofPhoto.id}`,
          { method: "DELETE" },
          karyawanToken,
        )
      ).status,
    ).toBe(400);

    // Replacing AFTER photo on DONE WO replaces the slot cleanly
    const replaceAfterForm = new FormData();
    replaceAfterForm.append("type", "AFTER");
    replaceAfterForm.append(
      "photo",
      new File([new Uint8Array([9, 9, 9])], "after2.jpg", {
        type: "image/jpeg",
      }),
    );
    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}/photos`,
          { method: "POST", body: replaceAfterForm },
          karyawanToken,
        )
      ).status,
    ).toBe(201);
    const updatedPhotos = (
      (await (
        await req(
          `/api/work-orders/${createdWo.id}/photos`,
          {},
          karyawanToken,
        )
      ).json()) as { data: { type: string }[] }
    ).data;
    expect(updatedPhotos.filter((p) => p.type === "AFTER")).toHaveLength(1);

    // Deleting WO removes linked INCOME transaction even if income has a closing_id
    await pg.pglite.exec(
      "INSERT INTO monthly_closings (id, branch_id, period, total_jobs, total_income, total_expense, net_profit, closed_by) VALUES (9, 1, '2026-02', 1, 0, 0, 0, 1);",
    );
    await pg.pglite.query(
      "UPDATE expenses SET closing_id = 9 WHERE work_order_id = $1",
      [createdWo.id],
    );
    const adminToken = await makeToken();
    expect(
      (
        await req(
          `/api/work-orders/${createdWo.id}`,
          { method: "DELETE" },
          adminToken,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM expenses WHERE work_order_id = $1",
          [createdWo.id],
        )
      ).rows[0].n,
    ).toBe(0);
  });

  it("enforces wo-bulk_payment on bulk-payment while allowing receivables bulk-hutang with wo-status_hutang", async () => {
    const clientId = await seedClient("Eko");
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, total_amount, created_by)
       VALUES (11, 1, $1, 'B 1111 XX', 'DONE', 'NA', 100000, 1)`,
      [clientId],
    );

    const noBulkPermToken = await makeToken(
      [PERMISSIONS.EXP_VIEW_ALL, PERMISSIONS.WO_STATUS_HUTANG, PERMISSIONS.WO_STATUS_LUNAS],
      [1],
      "owner",
    );
    expect(
      (
        await req(
          "/api/work-orders/bulk-payment",
          {
            method: "PATCH",
            body: JSON.stringify({ ids: [11], paymentStatus: "LUNAS" }),
          },
          noBulkPermToken,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await req(
          "/api/work-orders/receivables/bulk-hutang",
          { method: "POST", body: JSON.stringify({ ids: [11] }) },
          noBulkPermToken,
        )
      ).status,
    ).toBe(200);
  });

  it("bulk deletes valid NA and HUTANG receivables including closed periods while rejecting paid or unauthorized items", async () => {
    const clientId = await seedClient("Fajar");
    await pg.pglite.query(
      `INSERT INTO monthly_closings (id, branch_id, period, total_income, total_expense, net_profit, closed_by)
       VALUES (50, 1, '2026-10', 0, 0, 0, 1)`,
    );
    await pg.pglite.query(
      `INSERT INTO work_orders (id, branch_id, client_id, plate_number, work_status, payment_status, closing_id, total_amount, created_by)
       VALUES
         (21, 1, $1, 'B 2101 AA', 'DONE', 'NA', NULL, 100000, 1),
         (22, 1, $1, 'B 2202 BB', 'DONE', 'HUTANG', NULL, 150000, 1),
         (23, 1, $1, 'B 2303 CC', 'DONE', 'HUTANG', 50, 200000, 1),
         (24, 1, $1, 'B 2404 DD', 'DONE', 'LUNAS', NULL, 250000, 1)`,
      [clientId],
    );
    await pg.pglite.query(
      `INSERT INTO closing_work_order_snapshots (work_order_id, closing_id, client_id, client_name, plate_number, amount, payment_status)
       VALUES (23, 50, $1, 'Fajar', 'B 2303 CC', 200000, 'HUTANG')`,
      [clientId],
    );

    const noDeleteToken = await makeToken(
      [PERMISSIONS.EXP_VIEW_ALL, PERMISSIONS.WO_STATUS_LUNAS],
      [1],
      "owner",
    );
    expect(
      (
        await req(
          "/api/work-orders/receivables/bulk-delete",
          { method: "POST", body: JSON.stringify({ ids: [21] }) },
          noDeleteToken,
        )
      ).status,
    ).toBe(403);

    const deleteToken = await makeToken(
      [PERMISSIONS.EXP_VIEW_ALL, PERMISSIONS.WO_DELETE],
      [1],
      "owner",
    );

    // Rejects when any selected item is already LUNAS (atomic: 21 remains intact).
    expect(
      (
        await req(
          "/api/work-orders/receivables/bulk-delete",
          { method: "POST", body: JSON.stringify({ ids: [21, 24] }) },
          deleteToken,
        )
      ).status,
    ).toBe(409);

    // Succeeds for open NA/HUTANG and closed-period HUTANG receivables, cleaning up closing snapshots.
    const okRes = await req(
      "/api/work-orders/receivables/bulk-delete",
      { method: "POST", body: JSON.stringify({ ids: [21, 22, 23] }) },
      deleteToken,
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ deleted: 3 });

    const remaining = await pg.pglite.query<{ id: number }>(
      `SELECT id FROM work_orders WHERE id IN (21, 22, 23, 24) ORDER BY id`,
    );
    expect(remaining.rows.map((r) => r.id)).toEqual([24]);

    const remainingSnapshots = await pg.pglite.query<{ work_order_id: number }>(
      `SELECT work_order_id FROM closing_work_order_snapshots WHERE work_order_id = 23`,
    );
    expect(remainingSnapshots.rows).toEqual([]);

    const audits = await pg.pglite.query<{ entity_id: number; action: string }>(
      `SELECT entity_id, action FROM audit_logs WHERE entity = 'work_orders' AND entity_id IN (21, 22, 23) ORDER BY entity_id`,
    );
    expect(audits.rows).toEqual([
      { entity_id: 21, action: "DELETE" },
      { entity_id: 22, action: "DELETE" },
      { entity_id: 23, action: "DELETE" },
    ]);
  });

  it("allows adding, replacing, and deleting expense receipt until closed", async () => {
    const token = await makeToken([PERMISSIONS.EXP_CREATE], [1], "owner");
    const createExpRes = await req(
      "/api/expenses",
      {
        method: "POST",
        body: JSON.stringify({ branchId: 1, title: "Beli baut", amount: 15000 }),
      },
      token,
    );
    const expId = ((await createExpRes.json()) as { data: { id: number } }).data
      .id;

    const form1 = new FormData();
    form1.append(
      "photo",
      new File([new Uint8Array([1, 2])], "r1.jpg", { type: "image/jpeg" }),
    );
    expect(
      (
        await req(
          `/api/expenses/${expId}/receipt`,
          { method: "POST", body: form1 },
          token,
        )
      ).status,
    ).toBe(201);

    const form2 = new FormData();
    form2.append(
      "photo",
      new File([new Uint8Array([3, 4])], "r2.jpg", { type: "image/jpeg" }),
    );
    expect(
      (
        await req(
          `/api/expenses/${expId}/receipt`,
          { method: "POST", body: form2 },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (await req(`/api/expenses/${expId}/receipt`, { method: "DELETE" }, token))
        .status,
    ).toBe(200);
    expect(
      (
        await pg.pglite.query<{ receipt_key: string | null }>(
          "SELECT receipt_key FROM expenses WHERE id = $1",
          [expId],
        )
      ).rows[0].receipt_key,
    ).toBeNull();
  });
});

describe("Expenses Routes", () => {
  it("GET/POST /api/expenses & GET /api/expenses/profit", async () => {
    const token = await makeToken();

    await pg.pglite.exec(`
      INSERT INTO expenses (branch_id, type, title, amount, created_by) VALUES
        (1, 'INCOME', 'Servis WO', 200000, 1),
        (1, 'EXPENSE', 'Konsumsi', 25000, 1);
    `);

    expect(
      (await req("/api/expenses?branchId=1&type=EXPENSE&cursor=5", {}, token))
        .status,
    ).toBe(200);

    const noBranchToken = await makeToken(
      [PERMISSIONS.REPORT_VIEW_PROFIT],
      [],
      "owner",
    );
    expect((await req("/api/expenses", {}, noBranchToken)).status).toBe(403);
    expect((await req("/api/expenses/profit", {}, noBranchToken)).status).toBe(
      200,
    );
    expect(
      (await req("/api/expenses/profit?branchId=1", {}, noBranchToken)).status,
    ).toBe(403);

    expect(
      (
        await req(
          "/api/expenses",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              title: "Beli Oli",
              amount: 25000,
            }),
          },
          token,
        )
      ).status,
    ).toBe(201);

    const profitRes = await req("/api/expenses/profit?branchId=1", {}, token);
    expect(profitRes.status).toBe(200);
    expect(await profitRes.json()).toEqual({
      data: { totalIncome: 200000, totalExpense: 50000, netProfit: 150000 },
    });
  });

  it("enforces transaction permission, branch scope and valid date ranges", async () => {
    const noAccess = await makeToken([], [1], "karyawan");
    expect((await req("/api/expenses", {}, noAccess)).status).toBe(403);
    expect(
      (await req("/api/expenses/cash-flow/current", {}, noAccess)).status,
    ).toBe(403);
    const scoped = await makeToken(
      [PERMISSIONS.EXP_CREATE, PERMISSIONS.EXP_VIEW_ALL],
      [1],
      "owner",
    );
    expect(
      (
        await req(
          "/api/expenses",
          {
            method: "POST",
            body: JSON.stringify({ branchId: 2, title: "X", amount: 100 }),
          },
          scoped,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          "/api/expenses?startDate=2026-11-30&endDate=2026-11-01",
          {},
          scoped,
        )
      ).status,
    ).toBe(400);
  });

  it("supports GET/PATCH/DELETE /api/expenses/:id with RBAC, branch scope, audit logs, and WO/closing guards", async () => {
    await pg.pglite.exec("INSERT INTO branches (id, name) VALUES (2, 'Cabang 2');");
    const adminToken = await makeToken();
    const viewOnlyToken = await makeToken([PERMISSIONS.EXP_VIEW_ALL], [1], "owner");
    const createScopedToken = await makeToken(
      [PERMISSIONS.EXP_CREATE, PERMISSIONS.EXP_VIEW_ALL],
      [1],
      "owner",
    );
    const noExpToken = await makeToken([PERMISSIONS.WO_VIEW_ALL], [1], "karyawan");

    const createExp = await req(
      "/api/expenses",
      {
        method: "POST",
        body: JSON.stringify({
          branchId: 1,
          type: "EXPENSE",
          title: "Beli Solder",
          amount: 75000,
          category: "Operasional",
          notes: "Nota awal",
          transactionDate: "2026-11-10",
        }),
      },
      adminToken,
    );
    expect(createExp.status).toBe(201);
    const expId = ((await createExp.json()) as { data: { id: number } }).data.id;

    const createInc = await req(
      "/api/expenses",
      {
        method: "POST",
        body: JSON.stringify({
          branchId: 1,
          type: "INCOME",
          title: "Jual Limbah",
          amount: 50000,
          transactionDate: "2026-11-10",
        }),
      },
      adminToken,
    );
    expect(createInc.status).toBe(201);
    const incId = ((await createInc.json()) as { data: { id: number } }).data.id;

    const otherBranchExp = (
      await pg.pglite.query<{ id: number }>(
        `INSERT INTO expenses (branch_id, created_by, type, title, amount, transaction_date)
         VALUES (2, 1, 'EXPENSE', 'Cabang lain', 10000, '2026-11-10') RETURNING id`,
      )
    ).rows[0].id;

    // GET /:id validation & permissions
    expect((await req("/api/expenses/abc", {}, adminToken)).status).toBe(400);
    expect((await req("/api/expenses/9999", {}, adminToken)).status).toBe(404);
    expect((await req(`/api/expenses/${expId}`, {}, noExpToken)).status).toBe(403);
    expect(
      (await req(`/api/expenses/${otherBranchExp}`, {}, createScopedToken)).status,
    ).toBe(403);

    const detailRes = await req(`/api/expenses/${expId}`, {}, viewOnlyToken);
    expect(detailRes.status).toBe(200);
    expect(await detailRes.json()).toMatchObject({
      data: {
        id: expId,
        branchId: 1,
        branchName: "Cabang Pusat",
        createdByName: "Super Admin",
        type: "EXPENSE",
        title: "Beli Solder",
        amount: 75000,
        category: "Operasional",
        notes: "Nota awal",
        transactionDate: "2026-11-10",
      },
    });

    // PATCH /:id validation & guards
    expect(
      (
        await req(
          `/api/expenses/${expId}`,
          { method: "PATCH", body: JSON.stringify({ title: "X" }) },
          viewOnlyToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/expenses/${expId}`,
          { method: "PATCH", body: JSON.stringify({}) },
          adminToken,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/expenses/9999",
          { method: "PATCH", body: JSON.stringify({ title: "X" }) },
          adminToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await req(
          `/api/expenses/${otherBranchExp}`,
          { method: "PATCH", body: JSON.stringify({ title: "X" }) },
          createScopedToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/expenses/${expId}`,
          { method: "PATCH", body: JSON.stringify({ branchId: 2 }) },
          createScopedToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/expenses/${expId}`,
          { method: "PATCH", body: JSON.stringify({ branchId: 999 }) },
          adminToken,
        )
      ).status,
    ).toBe(404);

    // Successful PATCH on EXPENSE and INCOME
    const patchExpRes = await req(
      `/api/expenses/${expId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          branchId: 2,
          title: "Beli Solder Baru",
          amount: 90000,
          category: "Sparepart",
          notes: "  Nota revisi  ",
          transactionDate: "2026-11-11",
        }),
      },
      adminToken,
    );
    expect(patchExpRes.status).toBe(200);
    expect(await patchExpRes.json()).toMatchObject({
      data: {
        id: expId,
        branchId: 2,
        branchName: "Cabang 2",
        title: "Beli Solder Baru",
        amount: 90000,
        category: "Sparepart",
        notes: "Nota revisi",
        transactionDate: "2026-11-11",
      },
    });

    // INCOME keeps category null even if category sent
    const patchIncRes = await req(
      `/api/expenses/${incId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: "Jual Limbah Besi",
          amount: 65000,
          category: "ShouldIgnore",
        }),
      },
      adminToken,
    );
    expect(patchIncRes.status).toBe(200);
    expect(await patchIncRes.json()).toMatchObject({
      data: {
        id: incId,
        type: "INCOME",
        title: "Jual Limbah Besi",
        amount: 65000,
        category: null,
      },
    });

    // Audit log recorded with before/after
    const updateLogs = (
      await pg.pglite.query<{ action: string; payload: string }>(
        "SELECT action, payload FROM audit_logs WHERE entity = 'expenses' AND entity_id = $1 AND action = 'UPDATE'",
        [expId],
      )
    ).rows;
    expect(updateLogs).toHaveLength(1);
    expect(JSON.parse(updateLogs[0].payload)).toMatchObject({
      before: { branchId: 1, title: "Beli Solder", amount: 75000 },
      after: { branchId: 2, title: "Beli Solder Baru", amount: 90000 },
    });

    // WO-linked row cannot be edited or deleted directly
    const clientId = await seedClient("WO Client");
    const woId = (
      await pg.pglite.query<{ id: number }>(
        `INSERT INTO work_orders (branch_id, client_id, created_by, plate_number, work_status, payment_status, total_amount)
         VALUES (1, $1, 1, 'B 123 WO', 'DONE', 'LUNAS', 200000) RETURNING id`,
        [clientId],
      )
    ).rows[0].id;
    const woExpId = (
      await pg.pglite.query<{ id: number }>(
        `INSERT INTO expenses (branch_id, created_by, work_order_id, type, title, amount, transaction_date)
         VALUES (1, 1, $1, 'INCOME', 'Pembayaran WO', 200000, '2026-11-10') RETURNING id`,
        [woId],
      )
    ).rows[0].id;
    expect(
      (
        await req(
          `/api/expenses/${woExpId}`,
          { method: "PATCH", body: JSON.stringify({ amount: 100 }) },
          adminToken,
        )
      ).status,
    ).toBe(409);
    expect(
      (await req(`/api/expenses/${woExpId}`, { method: "DELETE" }, adminToken))
        .status,
    ).toBe(409);

    // Closed month guard (moving into closed month & editing/deleting closed item)
    await pg.pglite.exec(
      "INSERT INTO monthly_closings (id, branch_id, period, total_jobs, total_income, total_expense, net_profit, closed_by) VALUES (77, 1, '2026-10', 0, 0, 0, 0, 1);",
    );
    expect(
      (
        await req(
          `/api/expenses/${incId}`,
          { method: "PATCH", body: JSON.stringify({ transactionDate: "2026-10-15" }) },
          adminToken,
        )
      ).status,
    ).toBe(409);

    const closedExpId = (
      await pg.pglite.query<{ id: number }>(
        `INSERT INTO expenses (branch_id, created_by, closing_id, type, title, amount, transaction_date)
         VALUES (1, 1, 77, 'EXPENSE', 'Terkunci', 30000, '2026-10-15') RETURNING id`,
      )
    ).rows[0].id;
    expect(
      (
        await req(
          `/api/expenses/${closedExpId}`,
          { method: "PATCH", body: JSON.stringify({ title: "Ubah" }) },
          adminToken,
        )
      ).status,
    ).toBe(409);
    expect(
      (await req(`/api/expenses/${closedExpId}`, { method: "DELETE" }, adminToken))
        .status,
    ).toBe(409);

    // DELETE /:id guards & success
    expect(
      (await req(`/api/expenses/${incId}`, { method: "DELETE" }, viewOnlyToken))
        .status,
    ).toBe(403);
    expect(
      (
        await req(
          `/api/expenses/${otherBranchExp}`,
          { method: "DELETE" },
          createScopedToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (await req("/api/expenses/9999", { method: "DELETE" }, adminToken)).status,
    ).toBe(404);

    expect(
      (await req(`/api/expenses/${incId}`, { method: "DELETE" }, adminToken))
        .status,
    ).toBe(200);
    expect(
      (await req(`/api/expenses/${expId}`, { method: "DELETE" }, adminToken))
        .status,
    ).toBe(200);
    expect(
      (await req(`/api/expenses/${incId}`, {}, adminToken)).status,
    ).toBe(404);
    expect(
      (
        await pg.pglite.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM audit_logs WHERE entity = 'expenses' AND entity_id = $1 AND action = 'DELETE'",
          [expId],
        )
      ).rows[0].n,
    ).toBe(1);
  });
});

describe("Negative Validation (Zod 400)", () => {
  it("returns 400 on invalid JSON payloads", async () => {
    const token = await makeToken();

    expect(
      (
        await req("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: "" }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/branches",
          { method: "POST", body: JSON.stringify({ name: "" }) },
          token,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/clients",
          { method: "POST", body: JSON.stringify({}) },
          token,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/users",
          {
            method: "POST",
            body: JSON.stringify({ username: "a", password: "123" }),
          },
          token,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/settings/keys",
          {
            method: "POST",
            body: JSON.stringify({ key: "", type: "invalid" }),
          },
          token,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({ branchId: -1, plateNumber: "" }),
          },
          token,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/api/expenses",
          {
            method: "POST",
            body: JSON.stringify({ branchId: 1, title: "X", amount: -100 }),
          },
          token,
        )
      ).status,
    ).toBe(400);
  });
});

describe("Audit Logs Routes", () => {
  it("GET /api/audit-logs", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);
    await pg.pglite.exec(
      "INSERT INTO audit_logs (user_id, action, entity, entity_id) VALUES (1, 'CREATE', 'work_orders', 1);",
    );
    const res = await req(
      "/api/audit-logs?startDate=2026-01-01&endDate=2026-12-31&cursor=5",
      {},
      token,
    );
    expect(res.status).toBe(200);
  });
});

describe("Attendances, Locations & Closings Routes", () => {
  it("POST /api/attendances/check-in, pause, check-out & GET /me", async () => {
    const token = await makeToken();

    expect((await req("/api/attendances/me", {}, token)).status).toBe(200);

    expect(
      (
        await req(
          "/api/attendances/check-in",
          { method: "POST", body: JSON.stringify({ branchId: 1 }) },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/attendances/check-in",
          { method: "POST", body: JSON.stringify({ branchId: 1 }) },
          token,
        )
      ).status,
    ).toBe(409);

    expect(
      (await req("/api/attendances/pause", { method: "POST" }, token)).status,
    ).toBe(200);

    expect(
      (await req("/api/attendances/check-out", { method: "POST" }, token))
        .status,
    ).toBe(200);
  });

  it("POST & GET /api/locations", async () => {
    const token = await makeToken();

    expect(
      (
        await req(
          "/api/locations",
          {
            method: "POST",
            body: JSON.stringify({ lat: "-6.2", lng: "106.8" }),
          },
          token,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await req(
          "/api/attendances/check-in",
          { method: "POST", body: JSON.stringify({ branchId: 1 }) },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/locations",
          {
            method: "POST",
            body: JSON.stringify({ lat: "-6.2", lng: "106.8" }),
          },
          token,
        )
      ).status,
    ).toBe(201);

    expect((await req("/api/locations?branchId=1", {}, token)).status).toBe(
      200,
    );
  });

  it("lists closings and rejects manual closing", async () => {
    const token = await makeToken([
      PERMISSIONS.REPORT_VIEW_PROFIT,
      PERMISSIONS.BRANCH_VIEW_ALL,
    ]);

    expect((await req("/api/closings?branchId=1", {}, token)).status).toBe(200);

    expect(
      (
        await req(
          "/api/closings",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              period: "2020-01",
              expected: {
                totalJobs: 2,
                totalIncome: 300000,
                totalExpense: 100000,
              },
            }),
          },
          token,
        )
      ).status,
    ).toBe(404);
  });
});
