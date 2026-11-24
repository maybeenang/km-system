import { and, asc, eq, lt, sql } from "drizzle-orm";
import { queryFirst, type AppDb } from "../db/client";
import { automaticClosingJobs, roles, users } from "../db/schema";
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
  db: AppDb,
  scheduledTime: number,
) {
  const { period } = jakartaClosingDate(scheduledTime);
  // Backfill only months since activation; recover missed scheduled invocations.
  await db.execute(
    sql`WITH RECURSIVE periods(period) AS (
        SELECT start_period FROM automatic_closing_config WHERE id = 1 AND start_period <= ${period}
        UNION ALL SELECT to_char((period || '-01')::date + interval '1 month', 'YYYY-MM') FROM periods WHERE period < ${period}
      ) INSERT INTO automatic_closing_jobs (branch_id, period)
        SELECT branches.id, periods.period FROM branches CROSS JOIN periods
        WHERE (branches.created_at AT TIME ZONE 'Asia/Jakarta')::date < ((periods.period || '-01')::date + interval '1 month')::date
        ON CONFLICT (branch_id, period) DO NOTHING`,
  );

  const jobs = await db
    .select({
      id: automaticClosingJobs.id,
      branchId: automaticClosingJobs.branchId,
      period: automaticClosingJobs.period,
    })
    .from(automaticClosingJobs)
    .where(eq(automaticClosingJobs.status, "PENDING"))
    .orderBy(asc(automaticClosingJobs.period), asc(automaticClosingJobs.id));

  const systemActor = await queryFirst<{ id: number }>(
    db,
    sql`SELECT users.id FROM users JOIN roles ON roles.id = users.role_id
      WHERE users.username = '__system_automatic_closing__' AND users.is_active = false AND roles.name = 'system-automatic-closing'`,
  );

  for (const job of jobs) {
    try {
      if (!systemActor) throw new Error("Identitas sistem tidak tersedia.");
      const [earlier] = await db
        .select({ id: automaticClosingJobs.id })
        .from(automaticClosingJobs)
        .where(
          and(
            eq(automaticClosingJobs.branchId, job.branchId),
            lt(automaticClosingJobs.period, job.period),
            eq(automaticClosingJobs.status, "PENDING"),
          ),
        )
        .limit(1);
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
        .update(automaticClosingJobs)
        .set({
          status: "DONE",
          lastError: null,
          lastAttemptAt: sql`now()`,
        })
        .where(eq(automaticClosingJobs.id, job.id));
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
        .update(automaticClosingJobs)
        .set({
          lastError: message,
          lastAttemptAt: sql`now()`,
        })
        .where(
          and(
            eq(automaticClosingJobs.id, job.id),
            eq(automaticClosingJobs.status, "PENDING"),
          ),
        );
    }
  }
}
