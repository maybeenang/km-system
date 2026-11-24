import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { SignJWT } from "jose";
import { PERMISSIONS, buildPaginatedResponse } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "./auth";
import { createTestPg } from "../test-helpers/pglite";
import type { AppDb } from "../db/client";
import type { AppEnv } from "../types/env";

const sessionData = vi.hoisted(() => ({
  permissions: [] as string[],
  roleName: "karyawan",
}));
vi.mock("../services/auth-service", () => ({
  buildUserSession: async () => ({
    id: 1,
    username: "superadmin",
    name: "Super Admin",
    phone: null,
    email: null,
    tokenVersion: 0,
    roleId: 1,
    roleName: sessionData.roleName,
    permissions: sessionData.permissions,
    branchIds: [1],
  }),
}));

const JWT_SECRET = "test-secret-key-for-vitest";
let pg: Awaited<ReturnType<typeof createTestPg>>;
let db: AppDb;

beforeAll(async () => {
  pg = await createTestPg({ seed: true });
  db = pg.db;
});

beforeEach(async () => {
  await pg.pglite.exec("DELETE FROM auth_sessions");
  await pg.pglite.query(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('session', (SELECT id FROM users WHERE username = 'superadmin'), 9999999999)",
  );
});

afterAll(async () => {
  await pg.close();
});

function createTestApp() {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("db", c.env.__TEST_DB!);
    await next();
  });
  app.get("/protected", authMiddleware, (c) => {
    return c.json({ user: c.get("user") });
  });
  app.get(
    "/admin-only",
    authMiddleware,
    requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
    (c) => c.json({ ok: true }),
  );
  return app;
}

async function signTestToken(permissions: string[], roleName = "karyawan") {
  sessionData.permissions = permissions;
  sessionData.roleName = roleName;
  const secret = new TextEncoder().encode(JWT_SECRET);
  return new SignJWT({
    sub: "1",
    type: "access",
    sid: "session",
    tokenVersion: 0,
    username: "superadmin",
    name: "Super Admin",
    roleId: 1,
    roleName,
    permissions,
    branchIds: [1],
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret);
}

describe("authMiddleware & requirePermission", () => {
  it("returns 401 when Authorization header is missing", async () => {
    const app = createTestApp();
    const res = await app.request(
      "/protected",
      {},
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(401);
  });

  it("returns 401 when token is invalid", async () => {
    const app = createTestApp();
    const res = await app.request(
      "/protected",
      { headers: { Authorization: "Bearer invalid.token.here" } },
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(401);
  });

  it("rejects an otherwise valid token when its session is revoked", async () => {
    const app = createTestApp();
    const token = await signTestToken([PERMISSIONS.WO_CREATE]);
    await pg.pglite.exec("DELETE FROM auth_sessions");
    const res = await app.request(
      "/protected",
      { headers: { Authorization: `Bearer ${token}` } },
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(401);
  });

  it("allows valid token and sets user in context", async () => {
    const app = createTestApp();
    const token = await signTestToken([PERMISSIONS.WO_CREATE]);
    const res = await app.request(
      "/protected",
      { headers: { Authorization: `Bearer ${token}` } },
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { username: string } };
    expect(body.user.username).toBe("superadmin");
  });

  it("returns 403 when user lacks required permission", async () => {
    const app = createTestApp();
    const token = await signTestToken([PERMISSIONS.WO_CREATE]);
    const res = await app.request(
      "/admin-only",
      { headers: { Authorization: `Bearer ${token}` } },
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(403);
  });

  it("allows access when user has required permission", async () => {
    const app = createTestApp();
    const token = await signTestToken([PERMISSIONS.CMS_MANAGE_ACCESS]);
    const res = await app.request(
      "/admin-only",
      { headers: { Authorization: `Bearer ${token}` } },
      { JWT_SECRET, __TEST_DB: db },
    );
    expect(res.status).toBe(200);
  });
});

describe("buildPaginatedResponse", () => {
  it("handles empty array", () => {
    expect(buildPaginatedResponse([], 20)).toEqual({
      data: [],
      nextCursor: null,
      hasMore: false,
    });
  });

  it("sets hasMore=false when rows <= limit", () => {
    const rows = [{ id: 3 }, { id: 2 }];
    expect(buildPaginatedResponse(rows, 2)).toEqual({
      data: [{ id: 3 }, { id: 2 }],
      nextCursor: null,
      hasMore: false,
    });
  });

  it("sets hasMore=true and nextCursor when rows > limit", () => {
    const rows = [{ id: 5 }, { id: 4 }, { id: 3 }];
    expect(buildPaginatedResponse(rows, 2)).toEqual({
      data: [{ id: 5 }, { id: 4 }],
      nextCursor: 4,
      hasMore: true,
    });
  });
});
