import { and, eq, gt } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { jwtVerify } from "jose";
import { authSessions } from "../db/schema";
import { buildUserSession } from "../services/auth-service";
import type { PermissionSlug } from "@bengkel/shared";
import type { AppEnv, JwtUserPayload } from "../types/env";

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const secret = new TextEncoder().encode(c.env.JWT_SECRET);
  const verified = await jwtVerify(token, secret, {
    algorithms: ["HS256"],
  }).catch(() => null);
  if (!verified) return c.json({ error: "Invalid or expired token" }, 401);
  const { payload } = verified;
  if (
    payload.type !== "access" ||
    typeof payload.sub !== "string" ||
    typeof payload.sid !== "string"
  )
    return c.json({ error: "Invalid token" }, 401);
  const user = payload as unknown as JwtUserPayload;
  const db = c.get("db");
  const now = Math.floor(Date.now() / 1000);
  const [session] = await db
    .select({ id: authSessions.id })
    .from(authSessions)
    .where(
      and(
        eq(authSessions.id, payload.sid),
        eq(authSessions.userId, Number(user.sub)),
        gt(authSessions.expiresAt, now),
      ),
    )
    .limit(1);
  const account = session && (await buildUserSession(db, Number(user.sub)));
  if (!account || (user.tokenVersion ?? 0) !== account.tokenVersion)
    return c.json({ error: "Session expired" }, 401);
  c.set("user", {
    ...account,
    sub: String(account.id),
    roleName: account.roleName === "Owner" ? "owner" : account.roleName,
    permissions: account.permissions.map((permission) =>
      permission.replace(".", "-"),
    ),
  });
  await next();
});

export function requirePermission(permission: PermissionSlug) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    if (!user) {
      return c.json({ error: "Forbidden" }, 403);
    }
    if (
      user.roleName === "super-admin" ||
      user.permissions.includes(permission)
    ) {
      await next();
      return;
    }
    return c.json({ error: "Forbidden" }, 403);
  });
}
