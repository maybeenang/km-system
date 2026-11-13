import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import {
  users,
  roles,
  rolePermissions,
  userPermissions,
  permissions,
  userBranches,
} from "../db/schema";
import { authMiddleware } from "../middlewares/auth";
import type { AppEnv } from "../types/env";

const REFRESH_COOKIE_NAME = "refresh_token";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  rememberMe: z.boolean().optional().default(false),
});

async function buildUserSession(db: DrizzleD1Database, userId: number) {
  const [userRow] = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      phone: users.phone,
      roleId: users.roleId,
      roleName: roles.name,
      isActive: users.isActive,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow || !userRow.isActive) return null;

  const [rolePermRows, directPermRows, branchRows] = await Promise.all([
    db
      .select({ slug: permissions.slug })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, userRow.roleId)),
    db
      .select({ slug: permissions.slug })
      .from(userPermissions)
      .innerJoin(permissions, eq(userPermissions.permissionId, permissions.id))
      .where(eq(userPermissions.userId, userRow.id)),
    db
      .select({ branchId: userBranches.branchId })
      .from(userBranches)
      .where(eq(userBranches.userId, userRow.id)),
  ]);

  const mergedPermissions = Array.from(
    new Set([
      ...rolePermRows.map((p) => p.slug),
      ...directPermRows.map((p) => p.slug),
    ])
  );

  return {
    id: userRow.id,
    name: userRow.name,
    username: userRow.username,
    phone: userRow.phone,
    roleId: userRow.roleId,
    roleName: userRow.roleName,
    permissions: mergedPermissions,
    branchIds: branchRows.map((b) => b.branchId),
  };
}

async function signTokens(
  secretStr: string,
  user: NonNullable<Awaited<ReturnType<typeof buildUserSession>>>,
  rememberMe: boolean
) {
  const secret = new TextEncoder().encode(secretStr);

  const accessToken = await new SignJWT({
    sub: String(user.id),
    username: user.username,
    name: user.name,
    roleId: user.roleId,
    roleName: user.roleName,
    permissions: user.permissions,
    branchIds: user.branchIds,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);

  const refreshToken = await new SignJWT({
    sub: String(user.id),
    rememberMe,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(rememberMe ? "30d" : "1d")
    .sign(secret);

  return { accessToken, refreshToken };
}

function setRefreshCookie(
  c: Parameters<typeof setCookie>[0],
  token: string,
  rememberMe: boolean
) {
  const isHttps = c.req.url.startsWith("https://");
  setCookie(c, REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/api/auth",
    maxAge: rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60,
  });
}

const auth = new Hono<AppEnv>();

auth.post("/login", zValidator("json", loginSchema), async (c) => {
  const { username, password, rememberMe } = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const [userRow] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  if (!userRow || !userRow.isActive) {
    return c.json({ error: "Username atau password salah" }, 401);
  }

  const valid = bcrypt.compareSync(password, userRow.passwordHash);
  if (!valid) {
    return c.json({ error: "Username atau password salah" }, 401);
  }

  const user = await buildUserSession(db, userRow.id);
  if (!user) {
    return c.json({ error: "Username atau password salah" }, 401);
  }

  const { accessToken, refreshToken } = await signTokens(
    c.env.JWT_SECRET,
    user,
    rememberMe
  );

  setRefreshCookie(c, refreshToken, rememberMe);

  return c.json({ accessToken, user });
});

auth.post("/refresh", async (c) => {
  const cookieToken = getCookie(c, REFRESH_COOKIE_NAME);
  let bodyToken: string | undefined;
  try {
    const body = await c.req.json<{ refreshToken?: string }>();
    bodyToken = body?.refreshToken;
  } catch {
    // empty body is valid when using HttpOnly cookie
  }

  const refreshToken = cookieToken || bodyToken;
  if (!refreshToken) {
    return c.json({ error: "Missing refresh token" }, 401);
  }

  try {
    const secret = new TextEncoder().encode(c.env.JWT_SECRET);
    const { payload } = await jwtVerify(refreshToken, secret);

    if (payload.type !== "refresh" || !payload.sub) {
      return c.json({ error: "Invalid refresh token" }, 401);
    }

    const db = drizzle(c.env.DB);
    const user = await buildUserSession(db, Number(payload.sub));
    if (!user) {
      return c.json({ error: "User inactive or not found" }, 401);
    }

    const rememberMe = Boolean(payload.rememberMe);
    const tokens = await signTokens(c.env.JWT_SECRET, user, rememberMe);
    setRefreshCookie(c, tokens.refreshToken, rememberMe);

    return c.json({ accessToken: tokens.accessToken, user });
  } catch {
    return c.json({ error: "Invalid or expired refresh token" }, 401);
  }
});

auth.post("/logout", (c) => {
  deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/api/auth" });
  return c.json({ ok: true });
});

auth.get("/me", authMiddleware, (c) => {
  const user = c.get("user");
  return c.json({ user });
});

export default auth;
