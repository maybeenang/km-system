import {
  calculateAllocation,
  validateAllocation,
  type AllocationConfiguration,
  type AllocationSource,
} from "@bengkel/shared";

/** Sorted source rows double as a fingerprint for the atomic closing guard. */
export const allocationIncomeSql = `SELECT coalesce(json_group_array(json_array(id, day, amount)), '[]') AS value FROM (
  SELECT id, coalesce(transaction_date, date(created_at, '+7 hours')) AS day, amount
  FROM expenses WHERE branch_id = ? AND type = 'INCOME'
  AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ? ORDER BY id
)`;
export const allocationJobsSql = `SELECT coalesce(json_group_array(json_array(id, day)), '[]') AS value FROM (
  SELECT id, date(completed_at, '+7 hours') AS day FROM work_orders
  WHERE branch_id = ? AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ? ORDER BY id
)`;
export const allocationDefinitionSql = `SELECT definition FROM allocation_configs WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1`;
export const allocationRevisionSql = `SELECT json_array(id, period, revision) FROM allocation_configs WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1`;

/** Read the closing snapshot and every live input in one SQLite statement. This
 * gives an open report a single database snapshot even if a close/config edit
 * commits while the report is being assembled. */
export const allocationReportSql = `WITH income AS (
  SELECT id, coalesce(transaction_date, date(created_at, '+7 hours')) AS day, amount
  FROM expenses WHERE branch_id = ? AND type = 'INCOME'
    AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?
), jobs AS (
  SELECT id, date(completed_at, '+7 hours') AS day FROM work_orders
  WHERE branch_id = ? AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?
)
SELECT c.id AS closing_id, s.definition AS snapshot_definition, s.result AS snapshot_result,
  (SELECT json_array(id, period, revision, definition) FROM allocation_configs
    WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1) AS config,
  coalesce((SELECT json_group_array(json_array(id, day, amount)) FROM (SELECT id, day, amount FROM income ORDER BY id)), '[]') AS income,
  coalesce((SELECT json_group_array(json_array(id, day)) FROM (SELECT id, day FROM jobs ORDER BY id)), '[]') AS jobs
FROM (SELECT 1) singleton
LEFT JOIN monthly_closings c ON c.branch_id = ? AND c.period = ?
LEFT JOIN allocation_snapshots s ON s.closing_id = c.id`;

export function jakartaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

export async function getAllocationInputs(
  db: D1Database,
  branchId: number,
  period: string,
) {
  const [config, income, jobs] = await Promise.all([
    db
      .prepare(`SELECT id, period, revision, definition FROM allocation_configs WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1`)
      .bind(branchId, period)
      .first<{ id: number; period: string; revision: number; definition: string }>(),
    db
      .prepare(allocationIncomeSql)
      .bind(branchId, period)
      .first<{ value: string }>(),
    db
      .prepare(allocationJobsSql)
      .bind(branchId, period)
      .first<{ value: string }>(),
  ]);
  return {
    definition: config?.definition ?? null,
    configId: config?.id ?? null,
    configPeriod: config?.period ?? null,
    configRevision: config?.revision ?? null,
    revisionFingerprint: config ? JSON.stringify([config.id, config.period, config.revision]) : null,
    income: income?.value ?? "[]",
    jobs: jobs?.value ?? "[]",
  };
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
  db: D1Database,
  branchId: number,
  period: string,
  today = jakartaToday(),
) {
  const row = await db
    .prepare(allocationReportSql)
    .bind(branchId, period, branchId, period, branchId, period, branchId, period)
    .first<{
      closing_id: number | null;
      snapshot_definition: string | null;
      snapshot_result: string | null;
      config: string | null;
      income: string;
      jobs: string;
    }>();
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
  const configuration = JSON.parse(JSON.parse(row.config)[3]) as AllocationConfiguration;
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
  db: D1Database,
  branchId: number,
  userId: number,
  definition: AllocationConfiguration,
  expectedRevision: number | null,
) {
  validateAllocation(definition);
  const period = jakartaToday().slice(0, 7);
  const payload = JSON.stringify(definition);
  const guard = db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity, payload)
    SELECT ?, CASE WHEN ? = strftime('%Y-%m', 'now', '+7 hours') AND EXISTS (SELECT 1 FROM branches WHERE id = ?)
      AND NOT EXISTS (SELECT 1 FROM monthly_closings WHERE branch_id = ? AND period = ?)
      AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM allocation_configs WHERE branch_id = ? AND period = ?))
        OR EXISTS (SELECT 1 FROM allocation_configs WHERE branch_id = ? AND period = ? AND revision = ?))
      THEN 'UPDATE' ELSE NULL END, 'allocation_configs',
      json_object('branchId', ?, 'period', ?, 'before', (SELECT json(definition) FROM allocation_configs WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1), 'after', json(?))`,
    )
    .bind(
      userId,
      period,
      branchId,
      branchId,
      period,
      expectedRevision,
      branchId,
      period,
      branchId,
      period,
      expectedRevision,
      branchId,
      period,
      branchId,
      period,
      payload,
    );
  const write = db
    .prepare(
      `INSERT INTO allocation_configs (branch_id, period, definition, revision, updated_by)
    VALUES (?, ?, ?, 1, ?) ON CONFLICT(branch_id, period) DO UPDATE SET definition = excluded.definition,
    revision = allocation_configs.revision + 1, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(branchId, period, payload, userId);
  try {
    await db.batch([guard, write]);
    return true;
  } catch (error) {
    if (String(error).includes("NOT NULL constraint failed: audit_logs.action"))
      return false;
    throw error;
  }
}

export async function getAllocationEditor(
  db: D1Database,
  branchId: number,
  today = jakartaToday(),
) {
  const period = today.slice(0, 7);
  const current = await db
    .prepare(
      `SELECT definition, revision FROM allocation_configs WHERE branch_id = ? AND period = ?`,
    )
    .bind(branchId, period)
    .first<{ definition: string; revision: number }>();
  const inherited =
    current ??
    (await db
      .prepare(`${allocationDefinitionSql}`)
      .bind(branchId, period)
      .first<{ definition: string }>());
  return {
    period,
    revision: current?.revision ?? null,
    configuration: inherited
      ? (JSON.parse(inherited.definition) as AllocationConfiguration)
      : null,
  };
}
