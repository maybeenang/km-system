import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { PERMISSIONS } from "@bengkel/shared";

const mockQueue: unknown[] = [];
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

function createChain(result: unknown) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    groupBy: () => chain,
    limit: () => chain,
    values: () => chain,
    set: () => chain,
    returning: () => Promise.resolve(result),
    then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

const mockDb = {
  select: (fields?: Record<string, unknown>) =>
    fields &&
    Object.keys(fields).length === 2 &&
    "isActive" in fields &&
    "tokenVersion" in fields
      ? createChain([{ isActive: true, tokenVersion: 0 }])
      : createChain(mockQueue.shift() ?? []),
  insert: () => createChain(mockQueue.shift() ?? []),
  update: () => createChain(mockQueue.shift() ?? []),
  delete: () => createChain(mockQueue.shift() ?? []),
  all: async () => mockQueue.shift() ?? [],
  batch: async (statements: PromiseLike<unknown>[]) => Promise.all(statements),
};

vi.mock("drizzle-orm/d1", () => ({
  drizzle: () => mockDb,
}));

import { app } from "../index";

const ENV = {
  JWT_SECRET: "test-secret-key-for-vitest",
  DB: {
    prepare: (query: string) => ({
      bind: () => ({
        query,
        first: async () => {
          if (query.includes("INSERT INTO password_recovery_rate_limits"))
            return { key: "test" };
          if (query.includes("auth_sessions")) return { id: "test-session" };
          const result = mockQueue.shift();
          return Array.isArray(result) ? (result[0] ?? null) : (result ?? null);
        },
        run: async () => ({}),
      }),
    }),
    batch: async (statements: { query?: string }[]) => {
      const userMutation = /^(INSERT INTO users|UPDATE users SET)/.test(
        statements[0]?.query ?? "",
      );
      if (userMutation)
        return statements.map(() => ({ results: mockQueue.shift() ?? [] }));
      return statements.map((_, index) => ({
        results: index === 1 ? [{ id: 2 }] : [],
      }));
    },
  } as unknown as D1Database,
};

async function makeToken(
  permissions: string[] = Object.values(PERMISSIONS),
  branchIds = [1],
  roleName = "super-admin",
) {
  const secret = new TextEncoder().encode(ENV.JWT_SECRET);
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
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.request(path, { ...init, headers }, ENV);
}

beforeEach(() => {
  mockQueue.length = 0;
});

describe("Health", () => {
  it("GET /api/health", async () => {
    mockQueue.push([{ id: 1 }, { id: 2 }]);
    const res = await req("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      service: "@bengkel/api",
      permissionsCount: 2,
    });
  });
});

describe("Auth Routes", () => {
  it("POST /api/auth/login - success", async () => {
    const hash = bcrypt.hashSync("password123", 1);
    mockQueue.push(
      [{ id: 1, passwordHash: hash, isActive: true }],
      [
        {
          id: 1,
          name: "Super Admin",
          username: "superadmin",
          phone: "0812",
          tokenVersion: 0,
          roleId: 1,
          roleName: "super-admin",
          isActive: true,
        },
      ],
      [{ slug: "wo-create" }],
      [{ slug: "cms-manage_access" }],
      [{ branchId: 1 }],
    );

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

    // Test POST /api/auth/refresh via Cookie
    mockQueue.push(
      [
        {
          id: 1,
          name: "Super Admin",
          username: "superadmin",
          phone: "0812",
          tokenVersion: 0,
          roleId: 1,
          roleName: "super-admin",
          isActive: true,
        },
      ],
      [{ slug: "wo-create" }],
      [{ slug: "cms-manage_access" }],
      [{ branchId: 1 }],
    );
    const refreshRes = await req("/api/auth/refresh", {
      method: "POST",
      headers: { Cookie: `refresh_token=${cookieMatch![1]}` },
    });
    expect(refreshRes.status).toBe(200);

    // Invalid refresh token -> 401
    expect(
      (
        await req("/api/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken: "invalid.token" }),
        })
      ).status,
    ).toBe(401);

    // Logout clears cookie
    const logoutRes = await req("/api/auth/logout", { method: "POST" });
    expect(logoutRes.status).toBe(200);
  });

  it("POST /api/auth/login - inactive user returns 401", async () => {
    mockQueue.push([{ id: 1, isActive: false, passwordHash: "x" }]);
    const res = await req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "x", password: "y" }),
    });
    expect(res.status).toBe(401);
  });

  it("POST /api/auth/login - wrong password returns 401", async () => {
    const hash = bcrypt.hashSync("correct", 1);
    mockQueue.push([{ id: 1, isActive: true, passwordHash: hash }]);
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
    mockQueue.push([{ id: 1, name: "Pusat" }]);
    const res = await req("/api/branches?cursor=10&limit=10", {}, token);
    expect(res.status).toBe(200);
  });

  it("GET /api/branches - scoped empty branchIds", async () => {
    const token = await makeToken([], []);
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
    mockQueue.push([{ id: 1, name: "Pusat" }]);
    const res = await req("/api/branches", {}, token);
    expect(res.status).toBe(200);
  });

  it("POST/PATCH/DELETE /api/branches", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    mockQueue.push([{ id: 2, name: "Selatan" }]);
    const createRes = await req(
      "/api/branches",
      { method: "POST", body: JSON.stringify({ name: "Selatan" }) },
      token,
    );
    expect(createRes.status).toBe(201);

    expect(
      (
        await req(
          "/api/branches/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);

    mockQueue.push([]);
    expect(
      (
        await req(
          "/api/branches/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);

    mockQueue.push([{ id: 2, name: "Barat" }]);
    expect(
      (
        await req(
          "/api/branches/2",
          { method: "PATCH", body: JSON.stringify({ name: "Barat" }) },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/branches/abc", { method: "DELETE" }, token)).status,
    ).toBe(400);

    mockQueue.push([]);
    expect(
      (await req("/api/branches/99", { method: "DELETE" }, token)).status,
    ).toBe(404);

    mockQueue.push([{ id: 2 }]);
    expect(
      (await req("/api/branches/2", { method: "DELETE" }, token)).status,
    ).toBe(200);
  });
});

describe("Clients Routes", () => {
  it("rejects client edits without assignment or access management permission", async () => {
    const token = await makeToken([], [1], "karyawan");
    const response = await req(
      "/api/clients/1",
      {
        method: "PATCH",
        body: JSON.stringify({ name: "Changed" }),
      },
      token,
    );
    expect(response.status).toBe(403);
  });

  it("GET/POST/PATCH/DELETE /api/clients", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    mockQueue.push([{ id: 1, name: "Budi" }]);
    expect((await req("/api/clients?q=Budi&cursor=5", {}, token)).status).toBe(
      200,
    );

    mockQueue.push([{ id: 1, name: "Budi" }]);
    expect((await req("/api/clients", {}, token)).status).toBe(200);

    mockQueue.push([{ id: 2, name: "Andi" }]);
    expect(
      (
        await req(
          "/api/clients",
          { method: "POST", body: JSON.stringify({ name: "Andi" }) },
          token,
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/clients/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);
    mockQueue.push([]);
    expect(
      (
        await req(
          "/api/clients/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);
    mockQueue.push([{ id: 2, name: "Andi2" }]);
    expect(
      (
        await req(
          "/api/clients/2",
          { method: "PATCH", body: JSON.stringify({ name: "Andi2" }) },
          token,
        )
      ).status,
    ).toBe(200);

    expect(
      (await req("/api/clients/abc", { method: "DELETE" }, token)).status,
    ).toBe(400);
    mockQueue.push([], []);
    expect(
      (await req("/api/clients/99", { method: "DELETE" }, token)).status,
    ).toBe(404);
    mockQueue.push([], [{ id: 2 }]);
    expect(
      (await req("/api/clients/2", { method: "DELETE" }, token)).status,
    ).toBe(200);
  });
});

describe("RBAC Routes", () => {
  it("GET roles, permissions, PUT role permissions", async () => {
    const token = await makeToken([PERMISSIONS.CMS_MANAGE_ACCESS]);

    mockQueue.push(
      [{ id: 1, name: "super-admin" }],
      [{ roleId: 1, permissionId: 1 }],
    );
    expect((await req("/api/rbac/roles", {}, token)).status).toBe(200);

    mockQueue.push([{ id: 1, slug: "wo-create" }]);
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

    mockQueue.push([]);
    expect(
      (
        await req(
          "/api/rbac/roles/99/permissions",
          { method: "PUT", body: JSON.stringify({ permissionIds: [1] }) },
          token,
        )
      ).status,
    ).toBe(404);

    mockQueue.push([{ id: 1 }], [], []);
    expect(
      (
        await req(
          "/api/rbac/roles/1/permissions",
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

    mockQueue.push([], [{ id: 4, name: "supervisor", description: null }], []);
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

    mockQueue.push(
      [
        {
          id: 1,
          name: "SA",
          username: "superadmin",
          roleId: 1,
          roleName: "super-admin",
        },
      ],
      [{ userId: 1, branchId: 1 }],
      [{ userId: 1, permissionId: 1 }],
    );
    expect((await req("/api/users?cursor=10", {}, token)).status).toBe(200);

    mockQueue.push([{ id: 1 }]);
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

    mockQueue.push([], [{ id: 2, name: "Andi", username: "andi" }], [], []);
    expect(
      (
        await req(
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
        )
      ).status,
    ).toBe(201);

    expect(
      (
        await req(
          "/api/users/abc",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(400);

    mockQueue.push([]);
    expect(
      (
        await req(
          "/api/users/99",
          { method: "PATCH", body: JSON.stringify({ name: "X" }) },
          token,
        )
      ).status,
    ).toBe(404);

    mockQueue.push(
      [{ username: "andi" }],
      [{ id: 2, name: "Andi2" }],
      [],
      [],
      [],
      [],
    );
    expect(
      (
        await req(
          "/api/users/2",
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

    mockQueue.push([]);
    expect((await req("/api/settings?branchId=1&group=none", {}, token)).status).toBe(200);

    mockQueue.push(
      [
        {
          id: 1,
          key: "k1",
          label: "K1",
          type: "json",
          group: "wo",
          defaultValue: "[]",
        },
        {
          id: 2,
          key: "k2",
          label: "K2",
          type: "boolean",
          group: "wo",
          defaultValue: "true",
        },
        {
          id: 3,
          key: "k3",
          label: "K3",
          type: "number",
          group: "wo",
          defaultValue: "10",
        },
      ],
      [{ settingKeyId: 1, branchId: 1, value: "[1,2]" }],
    );
    expect(
      (await req("/api/settings?branchId=1&keys=k1,k2,k3", {}, token)).status,
    ).toBe(200);

    mockQueue.push([]);
    expect((await req("/api/settings/missing?branchId=1", {}, token)).status).toBe(404);

    mockQueue.push(
      [
        {
          id: 1,
          key: "k1",
          label: "K1",
          type: "json",
          group: "wo",
          defaultValue: "[]",
        },
      ],
      [],
    );
    expect((await req("/api/settings/k1?branchId=1", {}, token)).status).toBe(
      200,
    );

    mockQueue.push([{ id: 1 }]);
    expect(
      (
        await req(
          "/api/settings/keys",
          { method: "POST", body: JSON.stringify({ key: "k1", label: "K1" }) },
          token,
        )
      ).status,
    ).toBe(409);

    mockQueue.push([], [{ id: 4, key: "k4" }]);
    expect(
      (
        await req(
          "/api/settings/keys",
          { method: "POST", body: JSON.stringify({ key: "k4", label: "K4" }) },
          token,
        )
      ).status,
    ).toBe(201);

    mockQueue.push([]);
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

    mockQueue.push([{ id: 1 }], [{ id: 10 }], [{ id: 10, value: "updated" }]);
    expect(
      (
        await req(
          "/api/settings/values",
          {
            method: "PUT",
            body: JSON.stringify({ key: "k1", branchId: 1, value: "updated" }),
          },
          token,
        )
      ).status,
    ).toBe(200);

    mockQueue.push([{ id: 1 }], [], [{ id: 11, value: "created" }]);
    expect(
      (
        await req(
          "/api/settings/values",
          {
            method: "PUT",
            body: JSON.stringify({ key: "k1", value: "created" }),
          },
          token,
        )
      ).status,
    ).toBe(201);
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
    const token = await makeToken([PERMISSIONS.WO_ASSIGN], [1], "owner");
    const rejected = {
      id: 1,
      branchId: 1,
      assignedTo: 2,
      closingId: null,
      workStatus: "REJECTED",
      rejectReason: "Tidak bisa",
    };
    const request = (assignedTo: number) =>
      req(
        "/api/work-orders/1/reassign",
        {
          method: "POST",
          body: JSON.stringify({ assignedTo }),
        },
        token,
      );

    mockQueue.push([rejected], [{ id: 3 }], [{ id: 1 }], []);
    expect(await (await request(3)).json()).toEqual({ ok: true });

    mockQueue.push([rejected]);
    expect((await request(2)).status).toBe(400);
    mockQueue.push([rejected], []);
    expect((await request(3)).status).toBe(400);
    mockQueue.push([{ ...rejected, workStatus: "PENDING" }]);
    expect((await request(3)).status).toBe(409);
    mockQueue.push([{ ...rejected, closingId: 5 }]);
    expect((await request(3)).status).toBe(409);
    mockQueue.push([rejected], [{ id: 3 }], []);
    expect((await request(3)).status).toBe(409);
  });

  it("enforces assignment permission, branch scope and the request schema", async () => {
    const rejected = {
      id: 1,
      branchId: 2,
      assignedTo: 2,
      closingId: null,
      workStatus: "REJECTED",
    };
    const body = JSON.stringify({ assignedTo: 3 });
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
    mockQueue.push([rejected]);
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
            body: JSON.stringify({ assignedTo: 3, branchId: 1 }),
          },
          scoped,
        )
      ).status,
    ).toBe(400);
  });

  it("GET/POST/PATCH/DELETE /api/work-orders", async () => {
    const token = await makeToken();

    // GET list: joined rows + photo counts
    mockQueue.push(
      [
        {
          wo: { id: 1, plateNumber: "B1234CD" },
          clientName: "C",
          showroomName: null,
          assignedToName: "A",
        },
      ],
      [],
    );
    expect(
      (
        await req(
          "/api/work-orders?branchId=1&workStatus=ASSIGNED&paymentStatus=NA&q=B1234&cursor=5",
          {},
          token,
        )
      ).status,
    ).toBe(200);

    const noBranchToken = await makeToken([PERMISSIONS.WO_CREATE], [], "karyawan");
    expect((await req("/api/work-orders?branchId=1", {}, noBranchToken)).status).toBe(403);

    // POST without wo-create -> 403
    const basicToken = await makeToken([], [1], "karyawan");
    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              clientId: 1,
              plateNumber: "B1234CD",
            }),
          },
          basicToken,
        )
      ).status,
    ).toBe(403);

    // POST assign to other user -> PENDING (requires base_price lookup: 2 selects)
    mockQueue.push(
      [{ id: 1, defaultValue: "150000" }],
      [],
      [{ id: 1, workStatus: "PENDING" }],
      [],
    );
    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              clientId: 1,
              plateNumber: "B1234CD",
              totalAmount: 100000,
              assignedTo: 2,
            }),
          },
          token,
        )
      ).status,
    ).toBe(201);

    // POST self-report without after photo -> 400 (no DB access needed)
    expect(
      (
        await req(
          "/api/work-orders",
          {
            method: "POST",
            body: JSON.stringify({
              branchId: 1,
              clientId: 1,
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
          "/api/work-orders/1",
          { method: "PATCH", body: JSON.stringify({ totalAmount: 50000 }) },
          basicToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await req(
          "/api/work-orders/1",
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
          "/api/work-orders/1",
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          basicToken,
        )
      ).status,
    ).toBe(403);

    mockQueue.push([]);
    expect(
      (
        await req(
          "/api/work-orders/99",
          { method: "PATCH", body: JSON.stringify({ workStatus: "DOING" }) },
          token,
        )
      ).status,
    ).toBe(404);

    // LUNAS -> insert INCOME
    mockQueue.push(
      [
        {
          branchId: 1,
          closingId: null,
          workStatus: "DONE",
          paymentStatus: "HUTANG",
          assignedTo: 1,
          createdBy: 1,
        },
      ],
      [{ completedAt: null }],
      [{ id: 1, branchId: 1, plateNumber: "B1234CD", totalAmount: 100000 }],
    );
    expect(
      (
        await req(
          "/api/work-orders/1",
          { method: "PATCH", body: JSON.stringify({ paymentStatus: "LUNAS" }) },
          token,
        )
      ).status,
    ).toBe(200);

    // LUNAS -> update existing INCOME
    mockQueue.push(
      [
        {
          branchId: 1,
          closingId: null,
          workStatus: "DONE",
          paymentStatus: "LUNAS",
          assignedTo: 1,
          createdBy: 1,
        },
      ],
      [{ completedAt: null }],
      [{ id: 1, branchId: 1, plateNumber: "B1234CD", totalAmount: 150000 }],
    );
    expect(
      (
        await req(
          "/api/work-orders/1",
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
    mockQueue.push(
      [
        {
          branchId: 1,
          closingId: null,
          workStatus: "DONE",
          paymentStatus: "LUNAS",
          assignedTo: 1,
          createdBy: 1,
        },
      ],
      [{ completedAt: null }],
      [{ id: 1, branchId: 1, plateNumber: "B1234CD", totalAmount: 150000 }],
    );
    expect(
      (
        await req(
          "/api/work-orders/1",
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
    mockQueue.push([]);
    expect(
      (await req("/api/work-orders/99", { method: "DELETE" }, token)).status,
    ).toBe(404);
    mockQueue.push([{ branchId: 1, closingId: null }], [], [{ id: 1 }], []);
    expect(
      (await req("/api/work-orders/1", { method: "DELETE" }, token)).status,
    ).toBe(200);
  });

  it("accept/reject /api/work-orders/:id", async () => {
    const token = await makeToken();

    // accept: wo in PENDING assigned to current user (id 1)
    mockQueue.push(
      [{ id: 1, assignedTo: 1, workStatus: "PENDING" }],
      [{ id: 1, assignedTo: 1, workStatus: "PENDING" }],
      [{ id: 1, workStatus: "DOING" }],
      [],
    );
    expect(
      (await req("/api/work-orders/1/accept", { method: "POST" }, token))
        .status,
    ).toBe(200);

    // reject: wo not in PENDING -> 400
    mockQueue.push(
      [{ id: 1, assignedTo: 1, workStatus: "DONE" }],
      [{ id: 1, assignedTo: 1, workStatus: "DONE" }],
    );
    expect(
      (
        await req(
          "/api/work-orders/1/reject",
          { method: "POST", body: JSON.stringify({ reason: "tidak bisa" }) },
          token,
        )
      ).status,
    ).toBe(400);

    // reject: assigned to someone else -> 403
    mockQueue.push(
      [{ id: 1, assignedTo: 2, workStatus: "PENDING" }],
      [{ id: 1, assignedTo: 2, workStatus: "PENDING" }],
    );
    expect(
      (
        await req(
          "/api/work-orders/1/reject",
          { method: "POST", body: JSON.stringify({ reason: "tidak bisa" }) },
          token,
        )
      ).status,
    ).toBe(403);
  });
});

describe("Expenses Routes", () => {
  it("GET/POST /api/expenses & GET /api/expenses/profit", async () => {
    const token = await makeToken();

    mockQueue.push([
      {
        expense: { id: 1, type: "EXPENSE", amount: 50000 },
        clientName: null,
        showroomName: null,
        plateNumber: null,
        vehicleInfo: null,
      },
    ]);
    expect(
      (await req("/api/expenses?branchId=1&type=EXPENSE&cursor=5", {}, token))
        .status,
    ).toBe(200);

    const noBranchToken = await makeToken([PERMISSIONS.REPORT_VIEW_PROFIT], []);
    expect((await req("/api/expenses", {}, noBranchToken)).status).toBe(400);
    expect((await req("/api/expenses/profit", {}, noBranchToken)).status).toBe(
      400,
    );

    mockQueue.push([{ id: 2, type: "EXPENSE", amount: 25000 }]);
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

    mockQueue.push([{ totalIncome: 200000, totalExpense: 50000 }]);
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
    mockQueue.push([
      { id: 1, action: "CREATE", entity: "work_orders", userName: "SA" },
    ]);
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

    mockQueue.push([]);
    expect((await req("/api/attendances/me", {}, token)).status).toBe(200);

    mockQueue.push([], [{ id: 1, status: "CHECKED_IN" }], []);
    expect(
      (
        await req(
          "/api/attendances/check-in",
          { method: "POST", body: JSON.stringify({ branchId: 1 }) },
          token,
        )
      ).status,
    ).toBe(201);

    mockQueue.push([{ id: 1 }]);
    expect(
      (
        await req(
          "/api/attendances/check-in",
          { method: "POST", body: JSON.stringify({ branchId: 1 }) },
          token,
        )
      ).status,
    ).toBe(409);

    mockQueue.push(
      [{ id: 1, status: "CHECKED_IN" }],
      [{ id: 1, status: "PAUSED" }],
      [],
    );
    expect(
      (await req("/api/attendances/pause", { method: "POST" }, token)).status,
    ).toBe(200);

    mockQueue.push(
      [{ id: 1, status: "PAUSED" }],
      [{ id: 1, status: "CHECKED_OUT" }],
      [],
    );
    expect(
      (await req("/api/attendances/check-out", { method: "POST" }, token))
        .status,
    ).toBe(200);
  });

  it("POST & GET /api/locations", async () => {
    const token = await makeToken();

    mockQueue.push([]);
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

    mockQueue.push([{ id: 10 }]);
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

    mockQueue.push([
      {
        attendanceId: 1,
        userId: 1,
        userName: "SA",
        branchId: 1,
        status: "CHECKED_IN",
      },
    ]);
    expect((await req("/api/locations?branchId=1", {}, token)).status).toBe(200);
  });

  it("lists closings and rejects manual closing", async () => {
    const token = await makeToken([
      PERMISSIONS.REPORT_VIEW_PROFIT,
      PERMISSIONS.BRANCH_VIEW_ALL,
    ]);

    mockQueue.push([{ id: 1, period: "2026-11" }]);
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
