import type { RequestHandler } from "express";
import { INTEGRATION_TOKEN_PREFIX, type IntegrationScope } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { randomToken, sha256Hex } from "../../lib/crypto.js";
import { forbidden, unauthorized } from "../../lib/errors.js";
import { clientIp } from "../../lib/http.js";
import { consume, enforce } from "../../lib/rateLimit.js";
import { audit } from "../audit/service.js";
import type { Actor } from "../auth/context.js";
import { loadActor } from "../rbac/service.js";
import "../auth/context.js";

declare module "express-serve-static-core" {
  interface Request {
    integration?: { tokenId: string; actor: Actor };
  }
}

const TOKEN_RE = /^hyb_[A-Za-z0-9_-]{40,60}$/;

export function newIntegrationToken(): { token: string; prefix: string; hash: string } {
  const token = `${INTEGRATION_TOKEN_PREFIX}${randomToken(32)}`;
  return { token, prefix: token.slice(0, 10), hash: hashIntegrationToken(token) };
}

export function hashIntegrationToken(token: string): string {
  return sha256Hex(`hybris-integration:${token}`);
}

/**
 * Bearer-token authentication for the forum extension. No cookies are involved, so CSRF does
 * not apply; the token is scoped, revocable, expiring, and acts with the owner's live permissions.
 */
export function requireIntegrationToken(scope: IntegrationScope, permission: "kills.write" | "kills.manage"): RequestHandler {
  return async (req, _res, next) => {
    const ip = clientIp(req) ?? "unknown";
    const header = req.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

    const fail = async (reason: string) => {
      if (consume(`integration-auth-audit:${ip}:${reason}`, 1, 60_000).allowed) {
        await audit({ action: "integration.auth_failed", success: false, meta: { reason, path: req.path }, req });
      }
      return next(unauthorized("invalid_token", "Token non valido, scaduto o revocato."));
    };

    // Cap guessing before touching the database.
    const limit = consume(`integration-ip:${ip}`, 120, 60_000);
    if (!limit.allowed) return next(unauthorized("rate_limited"));
    if (!TOKEN_RE.test(token)) return fail("malformed");

    const row = await prisma.integrationToken.findUnique({ where: { tokenHash: hashIntegrationToken(token) } });
    if (!row || row.revokedAt || (row.expiresAt && row.expiresAt <= new Date())) return fail("unknown_or_revoked");
    if (!row.scopes.includes(scope)) return next(forbidden("scope_denied"));

    const actor = await loadActor(row.userId);
    if (!actor.permissions.has(permission)) return next(forbidden("missing_permission", "Il proprietario del token non ha più i permessi necessari."));
    enforce(`integration-token:${row.id}`, 240, 60_000);

    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
      await prisma.integrationToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
    }
    req.integration = { tokenId: row.id, actor };
    next();
  };
}
