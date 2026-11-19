// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/d1";
import { authenticateUser } from "./auth-service";
import { getDashboardWorkSummary } from "./dashboard-service";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, username TEXT, phone TEXT, email TEXT, password_hash TEXT, token_version INTEGER, role_id INTEGER, is_active INTEGER);
  CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT);
  CREATE TABLE permissions (id INTEGER PRIMARY KEY, slug TEXT);
  CREATE TABLE role_permissions (role_id INTEGER, permission_id INTEGER);
  CREATE TABLE user_permissions (user_id INTEGER, permission_id INTEGER);
  CREATE TABLE user_branches (user_id INTEGER, branch_id INTEGER);
  CREATE TABLE work_orders (id INTEGER PRIMARY KEY, branch_id INTEGER, assigned_to INTEGER, created_by INTEGER, work_status TEXT, completed_at TEXT);
  INSERT INTO roles VALUES (1, 'owner');
  INSERT INTO user_branches VALUES (1, 1), (2, 1), (3, 2);
  INSERT INTO work_orders VALUES
    (1, 1, 1, 1, 'DONE', '2026-11-01 01:00:00'),
    (2, 1, 2, 2, 'DONE', '2026-11-01 18:00:00'),
    (3, 2, 3, 3, 'DONE', '2026-11-02 01:00:00'),
    (4, 1, 1, 1, 'DONE', '2026-10-01 01:00:00'),
    (5, 1, 1, 1, 'DONE', '2026-11-21 01:00:00'),
    (6, 1, 1, 1, 'DOING', NULL);`);
const insert = sqlite.prepare(
  "INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?)",
);
const hash = bcrypt.hashSync("password123", 4);
insert.run(1, "Satu", "satu", "081111", "one@example.com", hash, 1);
insert.run(2, "Dua", "dua", "082222", "two@example.com", hash, 1);
insert.run(3, "Tiga", "tiga", "083333", "two@example.com", hash, 1);
insert.run(
  4,
  "Nonaktif",
  "inactive",
  "084444",
  "inactive@example.com",
  hash,
  0,
);
const d1 = {
  prepare(query: string) {
    return {
      bind(...values: unknown[]) {
        return {
          async raw() {
            const statement = sqlite.prepare(query);
            statement.setReturnArrays(true);
            return statement.all(...values);
          },
        };
      },
    };
  },
} as unknown as D1Database;
const db = drizzle(d1);
afterAll(() => sqlite.close());

describe("login identifiers", () => {
  it("accepts username, case-insensitive email and registered phone", async () => {
    for (const value of ["satu", "ONE@EXAMPLE.COM", " 081111 "])
      expect((await authenticateUser(db, value, "password123"))?.id).toBe(1);
  });
  it("rejects duplicate email, inactive users and wrong passwords", async () => {
    expect(
      await authenticateUser(db, "two@example.com", "password123"),
    ).toBeNull();
    expect(
      await authenticateUser(db, "inactive@example.com", "password123"),
    ).toBeNull();
    expect(await authenticateUser(db, "081111", "wrong")).toBeNull();
    expect(await authenticateUser(db, "  ", "password123")).toBeNull();
    sqlite.prepare("UPDATE users SET phone = '081111' WHERE id = 2").run();
    expect(await authenticateUser(db, "081111", "password123")).toBeNull();
  });
  it("keeps exact username login working when another account uses it as a phone", async () => {
    sqlite.prepare("UPDATE users SET phone = 'satu' WHERE id = 2").run();
    expect((await authenticateUser(db, "satu", "password123"))?.id).toBe(1);
  });
});

describe("dashboard work summary", () => {
  const params = {
    today: "2026-11-19",
    branchIds: [1],
    canViewAllBranches: false,
    canViewTeam: true,
    userId: 1,
  };
  it("groups completed work by Jakarta date and assignee within branch scope", async () => {
    const report = await getDashboardWorkSummary(db, params);
    expect(report.days).toEqual([
      { date: "2026-11-01", completed: 1 },
      { date: "2026-11-02", completed: 1 },
    ]);
    expect(report.employees).toEqual([
      { userId: 2, name: "Dua", completed: 1 },
      { userId: 1, name: "Satu", completed: 1 },
    ]);
    expect(
      (await getDashboardWorkSummary(db, { ...params, branchId: 2 })).days,
    ).toEqual([]);
  });
  it("limits users without team access to their own work and omits team rankings", async () => {
    const report = await getDashboardWorkSummary(db, {
      ...params,
      canViewTeam: false,
    });
    expect(report.days).toEqual([{ date: "2026-11-01", completed: 1 }]);
    expect(report.employees).toEqual([]);
    expect(
      (await getDashboardWorkSummary(db, { ...params, branchIds: [] })).days,
    ).toEqual([]);
  });
});
