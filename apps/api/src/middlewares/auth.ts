import { createMiddleware } from "hono/factory";
import { jwtVerify } from "jose";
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

  try {
    const secret = new TextEncoder().encode(c.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    const user = payload as unknown as JwtUserPayload;
    c.set("user", {
      ...user,
      roleName: user.roleName === "Owner" ? "owner" : user.roleName,
      permissions: user.permissions.map((permission) => permission.replace(".", "-")),
    });
    await next();
  } catch {
    return c.json({ error: "Invalid or expired token" }, 401);
  }
});

export function requirePermission(permission: PermissionSlug) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    if (!user) {
      return c.json({ error: "Forbidden" }, 403);
    }
    if (user.roleName === "super-admin" || user.permissions.includes(permission)) {
      await next();
      return;
    }
    return c.json({ error: "Forbidden" }, 403);
  });
}
