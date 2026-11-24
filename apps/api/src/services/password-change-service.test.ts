import { afterEach, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { Hono } from "hono";
import { authMiddleware } from "../middlewares/auth";
import { verifyPassword } from "../lib/password";
import { createTestPg } from "../test-helpers/pglite";
import type { AppEnv } from "../types/env";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "./password-change-service";
import {
  allowPasswordRecovery,
  confirmPasswordRecovery,
  requestPasswordRecovery,
} from "./password-recovery-service";

const secret = "integration-test-secret";
let pg: Awaited<ReturnType<typeof createTestPg>>;
let code: string;

const sender = {
  async send(message: { text: string }) {
    code = message.text.match(/\b\d{6}\b/)?.[0] ?? "";
  },
};

beforeEach(async () => {
  pg = await createTestPg();
  await pg.pglite.exec("INSERT INTO roles (id, name) VALUES (1, 'owner')");
  await pg.pglite.query(
    "INSERT INTO users (id, name, username, email, password_hash, token_version, role_id, is_active) VALUES (1, 'Test', 'test', $1, $2, 0, 1, true)",
    ["test@example.com", bcrypt.hashSync("old-password", 4)],
  );
  await pg.pglite.exec(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ('test-session', 1, 9999999999)",
  );
  code = "";
});

afterEach(async () => {
  await pg.close();
});

describe("password recovery", () => {
  it("sends a code for a unique active email and resets the password once", async () => {
    await requestPasswordRecovery(pg.db, sender, secret, "test@example.com");
    expect(code).toMatch(/^\d{6}$/);
    expect(
      await confirmPasswordRecovery(
        pg.db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(true);
    expect(
      await confirmPasswordRecovery(
        pg.db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(false);
    const res = await pg.pglite.query<{
      password_hash: string;
      token_version: number;
    }>("SELECT password_hash, token_version FROM users WHERE id = 1");
    const user = res.rows[0];
    expect(user.password_hash.startsWith("pbkdf2_sha256$")).toBe(true);
    expect((await verifyPassword("new-password", user.password_hash)).valid).toBe(
      true,
    );
    expect(user.token_version).toBe(1);
  });

  it("does not recover unknown, inactive, or ambiguous accounts", async () => {
    await requestPasswordRecovery(pg.db, sender, secret, "missing@example.com");
    expect(code).toBe("");
    await pg.pglite.exec("UPDATE users SET is_active = false WHERE id = 1");
    await requestPasswordRecovery(pg.db, sender, secret, "test@example.com");
    expect(code).toBe("");
    await pg.pglite.exec("UPDATE users SET is_active = true WHERE id = 1");
    await requestPasswordRecovery(pg.db, sender, secret, "test@example.com");
    await pg.pglite.exec(
      "INSERT INTO users (id, name, username, email, password_hash, role_id, is_active) VALUES (2, 'Two', 'two', 'test@example.com', 'hash', 1, true)",
    );
    expect(
      await confirmPasswordRecovery(
        pg.db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(false);
    code = "";
    await requestPasswordRecovery(pg.db, sender, secret, "test@example.com");
    expect(code).toBe("");
  });

  it("limits attempts per IP and action and resets after the window", async () => {
    for (let i = 0; i < 10; i++)
      expect(
        await allowPasswordRecovery(pg.db, secret, "127.0.0.1", "request"),
      ).toBe(true);
    expect(
      await allowPasswordRecovery(pg.db, secret, "127.0.0.1", "request"),
    ).toBe(false);
    expect(
      await allowPasswordRecovery(pg.db, secret, "127.0.0.2", "request"),
    ).toBe(true);
    expect(
      await allowPasswordRecovery(pg.db, secret, "127.0.0.1", "confirm"),
    ).toBe(true);
    await pg.pglite.exec(
      "UPDATE password_recovery_rate_limits SET window_start = 0",
    );
    expect(
      await allowPasswordRecovery(pg.db, secret, "127.0.0.1", "request"),
    ).toBe(true);
  });
});

async function issue() {
  const result = await requestPasswordChange(pg.db, sender, secret, 1);
  expect(result.status).toBe("sent");
  expect(code).toMatch(/^\d{6}$/);
}

describe("password change verification", () => {
  it("uses a one-time code, changes password, invalidates old token and records audit", async () => {
    const token = await new SignJWT({
      sub: "1",
      type: "access",
      sid: "test-session",
      tokenVersion: 0,
      username: "test",
      name: "Test",
      roleId: 1,
      roleName: "owner",
      permissions: [],
      branchIds: [],
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));
    const app = new Hono<AppEnv>();
    app.use("*", async (c, next) => {
      c.set("db", c.env.__TEST_DB!);
      await next();
    });
    app.get("/protected", authMiddleware, (c) => c.json({ ok: true }));
    const access = () =>
      app.request(
        "/protected",
        { headers: { Authorization: `Bearer ${token}` } },
        { __TEST_DB: pg.db, JWT_SECRET: secret },
      );
    expect((await access()).status).toBe(200);
    await issue();
    const row = (
      await pg.pglite.query<{ code_hash: string }>(
        "SELECT code_hash FROM password_change_challenges WHERE user_id = 1",
      )
    ).rows[0];
    expect(row.code_hash).not.toContain(code);
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "new-password-123"),
    ).toBe(true);
    const user = (
      await pg.pglite.query<{ password_hash: string; token_version: number }>(
        "SELECT password_hash, token_version FROM users WHERE id = 1",
      )
    ).rows[0];
    expect(user.password_hash.startsWith("pbkdf2_sha256$")).toBe(true);
    expect(
      (await verifyPassword("new-password-123", user.password_hash)).valid,
    ).toBe(true);
    expect(user.token_version).toBe(1);
    expect((await access()).status).toBe(401);
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "another-password"),
    ).toBe(false);
    const audit = (
      await pg.pglite.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'CHANGE_PASSWORD'",
      )
    ).rows[0];
    expect(audit.n).toBe(1);
  });

  it("enforces cooldown, attempt limit and expiry", async () => {
    await issue();
    expect((await requestPasswordChange(pg.db, sender, secret, 1)).status).toBe(
      "cooldown",
    );
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++)
      expect(
        await confirmPasswordChange(pg.db, secret, 1, wrong, "new-password"),
      ).toBe(false);
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "new-password"),
    ).toBe(false);
    await pg.pglite.exec("UPDATE password_change_challenges SET sent_at = 0");
    await issue();
    await pg.pglite.exec(
      "UPDATE password_change_challenges SET expires_at = 0",
    );
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "new-password"),
    ).toBe(false);
  });

  it("rejects a code when the email or password changed after issue", async () => {
    await issue();
    await pg.pglite.exec(
      "UPDATE users SET email = 'other@example.com' WHERE id = 1",
    );
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "new-password"),
    ).toBe(false);
    await pg.pglite.exec(
      "UPDATE users SET email = 'test@example.com', password_hash = 'changed' WHERE id = 1",
    );
    expect(
      await confirmPasswordChange(pg.db, secret, 1, code, "new-password"),
    ).toBe(false);
  });

  it("handles missing email and failed provider without leaving an active code", async () => {
    await pg.pglite.exec("UPDATE users SET email = NULL WHERE id = 1");
    expect((await requestPasswordChange(pg.db, sender, secret, 1)).status).toBe(
      "no_email",
    );
    await pg.pglite.exec(
      "UPDATE users SET email = 'test@example.com' WHERE id = 1",
    );
    expect(
      (
        await requestPasswordChange(
          pg.db,
          {
            send: async () => {
              throw new Error("provider failed");
            },
          },
          secret,
          1,
        )
      ).status,
    ).toBe("delivery_failed");
    const left = await pg.pglite.query(
      "SELECT * FROM password_change_challenges",
    );
    expect(left.rows).toHaveLength(0);
  });
});
