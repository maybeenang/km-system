import { and, eq, sql } from "drizzle-orm";
import { queryFirst, type AppDb } from "../db/client";
import { users } from "../db/schema";
import type { EmailSender } from "../lib/email/email-sender";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "./password-change-service";

async function findUser(db: AppDb, email: string) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`lower(${users.email}) = ${email}`, eq(users.isActive, true)))
    .limit(2);
  return rows.length === 1 ? rows[0] : undefined;
}

export async function allowPasswordRecovery(
  db: AppDb,
  secret: string,
  ip: string,
  action: "request" | "confirm" | "login",
) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const hash = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`password-recovery:${action}:${ip}`),
  );
  const identifier = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - 900;
  const maxAttempts = action === "request" ? 10 : 30;
  const result = await queryFirst<{ key: string }>(
    db,
    sql`INSERT INTO password_recovery_rate_limits (key, window_start, attempts)
      VALUES (${identifier}, ${now}, 1)
      ON CONFLICT (key) DO UPDATE SET
        window_start = CASE WHEN password_recovery_rate_limits.window_start <= ${cutoff} THEN ${now} ELSE password_recovery_rate_limits.window_start END,
        attempts = CASE WHEN password_recovery_rate_limits.window_start <= ${cutoff} THEN 1 ELSE password_recovery_rate_limits.attempts + 1 END
      WHERE password_recovery_rate_limits.window_start <= ${cutoff} OR password_recovery_rate_limits.attempts < ${maxAttempts}
      RETURNING key`,
  );
  return Boolean(result);
}

export async function requestPasswordRecovery(
  db: AppDb,
  sender: EmailSender,
  secret: string,
  email: string,
) {
  const user = await findUser(db, email);
  if (user) await requestPasswordChange(db, sender, secret, user.id);
}

export async function confirmPasswordRecovery(
  db: AppDb,
  secret: string,
  email: string,
  code: string,
  password: string,
) {
  const user = await findUser(db, email);
  return confirmPasswordChange(db, secret, user?.id ?? 0, code, password);
}
