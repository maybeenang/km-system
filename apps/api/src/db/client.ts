import { Pool, types } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { Bindings } from "../types/env";

// Parse INT8 (count/bigint) and NUMERIC (sum of bigint) as JS number, and timestamps as UTC ISO strings.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));
types.setTypeParser(1184, (val: string) => new Date(val).toISOString());
types.setTypeParser(1114, (val: string) =>
  new Date(
    val.includes("T") || val.endsWith("Z")
      ? val
      : `${val.replace(" ", "T")}Z`,
  ).toISOString(),
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppDb = PgDatabase<any, Record<string, never>>;

export function createRequestDb(env: Bindings): {
  db: AppDb;
  close: () => Promise<void>;
} {
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Database connection is not configured");
  }

  const useSsl =
    !env.HYPERDRIVE &&
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1") &&
    !connectionString.includes("sslmode=disable");

  const pool = new Pool({
    connectionString,
    max: 2,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  return {
    db: drizzle(pool),
    close: () => pool.end(),
  };
}

export async function queryRows<T>(db: AppDb, query: SQL): Promise<T[]> {
  const res = (await db.execute(query)) as { rows?: T[] } | T[];
  return Array.isArray(res) ? res : (res.rows ?? []);
}

export async function queryFirst<T>(db: AppDb, query: SQL): Promise<T | null> {
  const rows = await queryRows<T>(db, query);
  return rows[0] ?? null;
}

export function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === "string") return direct;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === "string") return nested;
  }
  return undefined;
}
