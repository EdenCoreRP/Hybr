import type { RequestHandler } from "express";
import { CSRF_HEADER } from "@hybris/shared";
import { env } from "../../config/env.js";
import { safeEqual } from "../../lib/crypto.js";
import { forbidden, unauthorized } from "../../lib/errors.js";
import { loadSession } from "./session.js";
import "./context.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Rejects state-changing browser requests coming from another origin. Browsers always send Origin
 * on cross-site POST/PUT/PATCH/DELETE; requests without Origin and Referer are non-browser clients.
 */
export const originCheck: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin) return env.appOrigins.includes(origin) ? next() : next(forbidden("bad_origin"));
  const referer = req.get("referer");
  if (referer) {
    let refOrigin: string | null = null;
    try {
      refOrigin = new URL(referer).origin;
    } catch {
      refOrigin = null;
    }
    return refOrigin && env.appOrigins.includes(refOrigin) ? next() : next(forbidden("bad_origin"));
  }
  next();
};

/** Requires a fully authenticated session (password + 2FA when enabled). */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const s = await loadSession(req);
  if (!s || s.stage !== "ACTIVE") return next(unauthorized());
  req.auth = {
    userId: s.userId,
    sessionId: s.id,
    publicSessionId: s.publicId,
    csrfToken: s.csrfToken,
    mustChangePassword: s.mustChangePassword,
  };
  next();
};

/** Synchronizer token: every unsafe request must echo the CSRF token bound to the session. */
export const requireCsrf: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!req.auth) return next(unauthorized());
  const sent = req.get(CSRF_HEADER);
  if (!sent || !safeEqual(sent, req.auth.csrfToken)) return next(forbidden("csrf_invalid"));
  next();
};

/** Blocks everything except the password change while a first-login password change is pending. */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(unauthorized());
  if (req.auth.mustChangePassword) return next(forbidden("must_change_password"));
  next();
};

export const authenticated: RequestHandler[] = [requireAuth, requireCsrf, requirePasswordChanged];
