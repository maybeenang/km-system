import { closeMonthlyPeriod, closingPreview } from "./closing-service";

export function jakartaClosingDate(scheduledTime: number) {
  const local = new Date(scheduledTime + 7 * 60 * 60 * 1000);
  const previous = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1),
  );
  return {
    day: local.getUTCDate(),
    period: previous.toISOString().slice(0, 7),
  };
}

export async function runAutomaticClosings(
  db: D1Database,
  scheduledTime: number,
) {
  const { period } = jakartaClosingDate(scheduledTime);
  // Backfill only months since activation; recover missed scheduled invocations.
  await db
    .prepare(
      `WITH RECURSIVE periods(period) AS (
      SELECT start_period FROM automatic_closing_config WHERE id = 1 AND start_period <= ?
      UNION ALL SELECT strftime('%Y-%m', date(period || '-01', '+1 month')) FROM periods WHERE period < ?
    ) INSERT INTO automatic_closing_jobs (branch_id, period)
      SELECT branches.id, periods.period FROM branches CROSS JOIN periods
      WHERE date(branches.created_at, '+7 hours') < date(periods.period || '-01', '+1 month')
      ON CONFLICT(branch_id, period) DO NOTHING`,
    )
    .bind(period, period)
    .run();
  const { results: jobs } = await db
    .prepare(
      `SELECT id, branch_id AS branchId, period
    FROM automatic_closing_jobs WHERE status = 'PENDING' ORDER BY period, id`,
    )
    .all<{ id: number; branchId: number; period: string }>();
  const systemActor = await db
    .prepare(
      `SELECT users.id FROM users JOIN roles ON roles.id = users.role_id
    WHERE users.username = '__system_automatic_closing__' AND users.is_active = 0 AND roles.name = 'system-automatic-closing'`,
    )
    .first<{ id: number }>();
  for (const job of jobs) {
    try {
      if (!systemActor) throw new Error("Identitas sistem tidak tersedia.");
      const earlier = await db
        .prepare(
          "SELECT id FROM automatic_closing_jobs WHERE branch_id = ? AND period < ? AND status = 'PENDING' LIMIT 1",
        )
        .bind(job.branchId, job.period)
        .first();
      if (earlier)
        throw new Error("Periode sebelumnya belum berhasil ditutup.");
      const preview = await closingPreview(db, job.branchId, job.period);
      if (!preview) throw new Error("Ringkasan periode tidak tersedia.");
      if (!preview.isClosed) {
        if (preview.missingCompletionDate)
          throw new Error("Ada pekerjaan selesai tanpa tanggal selesai.");
        const closed = await closeMonthlyPeriod(db, {
          branchId: job.branchId,
          period: job.period,
          userId: systemActor.id,
          expected: preview,
        });
        if (!closed) {
          const latest = await closingPreview(db, job.branchId, job.period);
          if (!latest?.isClosed)
            throw new Error(
              "Data berubah saat penutupan. Akan dicoba kembali.",
            );
        }
      }
      await db
        .prepare(
          "UPDATE automatic_closing_jobs SET status = 'DONE', last_error = NULL, last_attempt_at = CURRENT_TIMESTAMP WHERE id = ?",
        )
        .bind(job.id)
        .run();
    } catch (error) {
      const message =
        error instanceof Error &&
        [
          "Identitas sistem tidak tersedia.",
          "Periode sebelumnya belum berhasil ditutup.",
          "Ringkasan periode tidak tersedia.",
          "Ada pekerjaan selesai tanpa tanggal selesai.",
          "Data berubah saat penutupan. Akan dicoba kembali.",
        ].includes(error.message)
          ? error.message
          : "Terjadi kesalahan saat menutup buku. Akan dicoba kembali.";
      console.error("Automatic closing failed", {
        branchId: job.branchId,
        period: job.period,
        error,
      });
      await db
        .prepare(
          "UPDATE automatic_closing_jobs SET last_error = ?, last_attempt_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'PENDING'",
        )
        .bind(message, job.id)
        .run();
    }
  }
}
