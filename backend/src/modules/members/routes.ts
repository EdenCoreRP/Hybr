import { Router } from "express";
import { z } from "zod";
import {
  addAssignmentSchema,
  addWarnSchema,
  createMemberSchema,
  isPermissionKey,
  memberListQuerySchema,
  nicknameSchema,
  setDirectPermissionsSchema,
  setGradeSchema,
  setStatusSchema,
  updateMemberSchema,
  type AuditEntry,
  type MemberProfile,
  type MemberRow,
  type Paginated,
  type PermissionKey,
  type RoleHistoryEntry,
} from "@hybris/shared";
import { prisma, type Prisma } from "../../lib/db.js";
import { dashUuid } from "../../lib/crypto.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { generateTemporaryPassword, hashPassword } from "../../lib/password.js";
import { audit, PUBLIC_ACTIVITY_ACTIONS } from "../audit/service.js";
import { auditSelect, toAuditEntry } from "../audit/serialize.js";
import { authenticated } from "../auth/middleware.js";
import { revokeAllUserSessions } from "../auth/session.js";
import { notifyUser } from "../notifications/service.js";
import {
  NO_RANK,
  assertCanGrant,
  assertCanManageUser,
  assertCanUseRole,
  canManageUser,
  getActor,
  has,
  hasAny,
  loadActor,
  requirePermission,
} from "../rbac/service.js";
import { memberRowSelect, roleRefSelect, toMemberRow, toRoleRef, toWarn, warnSelect } from "./serialize.js";
import { toRoleHistory, roleHistorySelect } from "../hierarchy/serialize.js";
import { resolvePlayer } from "../minecraft/players.js";
import type { GradeChange } from "../../generated/prisma/client.js";

export const membersRouter = Router();
membersRouter.use(authenticated);

async function loadTarget(id: string) {
  const u = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      displayName: true,
      status: true,
      deletedAt: true,
      grade: { select: { id: true, name: true, rank: true } },
    },
  });
  if (!u || u.deletedAt) throw notFound("member_not_found");
  return { ...u, rank: u.grade?.rank ?? NO_RANK };
}

function uuidFromQuery(q: string): string | null {
  const hex = q.replace(/-/g, "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(hex) ? dashUuid(hex) : null;
}

function gradeChangeKind(fromRank: number | null, toRank: number | null): GradeChange {
  if (fromRank === null && toRank !== null) return "ASSIGNED";
  if (toRank === null) return "REMOVED";
  if (fromRank === null) return "ASSIGNED";
  if (toRank < fromRank) return "PROMOTION";
  if (toRank > fromRank) return "DEMOTION";
  return "LATERAL";
}

// ---- list ----

membersRouter.get("/", requirePermission("members.read"), async (req, res) => {
  const q = parseQuery(memberListQuerySchema, req);
  const where: Prisma.UserWhereInput = { deletedAt: null };
  const and: Prisma.UserWhereInput[] = [];

  and.push(q.status ? { status: q.status } : { status: { not: "REMOVED" } });
  if (q.gradeId) and.push({ gradeId: q.gradeId });
  if (q.online === "1") and.push({ minecraft: { is: { online: true } } });
  if (q.online === "0") and.push({ OR: [{ minecraft: { is: null } }, { minecraft: { is: { online: false } } }] });
  if (q.q) {
    const uuid = uuidFromQuery(q.q);
    and.push(
      uuid
        ? { minecraft: { is: { uuid } } }
        : {
            OR: [
              { username: { contains: q.q, mode: "insensitive" } },
              { displayName: { contains: q.q, mode: "insensitive" } },
              { minecraft: { is: { nickname: { contains: q.q, mode: "insensitive" } } } },
            ],
          },
    );
  }
  where.AND = and;

  const dir = q.order;
  const orderBy: Prisma.UserOrderByWithRelationInput[] =
    q.sort === "rank"
      ? [{ grade: { rank: dir } }, { displayName: "asc" }]
      : q.sort === "name"
        ? [{ displayName: dir }]
        : q.sort === "joinedAt"
          ? [{ joinedAt: dir }]
          : q.sort === "lastLoginAt"
            ? [{ lastLoginAt: { sort: dir, nulls: "last" } }]
            : [{ minecraft: { lastSeenAt: dir } }];

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy,
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: memberRowSelect,
    }),
    prisma.user.count({ where }),
  ]);
  const body: Paginated<MemberRow> = { items: rows.map(toMemberRow), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

// ---- create account (no public registration: only account.manage can create) ----

membersRouter.post("/", requirePermission("account.manage"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(createMemberSchema, req);
  const grade = await prisma.role.findUnique({ where: { id: input.gradeId } });
  if (!grade || grade.kind !== "GRADE") throw badRequest("invalid_grade");
  assertCanUseRole(actor, grade);
  if (await prisma.user.findUnique({ where: { username: input.username }, select: { id: true } })) {
    throw conflict("username_taken", "Esiste già un account con questo username.");
  }

  // Optional Minecraft account, checked before anything is created so a typo creates nothing.
  let player: { uuid: string; nickname: string } | null = null;
  if (input.nickname) {
    const p = await resolvePlayer(input.nickname);
    if (!p.uuid) throw notFound("nickname_not_found", "Nessun account Minecraft con questo nickname (o Mojang non raggiungibile).");
    if (await prisma.minecraftAccount.findUnique({ where: { uuid: p.uuid }, select: { id: true } })) {
      throw conflict("uuid_already_linked", "Questo account Minecraft è già collegato a un altro membro.");
    }
    player = { uuid: p.uuid, nickname: p.nickname };
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        username: input.username,
        displayName: input.displayName,
        telegram: input.telegram ?? null,
        passwordHash,
        mustChangePassword: true,
        gradeId: grade.id,
      },
    });
    if (player) {
      await tx.minecraftAccount.create({ data: { userId: created.id, uuid: player.uuid, nickname: player.nickname } });
      await audit(
        { action: "minecraft.linked", actorId: actor.id, targetType: "user", targetId: created.id, meta: { member: created.displayName, uuid: player.uuid, nickname: player.nickname, byAdmin: true }, req },
        tx,
      );
    }
    await tx.roleHistory.create({
      data: { subjectId: created.id, actorId: actor.id, change: "ASSIGNED", toRoleId: grade.id, toRoleName: grade.name },
    });
    await audit(
      {
        action: "account.created",
        actorId: actor.id,
        targetType: "user",
        targetId: created.id,
        meta: { username: created.username, displayName: created.displayName, grade: grade.name },
        req,
      },
      tx,
    );
    return created;
  });
  // The temporary password is shown once to the creator and never stored in clear.
  res.status(201).json({ id: user.id, username: user.username, temporaryPassword });
});

// ---- profile ----

membersRouter.get("/:id", requirePermission("members.read"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const u = await prisma.user.findUnique({
    where: { id },
    select: {
      ...memberRowSelect,
      deletedAt: true,
      about: true,
      createdAt: true,
      totpEnabled: true,
      assignments: { select: { role: { select: roleRefSelect } }, orderBy: { role: { rank: "asc" } } },
      permissions: { select: { permission: { select: { key: true } } } },
      warns: { orderBy: { createdAt: "desc" }, take: 50, select: warnSelect },
    },
  });
  if (!u || u.deletedAt) throw notFound("member_not_found");
  const isSelf = actor.id === u.id;
  const canSeePerms = isSelf || has(actor, "permission.manage");
  const targetRank = u.grade?.rank ?? NO_RANK;
  const body: MemberProfile = {
    ...toMemberRow(u),
    warns: isSelf || has(actor, "warns.manage") ? u.warns.map(toWarn) : [],
    about: u.about,
    createdAt: u.createdAt.toISOString(),
    totpEnabled: isSelf || has(actor, "account.manage") ? u.totpEnabled : false,
    assignments: u.assignments.map((a) => toRoleRef(a.role)),
    directPermissions: canSeePerms ? (u.permissions.map((p) => p.permission.key).filter(isPermissionKey) as PermissionKey[]) : [],
    effectivePermissions: canSeePerms ? [...(await loadActor(u.id)).permissions].sort() : null,
    canManage:
      canManageUser(actor, { id: u.id, rank: targetRank }) &&
      hasAny(actor, "members.update", "grade.assign", "assignment.manage", "account.manage", "permission.manage", "warns.manage"),
  };
  res.json(body);
});

membersRouter.get("/:id/history", requirePermission("members.read"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  await loadTarget(id);
  const fullAudit = has(actor, "audit.read") || actor.id === id;
  const activityWhere: Prisma.AuditLogWhereInput = fullAudit
    ? { OR: [{ actorId: id }, { targetType: "user", targetId: id }] }
    : { actorId: id, action: { in: PUBLIC_ACTIVITY_ACTIONS }, success: true };
  const [grades, activity] = await Promise.all([
    prisma.roleHistory.findMany({ where: { subjectId: id }, orderBy: { createdAt: "desc" }, take: 50, select: roleHistorySelect }),
    prisma.auditLog.findMany({ where: activityWhere, orderBy: { createdAt: "desc" }, take: 30, select: auditSelect }),
  ]);
  const body: { grades: RoleHistoryEntry[]; activity: AuditEntry[] } = {
    grades: grades.map(toRoleHistory),
    activity: activity.map((a) => toAuditEntry(a, has(actor, "audit.ip"))),
  };
  res.json(body);
});

membersRouter.patch("/:id", requirePermission("members.update"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const input = parseBody(updateMemberSchema, req);
  const before = await prisma.user.findUniqueOrThrow({ where: { id }, select: { displayName: true, about: true, telegram: true, joinedAt: true } });

  const data: Prisma.UserUpdateInput = {};
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (input.displayName !== undefined && input.displayName !== before.displayName) {
    data.displayName = input.displayName;
    changes.displayName = { from: before.displayName, to: input.displayName };
  }
  if (input.about !== undefined && (input.about || null) !== before.about) {
    data.about = input.about || null;
    changes.about = { from: before.about ? "[testo]" : null, to: input.about ? "[testo]" : null };
  }
  if (input.telegram !== undefined && input.telegram !== before.telegram) {
    data.telegram = input.telegram;
    changes.telegram = { from: before.telegram, to: input.telegram };
  }
  if (input.joinedAt !== undefined && input.joinedAt.getTime() !== before.joinedAt.getTime()) {
    data.joinedAt = input.joinedAt;
    changes.joinedAt = { from: before.joinedAt.toISOString(), to: input.joinedAt.toISOString() };
  }
  if (Object.keys(changes).length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data });
      await audit({ action: "member.updated", actorId: actor.id, targetType: "user", targetId: id, meta: { changes }, req }, tx);
    });
  }
  res.json({ ok: true });
});

// ---- grade (hierarchy position) ----

membersRouter.post("/:id/grade", requirePermission("grade.assign"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { gradeId, reason } = parseBody(setGradeSchema, req);

  let next: { id: string; name: string; rank: number } | null = null;
  if (gradeId) {
    const role = await prisma.role.findUnique({ where: { id: gradeId } });
    if (!role || role.kind !== "GRADE") throw badRequest("invalid_grade");
    assertCanUseRole(actor, role);
    next = role;
  }
  if ((target.grade?.id ?? null) === (next?.id ?? null)) {
    res.json({ ok: true, changed: false });
    return;
  }

  const change = gradeChangeKind(target.grade?.rank ?? null, next?.rank ?? null);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { gradeId: next?.id ?? null } });
    await tx.roleHistory.create({
      data: {
        subjectId: id,
        actorId: actor.id,
        change,
        fromRoleId: target.grade?.id ?? null,
        fromRoleName: target.grade?.name ?? null,
        toRoleId: next?.id ?? null,
        toRoleName: next?.name ?? null,
        reason: reason || null,
      },
    });
    await audit(
      {
        action: "member.grade_changed",
        actorId: actor.id,
        targetType: "user",
        targetId: id,
        meta: { member: target.displayName, from: target.grade?.name ?? null, to: next?.name ?? null, change, reason: reason || null },
        req,
      },
      tx,
    );
    const titles: Record<GradeChange, string> = {
      PROMOTION: "Sei stato promosso",
      DEMOTION: "Il tuo grado è stato modificato",
      ASSIGNED: "Ti è stato assegnato un grado",
      REMOVED: "Il tuo grado è stato rimosso",
      LATERAL: "Il tuo grado è stato modificato",
    };
    await notifyUser(id, { kind: "GRADE", title: titles[change], body: next ? `Nuovo grado: ${next.name}` : null, link: "/gerarchia" }, tx);
  });
  res.json({ ok: true, changed: true, change });
});

// ---- membership / account ----

membersRouter.post("/:id/status", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { status, reason } = parseBody(setStatusSchema, req);
  if (status === target.status) {
    res.json({ ok: true, changed: false });
    return;
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { status } });
    if (status !== "ACTIVE") await revokeAllUserSessions(id, `status_${status.toLowerCase()}`, undefined, tx);
    await audit(
      {
        action: "account.status_changed",
        actorId: actor.id,
        targetType: "user",
        targetId: id,
        meta: { member: target.displayName, from: target.status, to: status, reason: reason || null },
        req,
      },
      tx,
    );
  });
  res.json({ ok: true, changed: true });
});

membersRouter.post("/:id/reset-password", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
    });
    await revokeAllUserSessions(id, "password_reset", undefined, tx);
    await audit({ action: "account.password_reset", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName }, req }, tx);
  });
  res.json({ temporaryPassword });
});

membersRouter.post("/:id/reset-2fa", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { totpEnabled: false, totpSecretEnc: null, totpPendingEnc: null, totpLastStep: null } });
    await revokeAllUserSessions(id, "totp_reset", undefined, tx);
    await audit({ action: "auth.totp_disabled", actorId: actor.id, targetType: "user", targetId: id, meta: { byAdmin: true, member: target.displayName }, req }, tx);
    await notifyUser(id, { kind: "SECURITY", title: "Autenticazione a due fattori reimpostata da un amministratore" }, tx);
  });
  res.json({ ok: true });
});

membersRouter.post("/:id/sessions/revoke", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const count = await revokeAllUserSessions(id, "revoked_by_admin");
  await audit({ action: "account.sessions_revoked", actorId: actor.id, targetType: "user", targetId: id, meta: { count }, req });
  res.json({ revoked: count });
});

// ---- warns ----

const WARN_LABEL = { INATTIVITA: "inattività" } as const;

membersRouter.post("/:id/warns", requirePermission("warns.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { type } = parseBody(addWarnSchema, req);
  const warn = await prisma.$transaction(async (tx) => {
    const w = await tx.warn.create({ data: { userId: id, type, issuedById: actor.id }, select: warnSelect });
    const active = await tx.warn.count({ where: { userId: id, revokedAt: null } });
    await audit({ action: "member.warn_added", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName, type, active }, req }, tx);
    await notifyUser(id, { kind: "ACCOUNT", title: `Hai ricevuto un warn per ${WARN_LABEL[type]}`, body: `Warn attivi: ${active}`, link: "/profilo" }, tx);
    return w;
  });
  res.status(201).json(toWarn(warn));
});

membersRouter.delete("/:id/warns/:warnId", requirePermission("warns.manage"), async (req, res) => {
  const id = idParam(req);
  const warnId = idParam(req, "warnId");
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const r = await prisma.$transaction(async (tx) => {
    const updated = await tx.warn.updateMany({ where: { id: warnId, userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedById: actor.id } });
    if (updated.count > 0) {
      await audit({ action: "member.warn_removed", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName }, req }, tx);
    }
    return updated.count;
  });
  if (r === 0) throw notFound("warn_not_found");
  res.status(204).end();
});

// ---- assignments (incarichi) ----

membersRouter.post("/:id/assignments", requirePermission("assignment.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { roleId } = parseBody(addAssignmentSchema, req);
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role || role.kind !== "ASSIGNMENT") throw badRequest("invalid_assignment");
  assertCanUseRole(actor, role);
  const exists = await prisma.userRole.findUnique({ where: { userId_roleId: { userId: id, roleId } } });
  if (exists) throw conflict("already_assigned");
  await prisma.$transaction(async (tx) => {
    await tx.userRole.create({ data: { userId: id, roleId, assignedById: actor.id } });
    await audit(
      { action: "member.assignment_added", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName, role: role.name }, req },
      tx,
    );
    await notifyUser(id, { kind: "GRADE", title: "Nuovo incarico", body: role.name, link: "/profilo" }, tx);
  });
  res.status(201).json({ ok: true });
});

membersRouter.delete("/:id/assignments/:roleId", requirePermission("assignment.manage"), async (req, res) => {
  const id = idParam(req);
  const roleId = idParam(req, "roleId");
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) throw notFound();
  assertCanUseRole(actor, role);
  const r = await prisma.$transaction(async (tx) => {
    const deleted = await tx.userRole.deleteMany({ where: { userId: id, roleId } });
    if (deleted.count > 0) {
      await audit(
        { action: "member.assignment_removed", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName, role: role.name }, req },
        tx,
      );
    }
    return deleted.count;
  });
  if (r === 0) throw notFound("not_assigned");
  res.status(204).end();
});

// ---- direct permissions ----

membersRouter.put("/:id/permissions", requirePermission("permission.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { permissions } = parseBody(setDirectPermissionsSchema, req);
  const wanted = new Set(permissions.filter(isPermissionKey));

  const current = await prisma.userPermission.findMany({ where: { userId: id }, select: { permission: { select: { id: true, key: true } } } });
  const currentKeys = new Set(current.map((c) => c.permission.key).filter(isPermissionKey));
  const added = [...wanted].filter((k) => !currentKeys.has(k));
  const removed = [...currentKeys].filter((k) => !wanted.has(k));
  assertCanGrant(actor, [...added, ...removed]);

  if (added.length > 0 || removed.length > 0) {
    const catalog = await prisma.permission.findMany({ where: { key: { in: [...added, ...removed] } } });
    const idOf = new Map(catalog.map((p) => [p.key, p.id]));
    await prisma.$transaction(async (tx) => {
      if (removed.length > 0) {
        await tx.userPermission.deleteMany({ where: { userId: id, permissionId: { in: removed.map((k) => idOf.get(k)!).filter(Boolean) } } });
      }
      if (added.length > 0) {
        await tx.userPermission.createMany({
          data: added.filter((k) => idOf.has(k)).map((k) => ({ userId: id, permissionId: idOf.get(k)!, grantedById: actor.id })),
        });
      }
      await audit(
        { action: "member.permissions_changed", actorId: actor.id, targetType: "user", targetId: id, meta: { member: target.displayName, added, removed }, req },
        tx,
      );
    });
  }
  res.json({ ok: true, added, removed });
});

// ---- minecraft (administrative, tracked) ----

/**
 * Assigns a Minecraft account by nickname. The UUID comes from Mojang, never from the client.
 * Self-assignment is allowed for account managers: a Minecraft link carries no permissions.
 */
membersRouter.put("/:id/minecraft", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  if (actor.id !== id) assertCanManageUser(actor, target);
  const { nickname } = parseBody(z.object({ nickname: nicknameSchema }), req);
  const player = await resolvePlayer(nickname);
  if (!player.uuid) throw notFound("nickname_not_found", "Nessun account Minecraft con questo nickname (o Mojang non raggiungibile).");

  const owner = await prisma.minecraftAccount.findUnique({ where: { uuid: player.uuid }, select: { userId: true } });
  if (owner && owner.userId !== id) throw conflict("uuid_already_linked", "Questo account Minecraft è già collegato a un altro membro.");
  const previous = await prisma.minecraftAccount.findUnique({ where: { userId: id } });

  await prisma.$transaction(async (tx) => {
    if (previous) {
      await tx.minecraftAccount.update({
        where: { id: previous.id },
        data: { uuid: player.uuid!, nickname: player.nickname, ...(previous.uuid !== player.uuid ? { linkedAt: new Date(), online: false, playtimeSeconds: null, lastSeenAt: null } : {}) },
      });
    } else {
      await tx.minecraftAccount.create({ data: { userId: id, uuid: player.uuid!, nickname: player.nickname } });
    }
    await audit(
      {
        action: "minecraft.linked",
        actorId: actor.id,
        targetType: "user",
        targetId: id,
        meta: { member: target.displayName, uuid: player.uuid, nickname: player.nickname, byAdmin: true, previous: previous ? previous.nickname : null },
        req,
      },
      tx,
    );
    if (actor.id !== id) {
      await notifyUser(id, { kind: "MINECRAFT", title: "Account Minecraft collegato", body: `${player.nickname} è ora associato al tuo profilo.`, link: "/profilo" }, tx);
    }
  });
  res.json({ ok: true, nickname: player.nickname, uuid: player.uuid });
});

membersRouter.post("/:id/minecraft/unlink", requirePermission("account.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const target = await loadTarget(id);
  assertCanManageUser(actor, target);
  const { reason } = parseBody(z.object({ reason: z.string().trim().min(3).max(300) }), req);
  const account = await prisma.minecraftAccount.findUnique({ where: { userId: id } });
  if (!account) throw notFound("not_linked");
  await prisma.$transaction(async (tx) => {
    await tx.minecraftAccount.delete({ where: { id: account.id } });
    await audit(
      {
        action: "minecraft.unlinked",
        actorId: actor.id,
        targetType: "user",
        targetId: id,
        meta: { member: target.displayName, uuid: account.uuid, nickname: account.nickname, linkedAt: iso(account.linkedAt), reason },
        req,
      },
      tx,
    );
    await notifyUser(id, { kind: "MINECRAFT", title: "Account Minecraft scollegato da un amministratore", body: reason, link: "/profilo" }, tx);
  });
  res.status(204).end();
});
