import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { logger } from "../../lib/logger.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Proportionate retention: audit events are kept, but the IP addresses attached to them are
 * dropped after IP_RETENTION_DAYS. The audit trigger allows exactly this update (ip -> NULL).
 */
export async function runRetention(now = new Date()) {
  const ipCutoff = new Date(now.getTime() - env.IP_RETENTION_DAYS * DAY_MS);
  const loginCutoff = new Date(now.getTime() - env.LOGIN_ATTEMPT_RETENTION_DAYS * DAY_MS);
  const sessionCutoff = new Date(now.getTime() - 30 * DAY_MS);

  const [auditIps, sessionIps, logins, sessions, codes, nonces] = await prisma.$transaction([
    prisma.auditLog.updateMany({ where: { createdAt: { lt: ipCutoff }, ip: { not: null } }, data: { ip: null } }),
    prisma.session.updateMany({
      where: { createdAt: { lt: ipCutoff }, OR: [{ ip: { not: null } }, { userAgent: { not: null } }] },
      data: { ip: null, userAgent: null },
    }),
    prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: loginCutoff } } }),
    prisma.session.deleteMany({ where: { expiresAt: { lt: sessionCutoff } } }),
    prisma.accountLinkCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } } }),
    prisma.pluginNonce.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  logger.info(
    {
      auditIpsCleared: auditIps.count,
      sessionIpsCleared: sessionIps.count,
      loginAttemptsDeleted: logins.count,
      sessionsDeleted: sessions.count,
      linkCodesDeleted: codes.count,
      noncesDeleted: nonces.count,
    },
    "retention_completed",
  );
}

export function scheduleRetention(): () => void {
  // Self-hosted servers run the same daily jobs as the Vercel cron, hourly (both are idempotent).
  const run = () =>
    runRetention()
      .then(() => import("../database/kills.js").then((m) => m.notifyExpiringKills()))
      .catch((err: unknown) => logger.error({ err }, "retention_failed"));
  const first = setTimeout(run, 15_000);
  const every = setInterval(run, 60 * 60 * 1000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
