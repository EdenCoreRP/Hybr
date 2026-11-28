import { Router, type Request, type Response } from "express";
import { loginSchema, totpLoginSchema, type LoginResponse, type SessionInfo } from "@hybris/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { decryptSecret } from "../../lib/crypto.js";
import { forbidden, tooMany, unauthorized } from "../../lib/errors.js";
import { clientIp, parseBody, userAgent } from "../../lib/http.js";
import { burnVerify, hashPassword, needsRehash, verifyPassword } from "../../lib/password.js";
import { consume, peek, rateLimit, reset } from "../../lib/rateLimit.js";
import { verifyTotp } from "../../lib/totp.js";
import { audit } from "../audit/service.js";
import { memberRowSelect, toSessionUser } from "../members/serialize.js";
import { unreadCount } from "../notifications/service.js";
import { getActor } from "../rbac/service.js";
import { requireAuth } from "./middleware.js";
import {
  clearSessionCookie,
  createSession,
  readSessionToken,
  revokeSessionById,
  sessionIdFromToken,
} from "./session.js";

export const authRouter = Router();

const FAIL_LIMIT = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MFA_ATTEMPTS = 5;
const LOCK_BASE_MS = 5 * 60 * 1000;
const LOCK_MAX_MS = 60 * 60 * 1000;

const invalidCredentials = () => unauthorized("invalid_credentials", "Credenziali non valide.");

function lockDuration(failures: number): number {
  const tier = Math.max(0, Math.floor(failures / FAIL_LIMIT) - 1);
  return Math.min(LOCK_MAX_MS, LOCK_BASE_MS * 2 ** tier);
}

async function recordAttempt(req: Request, username: string, userId: string | null, success: boolean, reason: string | null) {
  await prisma.loginAttempt.create({
    data: { username: username.slice(0, 64), userId, success, reason, ip: clientIp(req), userAgent: userAgent(req) },
  });
}

type LoginUser = { id: string; username: string; mustChangePassword: boolean };

async function finishLogin(user: LoginUser, req: Request, res: Response) {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    await createSession(user.id, "ACTIVE", req, res, tx);
    await tx.loginAttempt.create({
      data: { username: user.username, userId: user.id, success: true, ip: clientIp(req), userAgent: userAgent(req) },
    });
    await audit({ action: "auth.login", actorId: user.id, targetType: "user", targetId: user.id, req }, tx);
  });
  const body: LoginResponse = { stage: "ok", mustChangePassword: user.mustChangePassword };
  res.json(body);
}

authRouter.post(
  "/login",
  rateLimit({ name: "login-ip", limit: 20, windowMs: FAIL_WINDOW_MS }),
  async (req, res) => {
    const { username, password } = parseBody(loginSchema, req);
    const failKey = `login-fail:${username}`;

    const prior = peek(failKey);
    if (prior.count >= FAIL_LIMIT) throw tooMany(prior.retryAfterSeconds, "too_many_attempts");

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        passwordHash: true,
        status: true,
        deletedAt: true,
        mustChangePassword: true,
        totpEnabled: true,
        failedLoginCount: true,
        lockedUntil: true,
      },
    });

    if (!user || user.deletedAt) {
      await burnVerify(password);
      consume(failKey, FAIL_LIMIT, FAIL_WINDOW_MS);
      await recordAttempt(req, username, null, false, "unknown_user");
      await audit({ action: "auth.login_failed", success: false, meta: { username, reason: "unknown_user" }, req });
      throw invalidCredentials();
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await burnVerify(password);
      await recordAttempt(req, username, user.id, false, "locked");
      throw tooMany(Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000), "too_many_attempts");
    }

    const ok = await verifyPassword(user.passwordHash, password);
    if (!ok) {
      consume(failKey, FAIL_LIMIT, FAIL_WINDOW_MS);
      const failures = user.failedLoginCount + 1;
      const lockedUntil = failures % FAIL_LIMIT === 0 ? new Date(Date.now() + lockDuration(failures)) : user.lockedUntil;
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: failures, lockedUntil } });
      await recordAttempt(req, username, user.id, false, "bad_password");
      await audit({
        action: "auth.login_failed",
        actorId: user.id,
        targetType: "user",
        targetId: user.id,
        success: false,
        meta: { reason: "bad_password", failures },
        req,
      });
      throw invalidCredentials();
    }

    if (user.status !== "ACTIVE") {
      await recordAttempt(req, username, user.id, false, `status_${user.status.toLowerCase()}`);
      await audit({
        action: "auth.login_failed",
        actorId: user.id,
        success: false,
        meta: { reason: "account_not_active", status: user.status },
        req,
      });
      throw forbidden("account_disabled", "Questo account non è attivo.");
    }

    reset(failKey);
    if (needsRehash(user.passwordHash)) {
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
    }

    // Session fixation: whatever session the browser presented is discarded, a fresh id is issued.
    const presented = readSessionToken(req);
    if (presented) await revokeSessionById(sessionIdFromToken(presented), "rotated_on_login");

    if (user.totpEnabled) {
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
      await createSession(user.id, "MFA_PENDING", req, res);
      const body: LoginResponse = { stage: "mfa" };
      res.json(body);
      return;
    }

    await finishLogin(user, req, res);
  },
);

authRouter.post("/login/totp", rateLimit({ name: "mfa-ip", limit: 30, windowMs: FAIL_WINDOW_MS }), async (req, res) => {
  const { code } = parseBody(totpLoginSchema, req);
  const token = readSessionToken(req);
  if (!token) throw unauthorized("mfa_session_missing");
  const id = sessionIdFromToken(token);
  const s = await prisma.session.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          status: true,
          mustChangePassword: true,
          totpEnabled: true,
          totpSecretEnc: true,
          totpLastStep: true,
        },
      },
    },
  });
  if (!s || s.stage !== "MFA_PENDING" || s.revokedAt || s.expiresAt.getTime() <= Date.now()) {
    clearSessionCookie(res);
    throw unauthorized("mfa_session_expired", "Sessione scaduta, accedi di nuovo.");
  }
  if (s.user.status !== "ACTIVE" || !s.user.totpEnabled || !s.user.totpSecretEnc) {
    await revokeSessionById(s.id, "mfa_invalid_state");
    clearSessionCookie(res);
    throw unauthorized("mfa_session_expired");
  }

  const attempt = consume(`mfa:${s.id}`, MFA_ATTEMPTS, FAIL_WINDOW_MS);
  if (!attempt.allowed) {
    await revokeSessionById(s.id, "mfa_too_many_attempts");
    clearSessionCookie(res);
    throw tooMany(attempt.retryAfterSeconds, "too_many_attempts");
  }

  const secret = decryptSecret(s.user.totpSecretEnc, env.DATA_ENCRYPTION_KEY);
  const step = verifyTotp(secret, code, { lastUsedStep: s.user.totpLastStep });
  const claimed =
    step !== null &&
    (
      await prisma.user.updateMany({
        where: { id: s.user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
        data: { totpLastStep: step },
      })
    ).count === 1;

  if (!claimed) {
    await recordAttempt(req, s.user.username, s.user.id, false, "bad_totp");
    await audit({ action: "auth.mfa_failed", actorId: s.user.id, success: false, req });
    throw unauthorized("invalid_code", "Codice non valido.");
  }

  await revokeSessionById(s.id, "mfa_completed");
  await finishLogin(s.user, req, res);
});

authRouter.post("/logout", async (req, res) => {
  const token = readSessionToken(req);
  if (token) {
    const id = sessionIdFromToken(token);
    const s = await prisma.session.findUnique({ where: { id }, select: { userId: true, revokedAt: true } });
    if (s && !s.revokedAt) {
      await revokeSessionById(id, "logout");
      await audit({ action: "auth.logout", actorId: s.userId, req });
    }
  }
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get("/session", requireAuth, async (req, res) => {
  const auth = req.auth!;
  const [user, actor, unread] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { ...memberRowSelect, mustChangePassword: true, totpEnabled: true },
    }),
    getActor(req),
    unreadCount(auth.userId),
  ]);
  const body: SessionInfo = {
    user: toSessionUser(user),
    permissions: [...actor.permissions].sort(),
    csrfToken: auth.csrfToken,
    unreadNotifications: unread,
  };
  res.json(body);
});
