import { describe, expect, it } from "vitest";
import {
  generateTemporaryPassword,
  hashPassword,
  isArgon2idHash,
  needsRehash,
  passwordPolicyError,
  verifyPassword,
} from "../../src/lib/password.js";

describe("password hashing", () => {
  it("produces Argon2id PHC strings with the configured cost and a random salt", async () => {
    const a = await hashPassword("correct horse battery staple");
    const b = await hashPassword("correct horse battery staple");
    expect(a.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(isArgon2idHash(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(a).not.toContain("correct horse");
  });

  it("verifies the right password and rejects others", async () => {
    const h = await hashPassword("una-password-molto-lunga");
    expect(await verifyPassword(h, "una-password-molto-lunga")).toBe(true);
    expect(await verifyPassword(h, "una-password-molto-lungA")).toBe(false);
    expect(await verifyPassword("not-a-hash", "x")).toBe(false);
  });

  it("flags weaker parameters for rehash", async () => {
    expect(needsRehash(await hashPassword("abcdefghijklmn"))).toBe(false);
    expect(needsRehash("$argon2id$v=19$m=4096,t=1,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaA")).toBe(true);
    expect(needsRehash("garbage")).toBe(true);
  });
});

describe("password policy", () => {
  it.each([
    ["short1", "vesper", /almeno 12/],
    ["vesper-is-the-best", "vesper", /username/],
    ["aaaaaaaaaaaaab", "x", /ripetitiva/],
    ["minecraft1234", "x", /comune/],
  ])("rejects %s", (pw, user, msg) => {
    expect(passwordPolicyError(pw, user)).toMatch(msg);
  });

  it("accepts a long unique passphrase and generated temporary passwords", () => {
    expect(passwordPolicyError("cenere e fuoco sotto la citta", "vesper")).toBeNull();
    for (let i = 0; i < 50; i++) expect(passwordPolicyError(generateTemporaryPassword(), "vesper")).toBeNull();
  });
});
