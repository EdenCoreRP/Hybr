import { Router } from "express";
import QRCode from "qrcode";
import {
  changePasswordSchema,
  pageQuerySchema,
  startLinkSchema,
  totpDisableSchema,
  totpEnableSchema,
  totpSetupSchema,
  updateOwnProfileSchema,
  type ActiveSession,
  type AuditEntry,
  type LoginRecord,
  type MemberProfile,
  type Paginated,
  type TotpSetupResponse,
} from "@hybris/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { decryptSecret, encryptSecret } from "../../lib/crypto.js";
import { badRequest, conflict, forbidden, notFound, unauthorized } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { hashPassword, passwordPolicyError, verifyPassword } from "../../lib/password.js";
import { enforce } from "../../lib/rateLimit.js";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp.js";
import { audit } from "../audit/service.js";
import { auditSelect, loginSelect, toAuditEntry, toLoginRecord } from "../audit/serialize.js";
import { authenticated, requireAuth, requireCsrf } from "../auth/middleware.js";
import { createSession, revokeAllUserSessions, revokeSessionById } from "../auth/session.js";
import { memberRowSelect, roleRefSelect, toMemberRow, toRoleRef, toWarn, warnSelect } from "../members/serialize.js";
import { getLinkStatus, startLink } from "../minecraft/link.js";
import { notifyUser } from "../notifications/service.js";
import { getActor, has } from "../rbac/service.js";

export const profileRouter = Router();

const passwordAttemptLimit = (userId: string) => enforce(`reauth:${userId}`, 10, 15 * 60 * 1000);

async function reauthenticate(userId: string, password: string) {
  passwordAttemptLimit(userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!(await verifyPassword(user.passwordHash, password))) throw unauthorized("invalid_password", "Password non corretta.");
}

// Allowed while a first-login password change is pending.
profileRouter.post("/password", requireAuth, requireCsrf, async (req, res) => {
  const auth = req.auth!;
  const { currentPassword, newPassword } = parseBody(changePasswordSchema, req);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { username: true } });
  await reauthenticate(auth.userId, currentPassword);
  const policy = passwordPolicyError(newPassword, user.username);
  if (policy) throw badRequest("weak_password", policy);

  const hash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: auth.userId },
      data: { passwordHash: hash, mustChangePassword: false, passwordChangedAt: new Date() },
    });
    await revokeAllUserSessions(auth.userId, "password_changed", undefined, tx);
    await createSession(auth.userId, "ACTIVE", req, res, tx);
    await audit({ action: "auth.password_changed", actorId: auth.userId, targetType: "user", targetId: auth.userId, req }, tx);
    await notifyUser(
      auth.userId,
      { kind: "SECURITY", title: "Password modificata", body: "Tutte le altre sessioni sono state chiuse.", link: "/profilo" },
      tx,
    );
  });
  res.json({ ok: true });
});

profileRouter.use(authenticated);

profileRouter.get("/profile", async (req, res) => {
  const userId = req.auth!.userId;
  const [user, actor] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        ...memberRowSelect,
        about: true,
        createdAt: true,
        totpEnabled: true,
        assignments: { select: { role: { select: roleRefSelect } } },
        permissions: { select: { permission: { select: { key: true } } } },
        warns: { orderBy: { createdAt: "desc" }, take: 50, select: warnSelect },
      },
    }),
    getActor(req),
  ]);
  const body: MemberProfile = {
    ...toMemberRow(user),
    warns: user.warns.map(toWarn),
    about: user.about,
    createdAt: user.createdAt.toISOString(),
    totpEnabled: user.totpEnabled,
    assignments: user.assignments.map((a) => toRoleRef(a.role)),
    directPermissions: user.permissions.map((p) => p.permission.key) as MemberProfile["directPermissions"],
    effectivePermissions: [...actor.permissions].sort(),
    canManage: false,
  };
  res.json(body);
});

profileRouter.patch("/profile", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseBody(updateOwnProfileSchema, req);
  const before = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true, about: true, telegram: true } });
  const data: { displayName?: string; about?: string | null; telegram?: string | null } = {};
  if (input.displayName !== undefined && input.displayName !== before.displayName) data.displayName = input.displayName;
  if (input.about !== undefined && input.about !== before.about) data.about = input.about || null;
  if (input.telegram !== undefined && input.telegram !== before.telegram) data.telegram = input.telegram;
  if (Object.keys(data).length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data });
      await audit(
        {
          action: "profile.updated",
          actorId: userId,
          targetType: "user",
          targetId: userId,
          meta: { fields: Object.keys(data), before: { displayName: before.displayName }, after: { displayName: data.displayName } },
          req,
        },
        tx,
      );
    });
  }
  res.json({ ok: true });
});

// ---- two-factor ----

profileRouter.post("/2fa/setup", async (req, res) => {
  const userId = req.auth!.userId;
  const { password } = parseBody(totpSetupSchema, req);
  await reauthenticate(userId, password);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, totpEnabled: true } });
  if (user.totpEnabled) throw conflict("totp_already_enabled", "L'autenticazione a due fattori è già attiva.");
  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpPendingEnc: encryptSecret(secret, env.DATA_ENCRYPTION_KEY) } });
  const url = otpauthUrl("HYBRIS", user.username, secret);
  const body: TotpSetupResponse = {
    secret,
    otpauthUrl: url,
    qrSvg: await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#080808", light: "#E5E5E5" } }),
  };
  res.json(body);
});

profileRouter.post("/2fa/enable", async (req, res) => {
  const auth = req.auth!;
  const { code } = parseBody(totpEnableSchema, req);
  enforce(`totp-enable:${auth.userId}`, 10, 15 * 60 * 1000);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { totpEnabled: true, totpPendingEnc: true },
  });
  if (user.totpEnabled) throw conflict("totp_already_enabled");
  if (!user.totpPendingEnc) throw badRequest("totp_setup_missing", "Avvia prima la configurazione.");
  const secret = decryptSecret(user.totpPendingEnc, env.DATA_ENCRYPTION_KEY);
  const step = verifyTotp(secret, code);
  if (step === null) throw badRequest("invalid_code", "Codice non valido.");
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: auth.userId },
      data: { totpEnabled: true, totpSecretEnc: user.totpPendingEnc, totpPendingEnc: null, totpLastStep: step },
    });
    await revokeAllUserSessions(auth.userId, "totp_enabled", auth.sessionId, tx);
    await audit({ action: "auth.totp_enabled", actorId: auth.userId, targetType: "user", targetId: auth.userId, req }, tx);
    await notifyUser(auth.userId, { kind: "SECURITY", title: "Autenticazione a due fattori attivata" }, tx);
  });
  res.json({ ok: true });
});

profileRouter.post("/2fa/disable", async (req, res) => {
  const auth = req.auth!;
  const { password, code } = parseBody(totpDisableSchema, req);
  await reauthenticate(auth.userId, password);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { totpEnabled: true, totpSecretEnc: true, totpLastStep: true },
  });
  if (!user.totpEnabled || !user.totpSecretEnc) throw badRequest("totp_not_enabled");
  const step = verifyTotp(decryptSecret(user.totpSecretEnc, env.DATA_ENCRYPTION_KEY), code, { lastUsedStep: user.totpLastStep });
  if (step === null) throw badRequest("invalid_code", "Codice non valido.");
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: auth.userId },
      data: { totpEnabled: false, totpSecretEnc: null, totpPendingEnc: null, totpLastStep: null },
    });
    await audit({ action: "auth.totp_disabled", actorId: auth.userId, targetType: "user", targetId: auth.userId, req }, tx);
    await notifyUser(auth.userId, { kind: "SECURITY", title: "Autenticazione a due fattori disattivata" }, tx);
  });
  res.json({ ok: true });
});

// ---- sessions ----

profileRouter.get("/sessions", async (req, res) => {
  const auth = req.auth!;
  const rows = await prisma.session.findMany({
    where: { userId: auth.userId, revokedAt: null, stage: "ACTIVE", expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    take: 50,
  });
  const body: ActiveSession[] = rows.map((s) => ({
    id: s.publicId,
    current: s.id === auth.sessionId,
    createdAt: s.createdAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    ip: s.ip,
    userAgent: s.userAgent,
  }));
  res.json(body);
});

profileRouter.delete("/sessions/:id", async (req, res) => {
  const auth = req.auth!;
  const publicId = idParam(req);
  // Ownership is part of the lookup: another user's session id is indistinguishable from a missing one.
  const s = await prisma.session.findFirst({ where: { publicId, userId: auth.userId, revokedAt: null }, select: { id: true } });
  if (!s) throw notFound();
  await revokeSessionById(s.id, "revoked_by_owner");
  await audit({ action: "auth.session_revoked", actorId: auth.userId, targetType: "session", targetId: publicId, req });
  res.status(204).end();
});

profileRouter.post("/sessions/revoke-others", async (req, res) => {
  const auth = req.auth!;
  const count = await revokeAllUserSessions(auth.userId, "revoked_by_owner", auth.sessionId);
  await audit({ action: "auth.session_revoked", actorId: auth.userId, targetType: "user", targetId: auth.userId, meta: { count }, req });
  res.json({ revoked: count });
});

// ---- own history ----

profileRouter.get("/activity", async (req, res) => {
  const userId = req.auth!.userId;
  const q = parseQuery(pageQuerySchema, req);
  const where = { OR: [{ actorId: userId }, { targetType: "user", targetId: userId }] };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: auditSelect }),
    prisma.auditLog.count({ where }),
  ]);
  const body: Paginated<AuditEntry> = { items: rows.map((r) => toAuditEntry(r, r.actor?.id === userId)), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

profileRouter.get("/logins", async (req, res) => {
  const rows = await prisma.loginAttempt.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: loginSelect,
  });
  const body: LoginRecord[] = rows.map((r) => toLoginRecord(r, true));
  res.json(body);
});

// ---- minecraft ----

profileRouter.get("/minecraft", async (req, res) => {
  res.json(await getLinkStatus(req.auth!.userId));
});

profileRouter.post("/minecraft/link", async (req, res) => {
  const userId = req.auth!.userId;
  enforce(`link-start:${userId}`, 5, 10 * 60 * 1000);
  const { nickname } = parseBody(startLinkSchema, req);
  res.json(await startLink(userId, nickname));
});

profileRouter.delete("/minecraft", async (req, res) => {
  const actor = await getActor(req);
  if (!has(actor, "minecraft.self_unlink")) {
    throw forbidden("missing_permission", "Lo scollegamento deve essere eseguito da un amministratore.");
  }
  const account = await prisma.minecraftAccount.findUnique({ where: { userId: actor.id } });
  if (!account) throw notFound("not_linked");
  await prisma.$transaction(async (tx) => {
    await tx.minecraftAccount.delete({ where: { id: account.id } });
    await audit(
      {
        action: "minecraft.unlinked",
        actorId: actor.id,
        targetType: "user",
        targetId: actor.id,
        meta: { uuid: account.uuid, nickname: account.nickname, linkedAt: iso(account.linkedAt), self: true },
        req,
      },
      tx,
    );
  });
  res.status(204).end();
});
