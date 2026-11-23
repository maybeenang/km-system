import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dbDir = resolve(apiDir, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const files = readdirSync(dbDir).filter((file) => file.endsWith(".sqlite"));
if (files.length !== 1) throw new Error("Database D1 lokal tidak dapat ditentukan secara unik.");
const db = new DatabaseSync(resolve(dbDir, files[0]), { readOnly: true });
const rows = (sql) => db.prepare(sql).all();
const quote = (value) => value === null ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
const insert = (table, columns, values, condition) =>
  `INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) SELECT ${values.join(", ")} WHERE ${condition};`;
const q = quote;
const lines = [
  "-- PRIVATE: berisi hash password dan informasi pengguna. Jangan commit atau bagikan secara publik.",
  "-- Jalankan setelah seluruh migrasi pada database baru, tanpa menjalankan seed.sql terlebih dahulu.",
  "-- Baris yang sudah ada dipertahankan; file ini tidak menyelaraskan database yang sudah dipakai.",
];

db.exec("BEGIN");
try {
  const branches = rows("SELECT name, sort_order FROM branches ORDER BY id");
  if (new Set(branches.map((branch) => branch.name)).size !== branches.length)
    throw new Error("Nama cabang duplikat; pemetaan seed tidak aman.");
  for (const row of rows("SELECT name, description FROM roles WHERE name <> 'system-automatic-closing' ORDER BY id"))
    lines.push(insert("roles", ["name", "description"], [q(row.name), q(row.description)], `NOT EXISTS (SELECT 1 FROM roles WHERE name = ${q(row.name)})`));
  for (const row of rows("SELECT slug, description FROM permissions ORDER BY id"))
    lines.push(insert("permissions", ["slug", "description"], [q(row.slug), q(row.description)], `NOT EXISTS (SELECT 1 FROM permissions WHERE slug = ${q(row.slug)})`));
  for (const row of rows("SELECT r.name role, p.slug permission FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id ORDER BY r.name, p.slug"))
    lines.push(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r JOIN permissions p ON p.slug = ${q(row.permission)} WHERE r.name = ${q(row.role)};`);
  for (const row of branches)
    lines.push(insert("branches", ["name", "sort_order"], [q(row.name), q(row.sort_order)], `NOT EXISTS (SELECT 1 FROM branches WHERE name = ${q(row.name)})`));
  for (const row of rows("SELECT u.name, u.username, u.phone, u.email, u.password_hash, u.is_active, r.name role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username <> '__system_automatic_closing__' ORDER BY u.id"))
    lines.push(`INSERT OR IGNORE INTO users (name, username, phone, email, password_hash, is_active, role_id) SELECT ${q(row.name)}, ${q(row.username)}, ${q(row.phone)}, ${q(row.email)}, ${q(row.password_hash)}, ${q(row.is_active)}, r.id FROM roles r WHERE r.name = ${q(row.role)};`);
  for (const row of rows("SELECT u.username, b.name branch FROM user_branches ub JOIN users u ON u.id = ub.user_id JOIN branches b ON b.id = ub.branch_id ORDER BY u.username, b.name"))
    lines.push(`INSERT OR IGNORE INTO user_branches (user_id, branch_id) SELECT u.id, b.id FROM users u JOIN branches b ON b.name = ${q(row.branch)} WHERE u.username = ${q(row.username)};`);
  for (const row of rows("SELECT u.username, p.slug permission FROM user_permissions up JOIN users u ON u.id = up.user_id JOIN permissions p ON p.id = up.permission_id ORDER BY u.username, p.slug"))
    lines.push(`INSERT OR IGNORE INTO user_permissions (user_id, permission_id) SELECT u.id, p.id FROM users u JOIN permissions p ON p.slug = ${q(row.permission)} WHERE u.username = ${q(row.username)};`);
  for (const row of rows('SELECT key, label, type, "group", default_value, description, is_system, is_locked FROM setting_keys ORDER BY id'))
    lines.push(insert("setting_keys", ["key", "label", "type", '"group"', "default_value", "description", "is_system", "is_locked"], [q(row.key), q(row.label), q(row.type), q(row.group), q(row.default_value), q(row.description), q(row.is_system), q(row.is_locked)], `NOT EXISTS (SELECT 1 FROM setting_keys WHERE key = ${q(row.key)})`));
  for (const row of rows("SELECT k.key, b.name branch, v.value FROM setting_values v JOIN setting_keys k ON k.id = v.setting_key_id LEFT JOIN branches b ON b.id = v.branch_id ORDER BY v.id")) {
    const branch = row.branch === null ? "NULL" : `(SELECT id FROM branches WHERE name = ${q(row.branch)})`;
    lines.push(`INSERT OR IGNORE INTO setting_values (setting_key_id, branch_id, value) SELECT k.id, ${branch}, ${q(row.value)} FROM setting_keys k WHERE k.key = ${q(row.key)} AND NOT EXISTS (SELECT 1 FROM setting_values v WHERE v.setting_key_id = k.id AND v.branch_id IS ${branch});`);
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.close();
}
const outputDir = resolve(apiDir, ".private");
mkdirSync(outputDir, { recursive: true, mode: 0o700 });
chmodSync(outputDir, 0o700);
const output = resolve(outputDir, "bootstrap.sql");
writeFileSync(output, `${lines.join("\n")}\n`, { mode: 0o600 });
chmodSync(output, 0o600);
console.log(`Seed pribadi dibuat di ${output}.`);
