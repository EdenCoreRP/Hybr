import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalRequest, signCanonical } from "../../src/modules/plugin/hmac.js";
import { isValidSkinPng } from "../../src/modules/minecraft/skins.js";
import { parseTexturesProperty } from "../../src/modules/minecraft/mojang.js";
import { consume, peek } from "../../src/lib/rateLimit.js";

type HmacVector = {
  secret: string;
  timestamp: string;
  nonce: string;
  method: string;
  path: string;
  body: string;
  canonical: string;
  signature: string;
};
const vectors = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../../tests/vectors/vectors.json"), "utf8"),
) as { hmac: HmacVector[] };

describe("plugin request signing", () => {
  it.each(vectors.hmac.map((v) => [`${v.method} ${v.path}`, v] as const))("matches the shared vector for %s", (_label, v) => {
    const canonical = canonicalRequest(v.timestamp, v.nonce, v.method, v.path, Buffer.from(v.body, "utf8"));
    expect(canonical).toBe(v.canonical);
    expect(signCanonical(v.secret, canonical)).toBe(v.signature);
  });

  it("any change to the request changes the signature", () => {
    const v = vectors.hmac[0]!;
    const base = signCanonical(v.secret, canonicalRequest(v.timestamp, v.nonce, v.method, v.path, Buffer.from(v.body)));
    const variants = [
      canonicalRequest(v.timestamp, v.nonce, v.method, v.path, Buffer.from(v.body.replace("ABCD2345", "ABCD2346"))),
      canonicalRequest(String(Number(v.timestamp) + 1), v.nonce, v.method, v.path, Buffer.from(v.body)),
      canonicalRequest(v.timestamp, `${v.nonce}x`, v.method, v.path, Buffer.from(v.body)),
      canonicalRequest(v.timestamp, v.nonce, "PUT", v.path, Buffer.from(v.body)),
      canonicalRequest(v.timestamp, v.nonce, v.method, "/plugin/heartbeat", Buffer.from(v.body)),
    ];
    for (const c of variants) expect(signCanonical(v.secret, c)).not.toBe(base);
  });
});

function pngHeader(width: number, height: number, signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
  const buf = Buffer.alloc(33);
  Buffer.from(signature).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe("skin validation", () => {
  it("accepts 64x64 and legacy 64x32 PNGs", () => {
    expect(isValidSkinPng(pngHeader(64, 64))).toBe(true);
    expect(isValidSkinPng(pngHeader(64, 32))).toBe(true);
  });

  it("rejects other sizes, non-PNG data and oversized payloads", () => {
    expect(isValidSkinPng(pngHeader(128, 128))).toBe(false);
    expect(isValidSkinPng(pngHeader(64, 64, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]))).toBe(false);
    expect(isValidSkinPng(Buffer.concat([pngHeader(64, 64), Buffer.alloc(70 * 1024)]))).toBe(false);
    expect(isValidSkinPng(Buffer.from("not a png"))).toBe(false);
  });

  it("only trusts textures hosted on textures.minecraft.net and upgrades to https", () => {
    const encode = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
    const ok = parseTexturesProperty(
      encode({ textures: { SKIN: { url: "http://textures.minecraft.net/texture/abc", metadata: { model: "slim" } } } }),
    );
    expect(ok).toEqual({ skinUrl: "https://textures.minecraft.net/texture/abc", model: "slim" });
    expect(parseTexturesProperty(encode({ textures: {} }))).toEqual({ skinUrl: null, model: "classic" });
    expect(() => parseTexturesProperty(encode({ textures: { SKIN: { url: "https://evil.example/skin.png" } } }))).toThrow();
  });
});

describe("rate limiter", () => {
  it("allows up to the limit inside a window, then blocks until it resets", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(consume("unit-test", 3, 1000, t0).allowed).toBe(true);
    const blocked = consume("unit-test", 3, 1000, t0 + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(peek("unit-test", t0 + 10).count).toBe(4);
    expect(consume("unit-test", 3, 1000, t0 + 1001).allowed).toBe(true);
  });
});
