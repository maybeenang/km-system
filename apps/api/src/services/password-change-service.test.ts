// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { Hono } from "hono";
import { authMiddleware } from "../middlewares/auth";
import type { AppEnv } from "../types/env";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "./password-change-service";
import { verifyPassword } from "../lib/password";
import {
  allowPasswordRecovery,
  confirmPasswordRecovery,
  requestPasswordRecovery,
} from "./password-recovery-service";

const secret = "integration-test-secret";
let sqlite: InstanceType<typeof DatabaseSync>;
let db: D1Database;
let code: string;

function statement(query: string, values: unknown[] = []) {
  return {
    bind(...next: unknown[]) {
      return statement(query, next);
    },
    async first() {
      return sqlite.prepare(query).get(...values) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(query).all(...values) };
    },
    async raw() {
      const s = sqlite.prepare(query);
      s.setReturnArrays(true);
      return s.all(...values);
    },
    async run() {
      const result = sqlite.prepare(query).run(...values);
      return { meta: { changes: Number(result.changes) } };
    },
    execute() {
      const result = sqlite.prepare(query).run(...values);
      return { meta: { changes: Number(result.changes) } };
    },
  };
}
const sender = {
  async send(message: { text: string }) {
    code = message.text.match(/\b\d{6}\b/)?.[0] ?? "";
  },
};

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    INSERT INTO roles VALUES (1, 'owner');
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT DEFAULT 'Test', username TEXT DEFAULT 'test', phone TEXT, role_id INTEGER DEFAULT 1, email TEXT, password_hash TEXT NOT NULL, token_version INTEGER DEFAULT 0 NOT NULL, is_active INTEGER NOT NULL);
    CREATE TABLE auth_sessions (id TEXT PRIMARY KEY, user_id INTEGER, expires_at INTEGER);
    INSERT INTO auth_sessions VALUES ('test-session', 1, 9999999999);
    CREATE TABLE permissions (id INTEGER PRIMARY KEY, slug TEXT);
    CREATE TABLE role_permissions (role_id INTEGER, permission_id INTEGER);
    CREATE TABLE user_permissions (user_id INTEGER, permission_id INTEGER);
    CREATE TABLE user_branches (user_id INTEGER, branch_id INTEGER);
    CREATE TABLE password_change_challenges (user_id INTEGER PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, password_hash_at_issue TEXT, expires_at INTEGER NOT NULL, sent_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE audit_logs (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER);
    CREATE TABLE password_recovery_rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, attempts INTEGER NOT NULL);`);
  sqlite
    .prepare(
      "INSERT INTO users (id, email, password_hash, is_active) VALUES (1, ?, ?, 1)",
    )
    .run("test@example.com", bcrypt.hashSync("old-password", 4));
  db = {
    prepare: (query: string) => statement(query),
    batch: async (statements: Array<{ execute(): unknown }>) => {
      sqlite.exec("BEGIN");
      try {
        const result = statements.map((item) => item.execute());
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
  code = "";
});

describe("password recovery", () => {
  it("sends a code for a unique active email and resets the password once", async () => {
    await requestPasswordRecovery(db, sender, secret, "test@example.com");
    expect(code).toMatch(/^\d{6}$/);
    expect(
      await confirmPasswordRecovery(
        db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(true);
    expect(
      await confirmPasswordRecovery(
        db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(false);
    const user = sqlite
      .prepare("SELECT password_hash, token_version FROM users WHERE id = 1")
      .get() as { password_hash: string; token_version: number };
    expect(user.password_hash.startsWith("pbkdf2_sha256$")).toBe(true);
    expect((await verifyPassword("new-password", user.password_hash)).valid).toBe(
      true,
    );
    expect(user.token_version).toBe(1);
  });

  it("does not recover unknown, inactive, or ambiguous accounts", async () => {
    await requestPasswordRecovery(db, sender, secret, "missing@example.com");
    expect(code).toBe("");
    sqlite.exec("UPDATE users SET is_active = 0 WHERE id = 1");
    await requestPasswordRecovery(db, sender, secret, "test@example.com");
    expect(code).toBe("");
    sqlite.exec("UPDATE users SET is_active = 1 WHERE id = 1");
    await requestPasswordRecovery(db, sender, secret, "test@example.com");
    sqlite.exec(
      "INSERT INTO users (id, email, password_hash, is_active) VALUES (2, 'test@example.com', 'hash', 1)",
    );
    expect(
      await confirmPasswordRecovery(
        db,
        secret,
        "test@example.com",
        code,
        "new-password",
      ),
    ).toBe(false);
    code = "";
    await requestPasswordRecovery(db, sender, secret, "test@example.com");
    expect(code).toBe("");
  });

  it("limits attempts per IP and action and resets after the window", async () => {
    for (let i = 0; i < 10; i++)
      expect(
        await allowPasswordRecovery(db, secret, "127.0.0.1", "request"),
      ).toBe(true);
    expect(
      await allowPasswordRecovery(db, secret, "127.0.0.1", "request"),
    ).toBe(false);
    expect(
      await allowPasswordRecovery(db, secret, "127.0.0.2", "request"),
    ).toBe(true);
    expect(
      await allowPasswordRecovery(db, secret, "127.0.0.1", "confirm"),
    ).toBe(true);
    sqlite.exec("UPDATE password_recovery_rate_limits SET window_start = 0");
    expect(
      await allowPasswordRecovery(db, secret, "127.0.0.1", "request"),
    ).toBe(true);
  });
});
afterEach(() => sqlite.close());

async function issue() {
  const result = await requestPasswordChange(db, sender, secret, 1);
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
    app.get("/protected", authMiddleware, (c) => c.json({ ok: true }));
    const access = () =>
      app.request(
        "/protected",
        { headers: { Authorization: `Bearer ${token}` } },
        { DB: db, JWT_SECRET: secret },
      );
    expect((await access()).status).toBe(200);
    await issue();
    const row = sqlite
      .prepare(
        "SELECT code_hash FROM password_change_challenges WHERE user_id = 1",
      )
      .get() as { code_hash: string };
    expect(row.code_hash).not.toContain(code);
    expect(
      await confirmPasswordChange(db, secret, 1, code, "new-password-123"),
    ).toBe(true);
    const user = sqlite
      .prepare("SELECT password_hash, token_version FROM users WHERE id = 1")
      .get() as { password_hash: string; token_version: number };
    expect(user.password_hash.startsWith("pbkdf2_sha256$")).toBe(true);
    expect(
      (await verifyPassword("new-password-123", user.password_hash)).valid,
    ).toBe(true);
    expect(user.token_version).toBe(1);
    expect((await access()).status).toBe(401);
    expect(
      await confirmPasswordChange(db, secret, 1, code, "another-password"),
    ).toBe(false);
    expect(
      (
        sqlite
          .prepare(
            "SELECT count(*) AS n FROM audit_logs WHERE action = 'CHANGE_PASSWORD'",
          )
          .get() as { n: number }
      ).n,
    ).toBe(1);
  });
  it("enforces cooldown, attempt limit and expiry", async () => {
    await issue();
    expect((await requestPasswordChange(db, sender, secret, 1)).status).toBe(
      "cooldown",
    );
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++)
      expect(
        await confirmPasswordChange(db, secret, 1, wrong, "new-password"),
      ).toBe(false);
    expect(
      await confirmPasswordChange(db, secret, 1, code, "new-password"),
    ).toBe(false);
    sqlite.exec("UPDATE password_change_challenges SET sent_at = 0");
    await issue();
    sqlite.exec("UPDATE password_change_challenges SET expires_at = 0");
    expect(
      await confirmPasswordChange(db, secret, 1, code, "new-password"),
    ).toBe(false);
  });
  it("rejects a code when the email or password changed after issue", async () => {
    await issue();
    sqlite.exec("UPDATE users SET email = 'other@example.com' WHERE id = 1");
    expect(
      await confirmPasswordChange(db, secret, 1, code, "new-password"),
    ).toBe(false);
    sqlite.exec(
      "UPDATE users SET email = 'test@example.com', password_hash = 'changed' WHERE id = 1",
    );
    expect(
      await confirmPasswordChange(db, secret, 1, code, "new-password"),
    ).toBe(false);
  });
  it("handles missing email and failed provider without leaving an active code", async () => {
    sqlite.exec("UPDATE users SET email = NULL WHERE id = 1");
    expect((await requestPasswordChange(db, sender, secret, 1)).status).toBe(
      "no_email",
    );
    sqlite.exec("UPDATE users SET email = 'test@example.com' WHERE id = 1");
    expect(
      (
        await requestPasswordChange(
          db,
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
    expect(
      sqlite.prepare("SELECT * FROM password_change_challenges").get(),
    ).toBeUndefined();
  });
});
