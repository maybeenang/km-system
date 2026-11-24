import type { UpdateProfile } from "@bengkel/shared";

export async function updateOwnProfile(
  db: D1Database,
  userId: number,
  input: UpdateProfile,
) {
  const email = input.email.trim().toLowerCase() || null;
  const phone = input.phone.trim() || null;
  const current = await db
    .prepare("SELECT email FROM users WHERE id = ? AND is_active = 1")
    .bind(userId)
    .first<{ email: string | null }>();
  if (!current) return false;
  const results = await db.batch([
    db
      .prepare(
        `UPDATE users SET name = ?, username = ?, email = ?, phone = ?
      WHERE id = ? AND is_active = 1 AND email IS ?
      AND (username = ? OR NOT EXISTS (SELECT 1 FROM users other WHERE other.id != ? AND (lower(other.username) = lower(?) OR other.phone = ? OR lower(other.email) = lower(?))))
      AND (email IS ? OR ? IS NULL OR NOT EXISTS (SELECT 1 FROM users other WHERE other.id != ? AND (lower(other.email) = lower(?) OR other.username = ?)))
      AND (phone IS ? OR ? IS NULL OR NOT EXISTS (SELECT 1 FROM users other WHERE other.id != ? AND (other.phone = ? OR other.username = ?)))
      RETURNING id`,
      )
      .bind(
        input.name,
        input.username,
        email,
        phone,
        userId,
        current.email,
        input.username,
        userId,
        input.username,
        input.username,
        input.username,
        email,
        email,
        userId,
        email,
        email,
        phone,
        phone,
        userId,
        phone,
        phone,
      ),
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
      SELECT ?, 'UPDATE', 'users', ?, '{"source":"self_profile"}' WHERE changes() > 0`,
      )
      .bind(userId, userId),
    db
      .prepare(
        `DELETE FROM password_change_challenges WHERE user_id = ? AND changes() > 0 AND ? IS NOT ?`,
      )
      .bind(userId, current.email, email),
  ]);
  return Boolean(results[0].results.length);
}
