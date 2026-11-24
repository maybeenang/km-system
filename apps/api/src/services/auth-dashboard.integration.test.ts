import { afterAll, beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { createTestPg } from "../test-helpers/pglite";
import { authenticateUser } from "./auth-service";
import { getDashboardWorkSummary } from "./dashboard-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;

beforeAll(async () => {
  pg = await createTestPg();
  const hash = bcrypt.hashSync("password123", 4);
  await pg.pglite.exec(`
    INSERT INTO roles (id, name) VALUES (1, 'owner');
    INSERT INTO branches (id, name) VALUES (1, 'Cabang 1'), (2, 'Cabang 2');
  `);
  const insert =
    "INSERT INTO users (id, name, username, phone, email, password_hash, token_version, role_id, is_active) VALUES ($1, $2, $3, $4, $5, $6, 0, 1, $7)";
  await pg.pglite.query(insert, [1, "Satu", "satu", "081111", "one@example.com", hash, true]);
  await pg.pglite.query(insert, [2, "Dua", "dua", "082222", "two@example.com", hash, true]);
  await pg.pglite.query(insert, [3, "Tiga", "tiga", "083333", "two@example.com", hash, true]);
  await pg.pglite.query(insert, [4, "Nonaktif", "inactive", "084444", "inactive@example.com", hash, false]);
  await pg.pglite.exec(`
    INSERT INTO user_branches (user_id, branch_id) VALUES (1, 1), (2, 1), (3, 2);
    INSERT INTO work_orders (id, branch_id, created_by, assigned_to, work_status, completed_at) VALUES
      (1, 1, 1, 1, 'DONE', '2026-11-01T01:00:00Z'),
      (2, 1, 2, 2, 'DONE', '2026-11-01T18:00:00Z'),
      (3, 2, 3, 3, 'DONE', '2026-11-02T01:00:00Z'),
      (4, 1, 1, 1, 'DONE', '2026-10-01T01:00:00Z'),
      (5, 1, 1, 1, 'DONE', '2026-11-21T01:00:00Z'),
      (6, 1, 1, 1, 'DOING', NULL);
  `);
});

afterAll(async () => {
  await pg.close();
});

describe("login identifiers", () => {
  it("accepts username, case-insensitive email and registered phone", async () => {
    for (const value of ["satu", "ONE@EXAMPLE.COM", " 081111 "])
      expect((await authenticateUser(pg.db, value, "password123"))?.id).toBe(1);
  });
  it("rejects duplicate email, inactive users and wrong passwords", async () => {
    expect(
      await authenticateUser(pg.db, "two@example.com", "password123"),
    ).toBeNull();
    expect(
      await authenticateUser(pg.db, "inactive@example.com", "password123"),
    ).toBeNull();
    expect(await authenticateUser(pg.db, "081111", "wrong")).toBeNull();
    expect(await authenticateUser(pg.db, "  ", "password123")).toBeNull();
    await pg.pglite.query("UPDATE users SET phone = '081111' WHERE id = 2");
    expect(await authenticateUser(pg.db, "081111", "password123")).toBeNull();
  });
  it("keeps exact username login working when another account uses it as a phone", async () => {
    await pg.pglite.query("UPDATE users SET phone = 'satu' WHERE id = 2");
    expect((await authenticateUser(pg.db, "satu", "password123"))?.id).toBe(1);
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
    const report = await getDashboardWorkSummary(pg.db, params);
    expect(report.days).toEqual([
      { date: "2026-11-01", completed: 1 },
      { date: "2026-11-02", completed: 1 },
    ]);
    expect(report.employees).toEqual([
      { userId: 2, name: "Dua", completed: 1 },
      { userId: 1, name: "Satu", completed: 1 },
    ]);
    expect(
      (await getDashboardWorkSummary(pg.db, { ...params, branchId: 2 })).days,
    ).toEqual([]);
  });
  it("limits users without team access to their own work and omits team rankings", async () => {
    const report = await getDashboardWorkSummary(pg.db, {
      ...params,
      canViewTeam: false,
    });
    expect(report.days).toEqual([{ date: "2026-11-01", completed: 1 }]);
    expect(report.employees).toEqual([]);
    expect(
      (await getDashboardWorkSummary(pg.db, { ...params, branchIds: [] })).days,
    ).toEqual([]);
  });
});
