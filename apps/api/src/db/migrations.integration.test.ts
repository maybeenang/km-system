// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
// @ts-expect-error Workers typecheck does not include Node's built-in filesystem types.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("fresh database migrations and seed", () => {
  it("migrates existing pre-0003 jobs and creates a usable idempotent seed after all migrations", () => {
    const sqlite = new DatabaseSync(":memory:");
    try {
      const directory = new URL("../../drizzle/", import.meta.url);
      const files = readdirSync(directory).filter((name: string) => /^\d+.*\.sql$/.test(name)).sort();
      for (const name of files) {
        if (name.startsWith("0003_")) sqlite.exec(`INSERT INTO roles(id,name) VALUES(88,'legacy'); INSERT INTO users(id,name,username,password_hash,role_id,is_active) VALUES(88,'Legacy','legacy','hash',88,1); INSERT INTO branches(id,name) VALUES(88,'Legacy'); INSERT INTO clients(id,name) VALUES(88,'Legacy'); INSERT INTO work_orders(id,branch_id,client_id,created_by,plate_number,total_amount,payment_status,work_status) VALUES(88,88,88,88,'TEST',100,'NA','ASSIGNED');`);
        sqlite.exec(readFileSync(new URL(name, directory), "utf8"));
      }
      const seed = readFileSync(new URL("./seed.sql", import.meta.url), "utf8");
      sqlite.exec(seed); sqlite.exec(seed);
      expect(sqlite.prepare("SELECT reject_reason FROM work_orders WHERE id=88").get()?.reject_reason).toBeNull();
      expect(sqlite.prepare("SELECT u.is_active, r.name AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username='superadmin'").get()).toMatchObject({ is_active: 1, role: "super-admin" });
      expect(sqlite.prepare("SELECT count(*) AS n FROM permissions").get()?.n).toBe(14);
      expect(sqlite.prepare("SELECT count(*) AS n FROM user_branches ub JOIN users u ON u.id=ub.user_id WHERE u.username='superadmin' AND ub.branch_id=1").get()?.n).toBe(1);
      const demo = readFileSync(new URL("./seed-demo.sql", import.meta.url), "utf8");
      sqlite.exec(demo); sqlite.exec(demo);
      expect(sqlite.prepare("SELECT count(*) AS n FROM work_orders WHERE id BETWEEN 900001 AND 900090").get()?.n).toBe(90);
      expect(sqlite.prepare("SELECT count(*) AS n FROM work_orders w JOIN users u ON u.id=w.created_by WHERE w.id BETWEEN 900001 AND 900090 AND u.username <> 'superadmin'").get()?.n).toBe(0);
      expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally { sqlite.close(); }
  });
});
