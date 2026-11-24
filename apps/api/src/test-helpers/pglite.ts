import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { AppDb } from "../db/client";

export async function createTestPg(options: { seed?: boolean } = {}) {
  const pglite = new PGlite({
    parsers: {
      20: (val: string) => Number(val),
      1700: (val: string) => Number(val),
      1184: (val: string) => new Date(val).toISOString(),
      1114: (val: string) =>
        new Date(
          val.includes("T") || val.endsWith("Z")
            ? val
            : `${val.replace(" ", "T")}Z`,
        ).toISOString(),
    },
  });

  const directory = new URL("../../drizzle/", import.meta.url);
  const files = readdirSync(directory)
    .filter((name: string) => /^\d+.*\.sql$/.test(name))
    .sort();
  for (const name of files) {
    await pglite.exec(readFileSync(new URL(name, directory), "utf8"));
  }

  if (options.seed) {
    await pglite.exec(
      readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8"),
    );
  }

  const db = drizzle(pglite) as unknown as AppDb;
  return {
    pglite,
    db,
    close: () => pglite.close(),
  };
}
