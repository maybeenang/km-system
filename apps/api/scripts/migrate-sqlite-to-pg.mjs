import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import {
  API_ROOT,
  connectPgWithRetry,
  runPgMigrations,
} from "./migrate-pg.mjs";

const TABLES_IN_ORDER = [
  "roles",
  "permissions",
  "branches",
  "clients",
  "setting_keys",
  "automatic_closing_config",
  "password_recovery_rate_limits",
  "storage_blobs",
  "role_permissions",
  "users",
  "user_branches",
  "user_permissions",
  "auth_sessions",
  "password_change_challenges",
  "setting_values",
  "audit_logs",
  "automatic_closing_jobs",
  "allocation_configs",
  "attendances",
  "monthly_closings",
  "location_logs",
  "allocation_snapshots",
  "work_orders",
  "work_order_photos",
  "closing_work_order_snapshots",
  "expenses",
];

const SERIAL_TABLES = [
  "allocation_configs",
  "attendances",
  "audit_logs",
  "automatic_closing_jobs",
  "branches",
  "clients",
  "expenses",
  "location_logs",
  "monthly_closings",
  "permissions",
  "roles",
  "setting_keys",
  "setting_values",
  "users",
  "work_order_photos",
  "work_orders",
];

function parseSqliteArg() {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--sqlite");
  if (idx !== -1 && args[idx + 1]) {
    return path.resolve(args[idx + 1]);
  }
  if (process.env.SQLITE_PATH) {
    return path.resolve(process.env.SQLITE_PATH);
  }

  const d1Dir = path.join(
    API_ROOT,
    ".wrangler/state/v3/d1/miniflare-D1DatabaseObject",
  );
  if (!existsSync(d1Dir)) {
    throw new Error(`Direktori D1 lokal tidak ditemukan: ${d1Dir}`);
  }

  const candidates = readdirSync(d1Dir)
    .filter((file) => file.endsWith(".sqlite"))
    .map((file) => path.join(d1Dir, file));

  for (const candidate of candidates) {
    const probe = new DatabaseSync(candidate, { readOnly: true });
    try {
      const hasWo = probe
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'work_orders'",
        )
        .get();
      if (hasWo) return candidate;
    } finally {
      probe.close();
    }
  }

  throw new Error(
    `Tidak ada file .sqlite berisi tabel work_orders di ${d1Dir}`,
  );
}

function normalizeValue(val, pgType) {
  if (val === null || val === undefined) return null;

  if (pgType === "boolean") {
    if (typeof val === "boolean") return val;
    if (typeof val === "string") {
      const lowered = val.trim().toLowerCase();
      return lowered === "1" || lowered === "true" || lowered === "t";
    }
    return Number(val) !== 0;
  }

  if (pgType === "timestamp with time zone") {
    if (typeof val === "number") {
      return new Date(val > 1e12 ? val : val * 1000).toISOString();
    }
    const text = String(val).trim();
    if (!text) return null;
    const normalized =
      text.includes("T") ||
      text.endsWith("Z") ||
      /[+-]\d{2}:?\d{2}$/.test(text)
        ? text
        : `${text.replace(" ", "T")}Z`;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Timestamp SQLite tidak valid: "${text}"`);
    }
    return parsed.toISOString();
  }

  return val;
}

async function copyTable(sqlite, pgClient, tableName, pgColMap) {
  const sqliteCols = sqlite
    .prepare(`PRAGMA table_info("${tableName}")`)
    .all()
    .map((col) => col.name);
  const sqliteColSet = new Set(sqliteCols);

  const pgCols = pgColMap.get(tableName) ?? [];
  const commonCols = pgCols.filter((c) => sqliteColSet.has(c.columnName));
  if (commonCols.length === 0) return 0;

  const colListSql = commonCols.map((c) => `"${c.columnName}"`).join(", ");
  const rows = sqlite.prepare(`SELECT ${colListSql} FROM "${tableName}"`).all();
  if (rows.length === 0) return 0;

  const batchSize = 250;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const params = [];
    const valuesSql = [];

    for (const row of batch) {
      const placeholders = [];
      for (const col of commonCols) {
        params.push(normalizeValue(row[col.columnName], col.dataType));
        placeholders.push(`$${params.length}`);
      }
      valuesSql.push(`(${placeholders.join(", ")})`);
    }

    await pgClient.query(
      `INSERT INTO "${tableName}" (${colListSql}) VALUES ${valuesSql.join(", ")}`,
      params,
    );
  }

  return rows.length;
}

function getSqliteSummary(sqlite) {
  const counts = {};
  for (const table of TABLES_IN_ORDER) {
    const row = sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`)
      .get();
    counts[table] = Number(row.cnt);
  }

  const wo = sqlite
    .prepare(
      "SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS totalAmount FROM work_orders",
    )
    .get();
  const exp = sqlite
    .prepare(
      `SELECT
        COUNT(*) AS cnt,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS totalIncome,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS totalExpense
       FROM expenses`,
    )
    .get();
  const closing = sqlite
    .prepare(
      `SELECT
        COUNT(*) AS cnt,
        COALESCE(SUM(total_jobs), 0) AS totalJobs,
        COALESCE(SUM(total_income), 0) AS totalIncome,
        COALESCE(SUM(total_expense), 0) AS totalExpense,
        COALESCE(SUM(net_profit), 0) AS netProfit
       FROM monthly_closings`,
    )
    .get();

  return {
    counts,
    finance: {
      workOrdersCount: Number(wo.cnt),
      workOrdersTotalAmount: Number(wo.totalAmount),
      expensesCount: Number(exp.cnt),
      expensesTotalIncome: Number(exp.totalIncome),
      expensesTotalExpense: Number(exp.totalExpense),
      closingsCount: Number(closing.cnt),
      closingsTotalJobs: Number(closing.totalJobs),
      closingsTotalIncome: Number(closing.totalIncome),
      closingsTotalExpense: Number(closing.totalExpense),
      closingsNetProfit: Number(closing.netProfit),
    },
  };
}

async function getPgSummary(pgClient) {
  const counts = {};
  for (const table of TABLES_IN_ORDER) {
    const res = await pgClient.query(
      `SELECT COUNT(*)::int AS cnt FROM "${table}"`,
    );
    counts[table] = Number(res.rows[0].cnt);
  }

  const wo = (
    await pgClient.query(
      'SELECT COUNT(*)::bigint AS cnt, COALESCE(SUM(total_amount), 0)::bigint AS "totalAmount" FROM "work_orders"',
    )
  ).rows[0];
  const exp = (
    await pgClient.query(
      `SELECT
        COUNT(*)::bigint AS cnt,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0)::bigint AS "totalIncome",
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0)::bigint AS "totalExpense"
       FROM "expenses"`,
    )
  ).rows[0];
  const closing = (
    await pgClient.query(
      `SELECT
        COUNT(*)::bigint AS cnt,
        COALESCE(SUM(total_jobs), 0)::bigint AS "totalJobs",
        COALESCE(SUM(total_income), 0)::bigint AS "totalIncome",
        COALESCE(SUM(total_expense), 0)::bigint AS "totalExpense",
        COALESCE(SUM(net_profit), 0)::bigint AS "netProfit"
       FROM "monthly_closings"`,
    )
  ).rows[0];

  return {
    counts,
    finance: {
      workOrdersCount: Number(wo.cnt),
      workOrdersTotalAmount: Number(wo.totalAmount),
      expensesCount: Number(exp.cnt),
      expensesTotalIncome: Number(exp.totalIncome),
      expensesTotalExpense: Number(exp.totalExpense),
      closingsCount: Number(closing.cnt),
      closingsTotalJobs: Number(closing.totalJobs),
      closingsTotalIncome: Number(closing.totalIncome),
      closingsTotalExpense: Number(closing.totalExpense),
      closingsNetProfit: Number(closing.netProfit),
    },
  };
}

async function main() {
  const sqlitePath = parseSqliteArg();
  console.log(`SQLite source: ${sqlitePath}`);

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pgClient = await connectPgWithRetry();

  try {
    await runPgMigrations(pgClient);

    const colRes = await pgClient.query(`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `);
    const pgColMap = new Map();
    for (const row of colRes.rows) {
      if (!pgColMap.has(row.table_name)) pgColMap.set(row.table_name, []);
      pgColMap.get(row.table_name).push({
        columnName: row.column_name,
        dataType: row.data_type,
      });
    }

    await pgClient.query("BEGIN");
    try {
      const truncateSql = TABLES_IN_ORDER.map((t) => `"${t}"`).join(", ");
      await pgClient.query(
        `TRUNCATE TABLE ${truncateSql} RESTART IDENTITY CASCADE`,
      );

      for (const table of TABLES_IN_ORDER) {
        const inserted = await copyTable(sqlite, pgClient, table, pgColMap);
        console.log(`Copied ${table}: ${inserted} row(s)`);
      }

      for (const table of SERIAL_TABLES) {
        await pgClient.query(
          `SELECT setval(
            pg_get_serial_sequence($1, 'id'),
            COALESCE((SELECT MAX(id) FROM "${table}"), 1),
            (SELECT COUNT(*) > 0 FROM "${table}")
          )`,
          [table],
        );
      }

      await pgClient.query("COMMIT");
    } catch (err) {
      await pgClient.query("ROLLBACK");
      throw err;
    }

    const sqliteSummary = getSqliteSummary(sqlite);
    const pgSummary = await getPgSummary(pgClient);

    const mismatches = [];
    for (const table of TABLES_IN_ORDER) {
      if (sqliteSummary.counts[table] !== pgSummary.counts[table]) {
        mismatches.push(
          `Row count mismatch on ${table}: sqlite=${sqliteSummary.counts[table]} pg=${pgSummary.counts[table]}`,
        );
      }
    }

    for (const key of Object.keys(sqliteSummary.finance)) {
      if (sqliteSummary.finance[key] !== pgSummary.finance[key]) {
        mismatches.push(
          `Finance mismatch on ${key}: sqlite=${sqliteSummary.finance[key]} pg=${pgSummary.finance[key]}`,
        );
      }
    }

    console.log("Reconciliation counts:", JSON.stringify(pgSummary.counts));
    console.log("Reconciliation finance:", JSON.stringify(pgSummary.finance));

    if (mismatches.length > 0) {
      throw new Error(`Reconciliation failed:\n${mismatches.join("\n")}`);
    }

    console.log("Reconciliation PASSED: 100% match across all 26 tables and financial totals.");
  } finally {
    sqlite.close();
    await pgClient.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((err) => {
    console.error("SQLite -> PostgreSQL migration failed:", err);
    process.exit(1);
  });
}
