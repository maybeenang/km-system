import { and, desc, eq, lte, sql } from "drizzle-orm";
import {
  calculateAllocation,
  validateAllocation,
  type AllocationConfiguration,
  type AllocationSource,
} from "@bengkel/shared";
import { queryFirst, type AppDb } from "../db/client";
import {
  allocationConfigs,
  auditLogs,
  branches,
  monthlyClosings,
} from "../db/schema";

export async function getAllocationInputs(
  db: AppDb,
  branchId: number,
  period: string,
) {
  const [configRow, incomeRow, jobsRow] = await Promise.all([
    db
      .select({
        id: allocationConfigs.id,
        period: allocationConfigs.period,
        revision: allocationConfigs.revision,
        definition: allocationConfigs.definition,
      })
      .from(allocationConfigs)
      .where(
        and(
          eq(allocationConfigs.branchId, branchId),
          lte(allocationConfigs.period, period),
        ),
      )
      .orderBy(desc(allocationConfigs.period))
      .limit(1),
    queryFirst<{ value: string }>(
      db,
      sql`SELECT coalesce(json_agg(json_build_array(id, day, amount))::text, '[]') AS value FROM (
        SELECT id, coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')) AS day, amount
        FROM expenses WHERE branch_id = ${branchId} AND type = 'INCOME'
        AND substring(coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')), 1, 7) = ${period} ORDER BY id
      ) t`,
    ),
    queryFirst<{ value: string }>(
      db,
      sql`SELECT coalesce(json_agg(json_build_array(id, day))::text, '[]') AS value FROM (
        SELECT id, to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day FROM work_orders
        WHERE branch_id = ${branchId} AND work_status = 'DONE' AND to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = ${period} ORDER BY id
      ) t`,
    ),
  ]);
  const config = configRow[0];
  return {
    definition: config?.definition ?? null,
    configId: config?.id ?? null,
    configPeriod: config?.period ?? null,
    configRevision: config?.revision ?? null,
    revisionFingerprint: config
      ? JSON.stringify([config.id, config.period, config.revision])
      : null,
    income: incomeRow?.value ?? "[]",
    jobs: jobsRow?.value ?? "[]",
  };
}

export function jakartaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

export function calculatePeriod(
  period: string,
  definition: AllocationConfiguration,
  incomeJson: string,
  jobsJson: string,
  endDate: string,
) {
  const days = new Map<string, AllocationSource>();
  const count = new Date(
    Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0),
  ).getUTCDate();
  for (let day = 1; day <= count; day++) {
    const date = `${period}-${String(day).padStart(2, "0")}`;
    if (date <= endDate) days.set(date, { date, income: 0, jobs: 0 });
  }
  for (const [, date, amount] of JSON.parse(incomeJson) as [
    number,
    string,
    number,
  ][]) {
    const day = days.get(date);
    if (day) day.income += amount;
  }
  for (const [, date] of JSON.parse(jobsJson) as [number, string][]) {
    const day = days.get(date);
    if (day) day.jobs++;
  }
  return calculateAllocation(definition, [...days.values()]);
}

export async function getAllocationReport(
  db: AppDb,
  branchId: number,
  period: string,
  today = jakartaToday(),
) {
  const row = await queryFirst<{
    closing_id: number | null;
    snapshot_definition: string | null;
    snapshot_result: string | null;
    config: string | null;
    income: string;
    jobs: string;
  }>(
    db,
    sql`WITH income AS (
      SELECT id, coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')) AS day, amount
      FROM expenses WHERE branch_id = ${branchId} AND type = 'INCOME'
        AND substring(coalesce(transaction_date, to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')), 1, 7) = ${period}
    ), jobs AS (
      SELECT id, to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day FROM work_orders
      WHERE branch_id = ${branchId} AND work_status = 'DONE' AND to_char(completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = ${period}
    )
    SELECT c.id AS closing_id, s.definition AS snapshot_definition, s.result AS snapshot_result,
      (SELECT json_build_array(id, period, revision, definition)::text FROM allocation_configs
        WHERE branch_id = ${branchId} AND period <= ${period} ORDER BY period DESC LIMIT 1) AS config,
      coalesce((SELECT json_agg(json_build_array(id, day, amount))::text FROM (SELECT id, day, amount FROM income ORDER BY id) i), '[]') AS income,
      coalesce((SELECT json_agg(json_build_array(id, day))::text FROM (SELECT id, day FROM jobs ORDER BY id) j), '[]') AS jobs
    FROM (SELECT 1) singleton
    LEFT JOIN monthly_closings c ON c.branch_id = ${branchId} AND c.period = ${period}
    LEFT JOIN allocation_snapshots s ON s.closing_id = c.id`,
  );
  if (row?.closing_id !== null && row?.closing_id !== undefined)
    return row.snapshot_result && row.snapshot_definition
      ? {
          status: "closed" as const,
          configuration: JSON.parse(
            row.snapshot_definition,
          ) as AllocationConfiguration,
          result: JSON.parse(row.snapshot_result),
        }
      : { status: "unavailable" as const, configuration: null, result: null };
  if (!row?.config)
    return {
      status: "unconfigured" as const,
      configuration: null,
      result: null,
    };
  const configuration = JSON.parse(
    JSON.parse(row.config)[3],
  ) as AllocationConfiguration;
  return {
    status: "open" as const,
    configuration,
    result: calculatePeriod(
      period,
      configuration,
      row.income,
      row.jobs,
      period === today.slice(0, 7) ? today : `${period}-31`,
    ),
  };
}

/** A single optimistic write prevents silent overwrites and serializes with closing. */
export async function saveAllocationConfiguration(
  db: AppDb,
  branchId: number,
  userId: number,
  definition: AllocationConfiguration,
  expectedRevision: number | null,
) {
  validateAllocation(definition);
  const period = jakartaToday().slice(0, 7);
  const payload = JSON.stringify(definition);

  return db.transaction(async (tx) => {
    const [branch] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.id, branchId))
      .limit(1);
    if (!branch) return false;

    const [closed] = await tx
      .select({ id: monthlyClosings.id })
      .from(monthlyClosings)
      .where(
        and(
          eq(monthlyClosings.branchId, branchId),
          eq(monthlyClosings.period, period),
        ),
      )
      .limit(1);
    if (closed) return false;

    const [existing] = await tx
      .select()
      .from(allocationConfigs)
      .where(
        and(
          eq(allocationConfigs.branchId, branchId),
          eq(allocationConfigs.period, period),
        ),
      )
      .limit(1);

    if (expectedRevision === null && existing) return false;
    if (
      expectedRevision !== null &&
      (!existing || existing.revision !== expectedRevision)
    ) {
      return false;
    }

    const [previous] = await tx
      .select({ definition: allocationConfigs.definition })
      .from(allocationConfigs)
      .where(
        and(
          eq(allocationConfigs.branchId, branchId),
          lte(allocationConfigs.period, period),
        ),
      )
      .orderBy(desc(allocationConfigs.period))
      .limit(1);

    await tx
      .insert(allocationConfigs)
      .values({
        branchId,
        period,
        definition: payload,
        revision: 1,
        updatedBy: userId,
      })
      .onConflictDoUpdate({
        target: [allocationConfigs.branchId, allocationConfigs.period],
        set: {
          definition: payload,
          revision: sql`${allocationConfigs.revision} + 1`,
          updatedBy: userId,
          updatedAt: sql`now()`,
        },
      });

    await tx.insert(auditLogs).values({
      userId,
      action: "UPDATE",
      entity: "allocation_configs",
      payload: JSON.stringify({
        branchId,
        period,
        before: previous ? JSON.parse(previous.definition) : null,
        after: definition,
      }),
    });

    return true;
  });
}

export async function getAllocationEditor(
  db: AppDb,
  branchId: number,
  today = jakartaToday(),
) {
  const period = today.slice(0, 7);
  const [current] = await db
    .select({
      definition: allocationConfigs.definition,
      revision: allocationConfigs.revision,
    })
    .from(allocationConfigs)
    .where(
      and(
        eq(allocationConfigs.branchId, branchId),
        eq(allocationConfigs.period, period),
      ),
    )
    .limit(1);
  const inherited =
    current ??
    (
      await db
        .select({ definition: allocationConfigs.definition })
        .from(allocationConfigs)
        .where(
          and(
            eq(allocationConfigs.branchId, branchId),
            lte(allocationConfigs.period, period),
          ),
        )
        .orderBy(desc(allocationConfigs.period))
        .limit(1)
    )[0];
  return {
    period,
    revision: current?.revision ?? null,
    configuration: inherited
      ? (JSON.parse(inherited.definition) as AllocationConfiguration)
      : null,
  };
}
