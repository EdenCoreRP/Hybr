import type { Request, RequestHandler } from "express";
import type { PluginScope } from "@hybris/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { hmacSha256Hex, safeEqual, sha256Hex } from "../../lib/crypto.js";
import { forbidden, tooMany, unauthorized } from "../../lib/errors.js";
import { clientIp } from "../../lib/http.js";
import { consume } from "../../lib/rateLimit.js";
import { audit } from "../audit/service.js";
import "../auth/context.js";

export const HEADER_KEY = "x-hybris-key";
export const HEADER_TIMESTAMP = "x-hybris-timestamp";
export const HEADER_NONCE = "x-hybris-nonce";
export const HEADER_SIGNATURE = "x-hybris-signature";

const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * Canonical form signed by the plugin:
 *   timestamp \n nonce \n METHOD \n path?query \n hex(sha256(body))
 */
export function canonicalRequest(timestamp: string, nonce: string, method: string, pathWithQuery: string, body: Buffer): string {
  return [timestamp, nonce, method.toUpperCase(), pathWithQuery, sha256Hex(body)].join("\n");
}

export function signCanonical(secret: string, canonical: string): string {
  return hmacSha256Hex(Buffer.from(secret, "utf8"), canonical);
}

async function reject(req: Request, reason: string, keyId: string | null): Promise<never> {
  // Throttled so a misconfigured plugin retrying every few seconds does not flood the audit log.
  const ip = clientIp(req) ?? "unknown";
  if (consume(`plugin-auth-audit:${ip}:${reason}`, 1, 60_000).allowed) {
    await audit({ action: "plugin.auth_failed", success: false, meta: { reason, keyId, path: req.path }, req });
  }
  throw unauthorized("plugin_auth_failed");
}

export function requirePluginSignature(scope: PluginScope): RequestHandler {
  return async (req, _res, next) => {
    const keyId = req.get(HEADER_KEY) ?? null;
    const timestamp = req.get(HEADER_TIMESTAMP);
    const nonce = req.get(HEADER_NONCE);
    const signature = req.get(HEADER_SIGNATURE);

    if (!keyId || !timestamp || !nonce || !signature) return reject(req, "missing_headers", keyId);
    const key = env.pluginKeys.find((k) => k.id === keyId);
    if (!key) return reject(req, "unknown_key", keyId);
    if (!NONCE_RE.test(nonce)) return reject(req, "bad_nonce", keyId);
    if (!/^\d{1,12}$/.test(timestamp)) return reject(req, "bad_timestamp", keyId);
    const skew = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
    if (skew > env.PLUGIN_HMAC_SKEW_SECONDS) return reject(req, "timestamp_skew", keyId);

    const canonical = canonicalRequest(timestamp, nonce, req.method, req.originalUrl, req.rawBody ?? Buffer.alloc(0));
    if (!safeEqual(signCanonical(key.secret, canonical), signature.toLowerCase())) {
      return reject(req, "bad_signature", keyId);
    }

    // Nonce is recorded only after the signature checks out, so garbage cannot fill the table.
    try {
      await prisma.pluginNonce.create({
        data: { nonce, keyId, expiresAt: new Date(Date.now() + env.PLUGIN_HMAC_SKEW_SECONDS * 2 * 1000) },
      });
    } catch {
      return reject(req, "replay", keyId);
    }

    if (!key.scopes.includes(scope)) {
      throw forbidden("scope_denied", `La chiave ${key.id} non ha lo scope "${scope}".`);
    }
    const limit = consume(`plugin:${key.id}`, 600, 60_000);
    if (!limit.allowed) throw tooMany(limit.retryAfterSeconds);

    req.pluginKeyId = key.id;
    next();
  };
}
