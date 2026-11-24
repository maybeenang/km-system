import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { jwtVerify } from "jose";
import {
  passwordChangeConfirmSchema,
  passwordRecoveryRequestSchema,
  passwordRecoveryConfirmSchema,
  updateProfileSchema,
} from "@bengkel/shared";
import {
  allowPasswordRecovery,
  requestPasswordRecovery,
  confirmPasswordRecovery,
} from "../services/password-recovery-service";
import { createEmailSender } from "../lib/email/create-email-sender";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "../services/password-change-service";
import { authMiddleware } from "../middlewares/auth";
import {
  authenticateUserWithStatus,
  buildUserSession,
  signTokens,
} from "../services/auth-service";
import { hashPassword } from "../lib/password";
import { updateOwnProfile } from "../services/profile-service";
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
  rememberMe: boolean,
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

auth.post(
  "/password-recovery/request",
  zValidator("json", passwordRecoveryRequestSchema),
  async (c) => {
    c.header("Cache-Control", "no-store");
    if (
      !(await allowPasswordRecovery(
        c.env.DB,
        c.env.JWT_SECRET,
        c.req.header("CF-Connecting-IP") ?? "unknown",
        "request",
      ))
    )
      return c.json(
        { error: "Terlalu banyak permintaan. Coba lagi nanti." },
        429,
      );
    let sender;
    try {
      sender = createEmailSender(c.env);
    } catch {
      return c.json({ error: "Layanan email belum dikonfigurasi" }, 503);
    }
    const { email } = c.req.valid("json");
    c.executionCtx.waitUntil(
      requestPasswordRecovery(c.env.DB, sender, c.env.JWT_SECRET, email).catch(
        () => {
          console.error("Password recovery request failed");
        },
      ),
    );
    return c.json({ ok: true });
  },
);

auth.post(
  "/password-recovery/confirm",
  zValidator("json", passwordRecoveryConfirmSchema),
  async (c) => {
    c.header("Cache-Control", "no-store");
    if (
      !(await allowPasswordRecovery(
        c.env.DB,
        c.env.JWT_SECRET,
        c.req.header("CF-Connecting-IP") ?? "unknown",
        "confirm",
      ))
    )
      return c.json(
        { error: "Terlalu banyak percobaan. Coba lagi nanti." },
        429,
      );
    const { email, code, newPassword } = c.req.valid("json");
    const updated = await confirmPasswordRecovery(
      c.env.DB,
      c.env.JWT_SECRET,
      email,
      code,
      newPassword,
    );
    if (!updated)
      return c.json(
        {
          error:
            "Email atau kode tidak valid, kedaluwarsa, atau batas percobaan telah habis.",
        },
        400,
      );
    return c.json({ ok: true });
  },
);

auth.post("/login", zValidator("json", loginSchema), async (c) => {
  if (
    !(await allowPasswordRecovery(
      c.env.DB,
      c.env.JWT_SECRET,
      c.req.header("CF-Connecting-IP") ?? "unknown",
      "login",
    ))
  )
    return c.json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429);
  const { username, password, rememberMe } = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const authResult = await authenticateUserWithStatus(db, username, password);
  if (!authResult) {
    return c.json({ error: "Akun atau sandi salah" }, 401);
  }
  const { user, needsPasswordRehash } = authResult;

  const sessionId = crypto.randomUUID();
  const expiresAt =
    Math.floor(Date.now() / 1000) + (rememberMe ? 30 : 1) * 86400;
  const statements = [
    c.env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").bind(
      Math.floor(Date.now() / 1000),
    ),
    c.env.DB.prepare(
      "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)",
    ).bind(sessionId, user.id, expiresAt),
  ];
  if (needsPasswordRehash) {
    const upgradedHash = await hashPassword(password);
    statements.push(
      c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(
        upgradedHash,
        user.id,
      ),
    );
  }
  await c.env.DB.batch(statements);
  const { accessToken, refreshToken } = await signTokens(
    c.env.JWT_SECRET,
    user,
    rememberMe,
    sessionId,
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

  const secret = new TextEncoder().encode(c.env.JWT_SECRET);
  const verified = await jwtVerify(refreshToken, secret, {
    algorithms: ["HS256"],
  }).catch(() => null);
  if (!verified)
    return c.json({ error: "Invalid or expired refresh token" }, 401);
  const { payload } = verified;

  if (
    payload.type !== "refresh" ||
    !payload.sub ||
    typeof payload.sid !== "string"
  ) {
    return c.json({ error: "Invalid refresh token" }, 401);
  }

  const db = drizzle(c.env.DB);
  const user = await buildUserSession(db, Number(payload.sub));
  if (!user) {
    return c.json({ error: "User inactive or not found" }, 401);
  }
  if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
    return c.json({ error: "Session expired" }, 401);
  }

  const rememberMe = Boolean(payload.rememberMe);
  const now = Math.floor(Date.now() / 1000);
  const session = await c.env.DB.prepare(
    "UPDATE auth_sessions SET expires_at = ? WHERE id = ? AND user_id = ? AND expires_at > ? RETURNING id",
  )
    .bind(now + (rememberMe ? 30 : 1) * 86400, payload.sid, user.id, now)
    .first();
  if (!session) return c.json({ error: "Session expired" }, 401);
  const tokens = await signTokens(
    c.env.JWT_SECRET,
    user,
    rememberMe,
    payload.sid,
  );
  setRefreshCookie(c, tokens.refreshToken, rememberMe);

  return c.json({ accessToken: tokens.accessToken, user });
});

auth.post("/logout", async (c) => {
  let token = getCookie(c, REFRESH_COOKIE_NAME);
  if (!token) {
    const body = await c.req
      .json<{ refreshToken?: string }>()
      .catch(() => null);
    token = body?.refreshToken;
  }
  if (token) {
    let session: { sid: string; userId: number } | undefined;
    try {
      const { payload } = await jwtVerify(
        token,
        new TextEncoder().encode(c.env.JWT_SECRET),
        { algorithms: ["HS256"] },
      );
      if (
        payload.type === "refresh" &&
        typeof payload.sid === "string" &&
        payload.sub
      )
        session = { sid: payload.sid, userId: Number(payload.sub) };
    } catch {
      // Expired or invalid cookies can still be cleared.
    }
    if (session)
      await c.env.DB.prepare(
        "DELETE FROM auth_sessions WHERE id = ? AND user_id = ?",
      )
        .bind(session.sid, session.userId)
        .run();
  }
  deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/api/auth" });
  return c.json({ ok: true });
});

auth.get("/me", authMiddleware, (c) => {
  const user = c.get("user");
  return c.json({ user });
});

auth.patch("/me", authMiddleware, zValidator("json", updateProfileSchema), async (c) => {
  const id = Number(c.get("user").sub);
  const updated = await updateOwnProfile(c.env.DB, id, c.req.valid("json"));
  if (!updated) return c.json({ error: "Username, email, atau nomor HP sudah digunakan." }, 409);
  const user = await buildUserSession(drizzle(c.env.DB), id);
  if (!user) return c.json({ error: "Akun tidak tersedia" }, 401);
  return c.json({ user });
});

auth.post("/password-change/request", authMiddleware, async (c) => {
  let sender;
  try {
    sender = createEmailSender(c.env);
  } catch {
    return c.json({ error: "Layanan email belum dikonfigurasi" }, 503);
  }
  const result = await requestPasswordChange(
    c.env.DB,
    sender,
    c.env.JWT_SECRET,
    Number(c.get("user").sub),
  );
  if (result.status === "no_email")
    return c.json(
      {
        error:
          "Email belum terdaftar. Hubungi admin untuk menambahkan email akun.",
      },
      400,
    );
  if (result.status === "cooldown")
    return c.json({ error: "Tunggu 60 detik sebelum meminta kode lagi." }, 429);
  if (result.status === "delivery_failed")
    return c.json({ error: "Gagal mengirim kode. Coba lagi." }, 503);
  return c.json({ data: { destination: result.destination } });
});

auth.post(
  "/password-change/confirm",
  authMiddleware,
  zValidator("json", passwordChangeConfirmSchema),
  async (c) => {
    const { code, newPassword } = c.req.valid("json");
    const updated = await confirmPasswordChange(
      c.env.DB,
      c.env.JWT_SECRET,
      Number(c.get("user").sub),
      code,
      newPassword,
    );
    if (!updated)
      return c.json(
        {
          error:
            "Kode tidak valid, kedaluwarsa, atau batas percobaan telah habis.",
        },
        400,
      );
    deleteCookie(c, REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: c.req.url.startsWith("https://"),
      sameSite: "Lax",
      path: "/api/auth",
    });
    return c.json({ ok: true });
  },
);

export default auth;
