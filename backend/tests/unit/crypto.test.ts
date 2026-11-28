import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LINK_CODE_ALPHABET, LINK_CODE_RE } from "@hybris/shared";
import { decryptSecret, encryptSecret, offlineUuid, randomCode, safeEqual } from "../../src/lib/crypto.js";

const vectors = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../../tests/vectors/vectors.json"), "utf8"),
) as { offlineUuid: Record<string, string> };

const KEY = Buffer.alloc(32, 9).toString("base64");

describe("crypto helpers", () => {
  it("safeEqual compares content and length", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });

  it("AES-256-GCM round-trips and uses a fresh IV each time", () => {
    const a = encryptSecret("JBSWY3DPEHPK3PXP", KEY);
    const b = encryptSecret("JBSWY3DPEHPK3PXP", KEY);
    expect(a).not.toBe(b);
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(decryptSecret(a, KEY)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("AES-256-GCM rejects tampered ciphertext and wrong keys", () => {
    const enc = encryptSecret("secret-value", KEY);
    const parts = enc.split(".");
    const ct = Buffer.from(parts[3]!, "base64url");
    ct[0] = ct[0]! ^ 0xff;
    parts[3] = ct.toString("base64url");
    expect(() => decryptSecret(parts.join("."), KEY)).toThrow();
    expect(() => decryptSecret(enc, Buffer.alloc(32, 1).toString("base64"))).toThrow();
  });

  it.each(Object.entries(vectors.offlineUuid))("offline UUID for %s matches java.util.UUID", (name, uuid) => {
    expect(offlineUuid(name)).toBe(uuid);
  });

  it("link codes use the unambiguous alphabet", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const code = randomCode(LINK_CODE_ALPHABET, 8);
      expect(code).toMatch(LINK_CODE_RE);
      seen.add(code);
    }
    expect(seen.size).toBe(500);
  });
});
