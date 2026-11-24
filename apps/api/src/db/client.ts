import { Pool, types } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { Bindings } from "../types/env";

// Normalize Postgres TIMESTAMPTZ/TIMESTAMP strings (e.g. "2026-11-24 14:30:00+00") to UTC ISO strings.
export function normalizePgTimestamp(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return val;

  let normalized = trimmed
    .replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T")
    .replace(/(\.\d{3})\d+/, "$1");

  if (/^\d{4}-\d{2}-\d{2}T/.test(normalized)) {
    if (/[+-]\d{2}$/.test(normalized)) {
      normalized = `${normalized}:00`;
    } else if (/([+-]\d{2})(\d{2})$/.test(normalized)) {
      normalized = normalized.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
    } else if (!/(?:[Zz]|[+-]\d{2}:\d{2})$/.test(normalized)) {
      normalized = `${normalized}Z`;
    }
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? val : parsed.toISOString();
}

// Parse INT8 (count/bigint) and NUMERIC (sum of bigint) as JS number, and timestamps as UTC ISO strings.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));
types.setTypeParser(1184, normalizePgTimestamp);
types.setTypeParser(1114, normalizePgTimestamp);

type QueryTypesOverride = {
  getTypeParser?: (typeId: number, format?: string) => unknown;
};

type QueryConfigLike = {
  types?: QueryTypesOverride;
};

function patchQueryConfig<T>(configOrText: T): T {
  if (!configOrText || typeof configOrText !== "object") return configOrText;
  const config = configOrText as QueryConfigLike;
  const originalGetTypeParser = config.types?.getTypeParser;
  if (typeof originalGetTypeParser !== "function") return configOrText;

  return {
    ...config,
    types: {
      ...config.types,
      getTypeParser: (typeId: number, format?: string) => {
        if (typeId === types.builtins.TIMESTAMPTZ || typeId === types.builtins.TIMESTAMP) {
          return normalizePgTimestamp;
        }
        return originalGetTypeParser(typeId, format);
      },
    },
  } as T;
}

const wrappedClients = new WeakSet<object>();

function wrapClientQuery<T extends { query: (...args: unknown[]) => unknown }>(
  client: T,
): T {
  if (wrappedClients.has(client)) return client;
  wrappedClients.add(client);
  const originalQuery = client.query.bind(client);
  client.query = ((...args: unknown[]) => {
    if (args.length > 0) {
      args[0] = patchQueryConfig(args[0]);
    }
    return originalQuery(...args);
  }) as T["query"];
  return client;
}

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

  const originalPoolQuery = pool.query.bind(pool) as (...args: unknown[]) => unknown;
  pool.query = ((...args: unknown[]) => {
    if (args.length > 0) {
      args[0] = patchQueryConfig(args[0]);
    }
    return originalPoolQuery(...args);
  }) as typeof pool.query;

  const originalConnect = pool.connect.bind(pool) as (
    callback?: (err: Error | undefined, client: unknown, done: (release?: unknown) => void) => void,
  ) => unknown;
  pool.connect = ((callback?: (err: Error | undefined, client: unknown, done: (release?: unknown) => void) => void) => {
    if (typeof callback === "function") {
      return originalConnect((err, client, done) => {
        if (client && typeof client === "object" && "query" in client) {
          wrapClientQuery(client as { query: (...args: unknown[]) => unknown });
        }
        callback(err, client, done);
      });
    }
    return (originalConnect() as Promise<{ query: (...args: unknown[]) => unknown }>).then(
      (client) => wrapClientQuery(client),
    );
  }) as typeof pool.connect;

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
