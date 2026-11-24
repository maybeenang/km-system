import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("hashes and verifies PBKDF2 passwords without requesting rehash", async () => {
    const hash = await hashPassword("secret-123");
    expect(hash.startsWith("pbkdf2_sha256$100000$")).toBe(true);
    await expect(verifyPassword("secret-123", hash)).resolves.toEqual({
      valid: true,
      needsRehash: false,
    });
    await expect(verifyPassword("wrong-123", hash)).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("verifies legacy bcrypt hashes and flags valid logins for rehash", async () => {
    const legacyHash = bcrypt.hashSync("legacy-pass", 4);
    await expect(verifyPassword("legacy-pass", legacyHash)).resolves.toEqual({
      valid: true,
      needsRehash: true,
    });
    await expect(verifyPassword("wrong-pass", legacyHash)).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("rejects disabled, malformed, or out-of-range hashes", async () => {
    await expect(verifyPassword("any", "!disabled")).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
    await expect(
      verifyPassword("any", "pbkdf2_sha256$600000$abcd$ef01"),
    ).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
    await expect(
      verifyPassword("any", "pbkdf2_sha256$100000$zz$ef01"),
    ).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });
});
