import type { EmailSender } from "../lib/email/email-sender";
import { hashPassword } from "../lib/password";

const cooldown = 60;
const lifetime = 600;
const maxAttempts = 5;

async function hashCode(
  secret: string,
  userId: number,
  code: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${userId}:${code}`),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function generateCode(): string {
  const random = new Uint32Array(1);
  do {
    crypto.getRandomValues(random);
  } while (random[0] >= 4294000000);
  return String(random[0] % 1000000).padStart(6, "0");
}

export async function requestPasswordChange(
  db: D1Database,
  sender: EmailSender,
  secret: string,
  userId: number,
) {
  const user = await db
    .prepare(
      "SELECT email, password_hash AS passwordHash FROM users WHERE id = ? AND is_active = 1",
    )
    .bind(userId)
    .first<{ email: string | null; passwordHash: string }>();
  if (!user?.email) return { status: "no_email" as const };
  const now = Math.floor(Date.now() / 1000);
  const code = generateCode();
  const hash = await hashCode(secret, userId, code);
  const result = await db
    .prepare(
      `INSERT INTO password_change_challenges (user_id, email, code_hash, password_hash_at_issue, expires_at, sent_at, attempts)
    VALUES (?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, code_hash = excluded.code_hash, password_hash_at_issue = excluded.password_hash_at_issue, expires_at = excluded.expires_at, sent_at = excluded.sent_at, attempts = 0
    WHERE password_change_challenges.sent_at <= ? RETURNING user_id`,
    )
    .bind(
      userId,
      user.email,
      hash,
      user.passwordHash,
      now + lifetime,
      now,
      now - cooldown,
    )
    .first();
  if (!result) return { status: "cooldown" as const };
  try {
    await sender.send({
      to: user.email,
      subject: "Kode verifikasi ganti sandi KM-System",
      text: `Kode verifikasi Anda: ${code}\n\nKode berlaku 10 menit. Jangan berikan kode ini kepada siapa pun.`,
    });
  } catch {
    await db
      .prepare(
        "DELETE FROM password_change_challenges WHERE user_id = ? AND code_hash = ?",
      )
      .bind(userId, hash)
      .run();
    return { status: "delivery_failed" as const };
  }
  const [local, domain] = user.email.split("@");
  return {
    status: "sent" as const,
    destination: `${local.slice(0, 1)}***@${domain}`,
  };
}

export async function confirmPasswordChange(
  db: D1Database,
  secret: string,
  userId: number,
  code: string,
  password: string,
) {
  const codeHash = await hashCode(secret, userId, code);
  const passwordHash = await hashPassword(password);
  const now = Math.floor(Date.now() / 1000);
  const results = await db.batch([
    db
      .prepare(
        `UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? AND is_active = 1 AND EXISTS
      (SELECT 1 FROM password_change_challenges c WHERE c.user_id = users.id AND c.email = users.email AND c.password_hash_at_issue = users.password_hash AND c.code_hash = ? AND c.expires_at > ? AND c.attempts < ?)`,
      )
      .bind(passwordHash, userId, codeHash, now, maxAttempts),
    db
      .prepare(
        "DELETE FROM password_change_challenges WHERE user_id = ? AND code_hash = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)",
      )
      .bind(userId, codeHash, userId, passwordHash),
    db
      .prepare(
        "UPDATE password_change_challenges SET attempts = attempts + 1 WHERE user_id = ? AND expires_at > ? AND attempts < ?",
      )
      .bind(userId, now, maxAttempts),
    db
      .prepare(
        "INSERT INTO audit_logs (user_id, action, entity, entity_id) SELECT ?, 'CHANGE_PASSWORD', 'users', ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)",
      )
      .bind(userId, userId, userId, passwordHash),
  ]);
  return (results[0].meta.changes ?? 0) === 1;
}
