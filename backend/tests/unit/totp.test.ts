import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, hotp, otpauthUrl, verifyTotp } from "../../src/lib/totp.js";

// RFC 6238 Appendix B, SHA-1 column. Seed is the ASCII string "12345678901234567890".
const SEED = Buffer.from("12345678901234567890", "ascii");
const RFC_VECTORS: Array<[number, string]> = [
  [59, "94287082"],
  [1111111109, "07081804"],
  [1111111111, "14050471"],
  [1234567890, "89005924"],
  [2000000000, "69279037"],
  [20000000000, "65353130"],
];

describe("TOTP (RFC 6238)", () => {
  it.each(RFC_VECTORS)("t=%i produces %s", (t, expected) => {
    expect(hotp(SEED, Math.floor(t / 30), 8)).toBe(expected);
  });

  it("base32 round-trips arbitrary bytes", () => {
    for (let len = 0; len < 40; len++) {
      const buf = Buffer.from(Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff));
      expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    }
    expect(base32Encode(SEED)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("accepts the current code and ±1 step, rejects others", () => {
    const secret = base32Encode(SEED);
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 1000 / 30);
    expect(verifyTotp(secret, hotp(SEED, step), { nowMs: now })).toBe(step);
    expect(verifyTotp(secret, hotp(SEED, step - 1), { nowMs: now })).toBe(step - 1);
    expect(verifyTotp(secret, hotp(SEED, step + 1), { nowMs: now })).toBe(step + 1);
    expect(verifyTotp(secret, hotp(SEED, step - 2), { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, "12345", { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, "abcdef", { nowMs: now })).toBeNull();
  });

  it("rejects replay of an already used step", () => {
    const secret = base32Encode(SEED);
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 1000 / 30);
    const code = hotp(SEED, step);
    expect(verifyTotp(secret, code, { nowMs: now, lastUsedStep: step })).toBeNull();
    expect(verifyTotp(secret, code, { nowMs: now, lastUsedStep: step - 1 })).toBe(step);
  });

  it("builds a standard otpauth URI", () => {
    const url = new URL(otpauthUrl("HYBRIS", "vesper", "ABC"));
    expect(url.protocol).toBe("otpauth:");
    expect(url.searchParams.get("issuer")).toBe("HYBRIS");
    expect(url.searchParams.get("digits")).toBe("6");
    expect(decodeURIComponent(url.pathname)).toContain("HYBRIS:vesper");
  });
});
