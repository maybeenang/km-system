import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";

const { Client } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const API_ROOT = path.resolve(__dirname, "..");

export function loadDatabaseUrl() {
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv) return fromEnv;

  const devVarsPath = path.join(API_ROOT, ".dev.vars");
  if (existsSync(devVarsPath)) {
    const content = readFileSync(devVarsPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^DATABASE_URL\s*=\s*(.+)$/);
      if (match?.[1]) {
        return match[1].trim().replace(/^['"]|['"]$/g, "");
      }
    }
  }

  throw new Error(
    "DATABASE_URL tidak ditemukan di environment maupun apps/api/.dev.vars",
  );
}

export function createPgClient(connectionString = loadDatabaseUrl()) {
  const useSsl =
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1") &&
    !connectionString.includes("sslmode=disable");

  return new Client({
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
}

export async function connectPgWithRetry(
  connectionString = loadDatabaseUrl(),
  maxAttempts = 4,
  delayMs = 3000,
) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const client = createPgClient(connectionString);
    try {
      await client.connect();
      return client;
    } catch (err) {
      await client.end().catch(() => {});
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      const isTransient =
        message.includes("EMAXPOOLSREACHED") ||
        message.includes("timeout") ||
        message.includes("ECONNRESET") ||
        message.includes("ETIMEDOUT");
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      console.warn(
        `PG connect attempt ${attempt}/${maxAttempts} failed (${message}); retrying in ${delayMs}ms...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function runPgMigrations(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS "schema_migrations" (
      "name" text PRIMARY KEY NOT NULL,
      "applied_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  const appliedRes = await client.query('SELECT "name" FROM "schema_migrations"');
  const applied = new Set(appliedRes.rows.map((r) => r.name));

  const drizzleDir = path.join(API_ROOT, "drizzle");
  const files = readdirSync(drizzleDir)
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();

  const newlyApplied = [];
  for (const name of files) {
    if (applied.has(name)) continue;
    const rawSql = readFileSync(path.join(drizzleDir, name), "utf8");
    const statements = rawSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    await client.query("BEGIN");
    try {
      for (const stmt of statements) {
        await client.query(stmt);
      }
      await client.query(
        'INSERT INTO "schema_migrations" ("name") VALUES ($1) ON CONFLICT ("name") DO NOTHING',
        [name],
      );
      await client.query("COMMIT");
      newlyApplied.push(name);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }

  return { totalFiles: files.length, newlyApplied };
}

export async function runPgSeed(client) {
  const seedSql = readFileSync(path.join(API_ROOT, "src/db/seed.sql"), "utf8");
  await client.query("BEGIN");
  try {
    await client.query(seedSql);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

async function main() {
  const withSeed = process.argv.includes("--seed");
  const client = await connectPgWithRetry();
  try {
    const result = await runPgMigrations(client);
    console.log(
      `Migrations checked (${result.totalFiles} file(s)), applied: ${
        result.newlyApplied.length ? result.newlyApplied.join(", ") : "none"
      }`,
    );
    if (withSeed) {
      await runPgSeed(client);
      console.log("Seed SQL applied idempotently.");
    }
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((err) => {
    console.error("PostgreSQL migration failed:", err);
    process.exit(1);
  });
}
