import type { CookieOptions, Request, Response } from "express";
import { sessionCookieName } from "@hybris/shared";
import { env } from "../../config/env.js";
import { prisma, type Tx } from "../../lib/db.js";
import { hmacSha256Hex, randomToken } from "../../lib/crypto.js";
import { clientIp, userAgent } from "../../lib/http.js";
import type { SessionStage } from "../../generated/prisma/client.js";

export const SESSION_COOKIE = sessionCookieName(env.isProd);
const MFA_PENDING_TTL_MS = 5 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 1000;

function cookieOptions(expires?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax",
    path: "/",
    ...(expires ? { expires } : {}),
  };
}

// The cookie carries the token; the database only stores its HMAC, so a leaked table cannot be replayed.
export function sessionIdFromToken(token: string): string {
  return hmacSha256Hex(env.SESSION_SECRET, token);
}

export function readSessionToken(req: Request): string | null {
  const raw: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof raw === "string" && raw.length >= 32 && raw.length <= 128 ? raw : null;
}

export async function createSession(
  userId: string,
  stage: SessionStage,
  req: Request,
  res: Response,
  db: Tx | typeof prisma = prisma,
) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + (stage === "MFA_PENDING" ? MFA_PENDING_TTL_MS : env.SESSION_TTL_SECONDS * 1000));
  const session = await db.session.create({
    data: {
      id: sessionIdFromToken(token),
      userId,
      stage,
      csrfToken: randomToken(24),
      expiresAt,
      ip: clientIp(req),
      userAgent: userAgent(req),
    },
  });
  res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
  return session;
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

export async function revokeSessionById(id: string, reason: string, db: Tx | typeof prisma = prisma) {
  await db.session.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
}

export async function revokeAllUserSessions(
  userId: string,
  reason: string,
  exceptId?: string,
  db: Tx | typeof prisma = prisma,
) {
  const result = await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return result.count;
}

export type LoadedSession = {
  id: string;
  publicId: string;
  userId: string;
  stage: SessionStage;
  csrfToken: string;
  mustChangePassword: boolean;
};

export async function loadSession(req: Request): Promise<LoadedSession | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  const id = sessionIdFromToken(token);
  const s = await prisma.session.findUnique({
    where: { id },
    include: { user: { select: { status: true, deletedAt: true, mustChangePassword: true } } },
  });
  if (!s || s.revokedAt) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() <= now) return null;
  if (s.stage === "ACTIVE" && now - s.lastSeenAt.getTime() > env.SESSION_IDLE_SECONDS * 1000) {
    await revokeSessionById(s.id, "idle_timeout");
    return null;
  }
  if (s.user.status !== "ACTIVE" || s.user.deletedAt) return null;
  if (now - s.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date(now) } });
  }
  return {
    id: s.id,
    publicId: s.publicId,
    userId: s.userId,
    stage: s.stage,
    csrfToken: s.csrfToken,
    mustChangePassword: s.user.mustChangePassword,
  };
}
