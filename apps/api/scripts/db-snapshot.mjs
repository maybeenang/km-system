import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const d1Dir = resolve(
  apiDir,
  ".wrangler/state/v3/d1/miniflare-D1DatabaseObject",
);
const snapshotsDir = resolve(apiDir, ".private/snapshots");

const COUNT_TABLES = [
  "branches",
  "users",
  "user_branches",
  "roles",
  "permissions",
  "clients",
  "work_orders",
  "expenses",
  "monthly_closings",
  "d1_migrations",
];

function parseArgs(argv) {
  const command = argv[0];
  let name = "pre-migration-frozen";
  let force = false;
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === "--name" && argv[i + 1]) {
      name = argv[++i];
    } else if (argv[i] === "--force") {
      force = true;
    } else {
      throw new Error(`Argumen tidak dikenal: ${argv[i]}`);
    }
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
    throw new Error(`Nama snapshot tidak valid: ${name}`);
  }
  return { command, name, force };
}

function findLocalD1Sqlite(fallbackFilename) {
  if (!existsSync(d1Dir)) {
    mkdirSync(d1Dir, { recursive: true });
  }
  const files = readdirSync(d1Dir).filter((f) => f.endsWith(".sqlite"));
  if (files.length === 1) return resolve(d1Dir, files[0]);
  if (files.length === 0 && fallbackFilename) {
    return resolve(d1Dir, fallbackFilename);
  }
  throw new Error(
    `Database D1 lokal tidak dapat ditentukan secara unik di ${d1Dir} (ditemukan: ${files.join(", ") || "tidak ada"})`,
  );
}

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function checkIntegrityAndCounts(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const integrity = db.prepare("PRAGMA integrity_check").all();
    const ok =
      integrity.length === 1 && integrity[0]?.integrity_check === "ok";
    if (!ok) {
      throw new Error(
        `PRAGMA integrity_check gagal: ${JSON.stringify(integrity)}`,
      );
    }
    const fk = db.prepare("PRAGMA foreign_key_check").all();
    if (fk.length > 0) {
      throw new Error(`PRAGMA foreign_key_check gagal: ${JSON.stringify(fk)}`);
    }
    const counts = {};
    for (const table of COUNT_TABLES) {
      const exists = db
        .prepare(
          "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(table);
      counts[table] = exists
        ? Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n)
        : null;
    }
    return counts;
  } finally {
    db.close();
  }
}

function freezeSnapshot(name, force) {
  const sourcePath = findLocalD1Sqlite();
  checkIntegrityAndCounts(sourcePath);

  mkdirSync(snapshotsDir, { recursive: true, mode: 0o700 });
  chmodSync(snapshotsDir, 0o700);

  const snapPath = resolve(snapshotsDir, `${name}.sqlite`);
  const metaPath = resolve(snapshotsDir, `${name}.meta.json`);
  if (existsSync(snapPath)) {
    if (!force) {
      throw new Error(
        `Snapshot '${name}' sudah dibekukan di ${snapPath}. Gunakan --name lain atau --force untuk menimpa.`,
      );
    }
    chmodSync(snapPath, 0o600);
    rmSync(snapPath, { force: true });
  }

  const db = new DatabaseSync(sourcePath);
  try {
    db.exec(`VACUUM INTO '${snapPath.replaceAll("'", "''")}';`);
  } finally {
    db.close();
  }

  chmodSync(snapPath, 0o400);
  const counts = checkIntegrityAndCounts(snapPath);
  const sha256 = sha256File(snapPath);
  const { size } = statSync(snapPath);

  const meta = {
    name,
    createdAt: new Date().toISOString(),
    sourceFile: basename(sourcePath),
    sha256,
    sizeBytes: size,
    counts,
  };
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, {
    mode: 0o600,
  });
  chmodSync(metaPath, 0o600);

  console.log(`Snapshot dibekukan (read-only 0400): ${snapPath}`);
  console.log(`Metadata: ${metaPath}`);
  console.log(`SHA-256: ${sha256}`);
  console.log(`Counts:`, counts);
}

function restoreSnapshot(name) {
  const snapPath = resolve(snapshotsDir, `${name}.sqlite`);
  const metaPath = resolve(snapshotsDir, `${name}.meta.json`);
  if (!existsSync(snapPath) || !existsSync(metaPath)) {
    throw new Error(`Snapshot '${name}' tidak ditemukan di ${snapshotsDir}`);
  }

  const meta = JSON.parse(readFileSync(metaPath, "utf8"));
  const actualHash = sha256File(snapPath);
  if (actualHash !== meta.sha256) {
    throw new Error(
      `Checksum snapshot '${name}' tidak cocok (expected ${meta.sha256}, actual ${actualHash})`,
    );
  }
  checkIntegrityAndCounts(snapPath);

  const targetPath = findLocalD1Sqlite(meta.sourceFile);
  for (const suffix of ["-wal", "-shm"]) {
    rmSync(`${targetPath}${suffix}`, { force: true });
  }
  if (existsSync(targetPath)) {
    chmodSync(targetPath, 0o600);
  }
  copyFileSync(snapPath, targetPath);
  chmodSync(targetPath, 0o600);

  const counts = checkIntegrityAndCounts(targetPath);
  if (JSON.stringify(counts) !== JSON.stringify(meta.counts)) {
    throw new Error(
      `Jumlah baris setelah restore tidak cocok dengan metadata: ${JSON.stringify(counts)}`,
    );
  }

  console.log(`Database D1 lokal dipulihkan dari snapshot '${name}': ${targetPath}`);
  console.log(`Integrity check: ok | Foreign key check: []`);
  console.log(`Counts:`, counts);
}

const { command, name, force } = parseArgs(process.argv.slice(2));
if (command === "freeze") {
  freezeSnapshot(name, force);
} else if (command === "restore") {
  restoreSnapshot(name);
} else {
  console.error(
    "Penggunaan: node scripts/db-snapshot.mjs <freeze|restore> [--name <label>] [--force]",
  );
  process.exit(1);
}
