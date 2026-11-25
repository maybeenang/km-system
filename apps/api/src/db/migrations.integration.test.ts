import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTestPg } from "../test-helpers/pglite";

describe("fresh database migrations and seed", () => {
  it("runs baseline PostgreSQL migrations and idempotent seed twice cleanly", async () => {
    const { pglite, close } = await createTestPg({ seed: true });
    try {
      const seed = readFileSync(new URL("./seed.sql", import.meta.url), "utf8");
      await pglite.exec(seed);

      const admin = await pglite.query<{ is_active: boolean; role: string }>(
        "SELECT u.is_active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username = 'superadmin'",
      );
      expect(admin.rows[0]).toEqual({ is_active: true, role: "super-admin" });

      const permCount = await pglite.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM permissions",
      );
      expect(permCount.rows[0].n).toBe(15);

      const userBranchCount = await pglite.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM user_branches ub JOIN users u ON u.id = ub.user_id WHERE u.username = 'superadmin' AND ub.branch_id = 1",
      );
      expect(userBranchCount.rows[0].n).toBe(1);

      const clientCount = await pglite.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM clients",
      );
      expect(clientCount.rows[0].n).toBe(0);

      const sysActor = await pglite.query<{ is_active: boolean; role: string }>(
        "SELECT u.is_active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username = '__system_automatic_closing__'",
      );
      expect(sysActor.rows[0]).toEqual({
        is_active: false,
        role: "system-automatic-closing",
      });
    } finally {
      await close();
    }
  });
});
