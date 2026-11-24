import { and, eq, sql } from "drizzle-orm";
import type { UpdateProfile } from "@bengkel/shared";
import { queryRows, type AppDb } from "../db/client";
import { auditLogs, passwordChangeChallenges, users } from "../db/schema";

export async function updateOwnProfile(
  db: AppDb,
  userId: number,
  input: UpdateProfile,
) {
  const email = input.email.trim().toLowerCase() || null;
  const phone = input.phone.trim() || null;

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.isActive, true)))
      .limit(1);
    if (!current) return false;

    const updated = await queryRows<{ id: number }>(
      tx,
      sql`UPDATE users SET name = ${input.name}, username = ${input.username}, email = ${email}, phone = ${phone}
        WHERE id = ${userId} AND is_active = true AND email IS NOT DISTINCT FROM ${current.email}::text
        AND (username = ${input.username} OR NOT EXISTS (
          SELECT 1 FROM users other WHERE other.id != ${userId}
            AND (lower(other.username) = lower(${input.username}) OR other.phone = ${input.username} OR lower(other.email) = lower(${input.username}))
        ))
        AND (email IS NOT DISTINCT FROM ${email}::text OR ${email}::text IS NULL OR NOT EXISTS (
          SELECT 1 FROM users other WHERE other.id != ${userId}
            AND (lower(other.email) = lower(${email}::text) OR other.username = ${email}::text)
        ))
        AND (phone IS NOT DISTINCT FROM ${phone}::text OR ${phone}::text IS NULL OR NOT EXISTS (
          SELECT 1 FROM users other WHERE other.id != ${userId}
            AND (other.phone = ${phone}::text OR other.username = ${phone}::text)
        ))
        RETURNING id`,
    );
    if (!updated.length) return false;

    await tx.insert(auditLogs).values({
      userId,
      action: "UPDATE",
      entity: "users",
      entityId: userId,
      payload: JSON.stringify({ source: "self_profile" }),
    });
    if (current.email !== email) {
      await tx
        .delete(passwordChangeChallenges)
        .where(eq(passwordChangeChallenges.userId, userId));
    }
    return true;
  });
}
