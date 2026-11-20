import type { EmailSender } from "../lib/email/email-sender";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "./password-change-service";

async function findUser(db: D1Database, email: string) {
  const result = await db
    .prepare(
      "SELECT id FROM users WHERE lower(email) = ? AND is_active = 1 LIMIT 2",
    )
    .bind(email)
    .all<{ id: number }>();
  return result.results.length === 1 ? result.results[0] : undefined;
}

export async function allowPasswordRecovery(
  db: D1Database,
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
  const result = await db
    .prepare(
      `INSERT INTO password_recovery_rate_limits (key, window_start, attempts)
    VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET
      window_start = CASE WHEN window_start <= ? THEN ? ELSE window_start END,
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END
    WHERE window_start <= ? OR attempts < ? RETURNING key`,
    )
    .bind(
      identifier,
      now,
      cutoff,
      now,
      cutoff,
      cutoff,
      action === "request" ? 10 : 30,
    )
    .first();
  return Boolean(result);
}

export async function requestPasswordRecovery(
  db: D1Database,
  sender: EmailSender,
  secret: string,
  email: string,
) {
  const user = await findUser(db, email);
  if (user) await requestPasswordChange(db, sender, secret, user.id);
}

export async function confirmPasswordRecovery(
  db: D1Database,
  secret: string,
  email: string,
  code: string,
  password: string,
) {
  const user = await findUser(db, email);
  return confirmPasswordChange(db, secret, user?.id ?? 0, code, password);
}
