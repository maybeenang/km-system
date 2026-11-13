import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { jwtVerify } from "jose";
import { authMiddleware } from "../middlewares/auth";
import {
  authenticateUser,
  buildUserSession,
  signTokens,
} from "../services/auth-service";
import type { AppEnv } from "../types/env";

const REFRESH_COOKIE_NAME = "refresh_token";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  rememberMe: z.boolean().optional().default(false),
});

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

  const user = await authenticateUser(db, username, password);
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
