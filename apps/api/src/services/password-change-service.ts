import { and, eq, lte, sql } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { auditLogs, passwordChangeChallenges, users } from "../db/schema";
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
  db: AppDb,
  sender: EmailSender,
  secret: string,
  userId: number,
) {
  const [user] = await db
    .select({ email: users.email, passwordHash: users.passwordHash })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .limit(1);
  if (!user?.email) return { status: "no_email" as const };
  const now = Math.floor(Date.now() / 1000);
  const code = generateCode();
  const hash = await hashCode(secret, userId, code);
  const [inserted] = await db
    .insert(passwordChangeChallenges)
    .values({
      userId,
      email: user.email,
      codeHash: hash,
      passwordHashAtIssue: user.passwordHash,
      expiresAt: now + lifetime,
      sentAt: now,
      attempts: 0,
    })
    .onConflictDoUpdate({
      target: passwordChangeChallenges.userId,
      set: {
        email: user.email,
        codeHash: hash,
        passwordHashAtIssue: user.passwordHash,
        expiresAt: now + lifetime,
        sentAt: now,
        attempts: 0,
      },
      setWhere: lte(passwordChangeChallenges.sentAt, now - cooldown),
    })
    .returning({ userId: passwordChangeChallenges.userId });
  if (!inserted) return { status: "cooldown" as const };
  try {
    await sender.send({
      to: user.email,
      subject: "Kode verifikasi ganti sandi KM-System",
      text: `Kode verifikasi Anda: ${code}\n\nKode berlaku 10 menit. Jangan berikan kode ini kepada siapa pun.`,
    });
  } catch {
    await db
      .delete(passwordChangeChallenges)
      .where(
        and(
          eq(passwordChangeChallenges.userId, userId),
          eq(passwordChangeChallenges.codeHash, hash),
        ),
      );
    return { status: "delivery_failed" as const };
  }
  const [local, domain] = user.email.split("@");
  return {
    status: "sent" as const,
    destination: `${local.slice(0, 1)}***@${domain}`,
  };
}

export async function confirmPasswordChange(
  db: AppDb,
  secret: string,
  userId: number,
  code: string,
  password: string,
) {
  const codeHash = await hashCode(secret, userId, code);
  const passwordHash = await hashPassword(password);
  const now = Math.floor(Date.now() / 1000);

  return db.transaction(async (tx) => {
    const [challenge] = await tx
      .select()
      .from(passwordChangeChallenges)
      .where(eq(passwordChangeChallenges.userId, userId))
      .limit(1);
    if (!challenge) return false;

    const [user] = await tx
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.isActive, true)))
      .limit(1);

    const eligible =
      Boolean(user) &&
      user.email === challenge.email &&
      challenge.passwordHashAtIssue === user.passwordHash &&
      challenge.expiresAt > now &&
      challenge.attempts < maxAttempts;

    if (!eligible || challenge.codeHash !== codeHash) {
      if (challenge.expiresAt > now && challenge.attempts < maxAttempts) {
        await tx
          .update(passwordChangeChallenges)
          .set({ attempts: sql`${passwordChangeChallenges.attempts} + 1` })
          .where(eq(passwordChangeChallenges.userId, userId));
      }
      return false;
    }

    await tx
      .update(users)
      .set({
        passwordHash,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, userId));
    await tx
      .delete(passwordChangeChallenges)
      .where(eq(passwordChangeChallenges.userId, userId));
    await tx.insert(auditLogs).values({
      userId,
      action: "CHANGE_PASSWORD",
      entity: "users",
      entityId: userId,
    });
    return true;
  });
}
