import { Router, type Request } from "express";
import {
  forumKey,
  killRecordInputSchema,
  killRecordListQuerySchema,
  killStatusChangeSchema,
  type ActionStatus,
  type KillRecordDetail,
  type KillRecordSummary,
  type Paginated,
} from "@hybris/shared";
import type { z } from "zod";
import { prisma, type Prisma, type Tx } from "../../lib/db.js";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import type { Actor } from "../auth/context.js";
import { resolvePlayer, type ResolvedPlayer } from "../minecraft/players.js";
import { notifyUsers } from "../notifications/service.js";
import { getActor, has, requirePermission } from "../rbac/service.js";
import { activeUsage, canEditOwned, countSeverity, killCode, motiveSelect, personSelect, targetWhere, toMotive, toPerson } from "./common.js";

export const killsRouter = Router();

/** Allowed transitions. Approved and cancelled are final; the forum decision is the source of truth. */
export const TRANSITIONS: Record<ActionStatus, ActionStatus[]> = {
  DA_VALUTARE: ["IN_ESECUZIONE", "APPROVATA", "ANNULLATA"],
  IN_ESECUZIONE: ["APPROVATA", "ANNULLATA", "DA_VALUTARE"],
  APPROVATA: [],
  ANNULLATA: [],
};

export const STATUS_LABEL: Record<ActionStatus, string> = {
  DA_VALUTARE: "Da valutare",
  IN_ESECUZIONE: "In esecuzione",
  APPROVATA: "Approvata",
  ANNULLATA: "Annullata",
};

const summarySelect = {
  id: true,
  number: true,
  kind: true,
  status: true,
  targetNickname: true,
  targetUuid: true,
  targetName: true,
  createdAt: true,
  updatedAt: true,
  createdById: true,
  createdBy: { select: personSelect },
  participants: { select: { user: { select: personSelect } } },
  motives: { select: { motive: { select: { severity: true } } } },
} as const;

type SummaryRow = Prisma.KillRecordGetPayload<{ select: typeof summarySelect }>;

function toSummary(r: SummaryRow): KillRecordSummary {
  return {
    id: r.id,
    number: r.number,
    code: killCode(r.number),
    kind: r.kind,
    status: r.status,
    target: { nickname: r.targetNickname, uuid: r.targetUuid },
    targetName: r.targetName,
    motiveCount: r.motives.length,
    bySeverity: countSeverity(r.motives.map((m) => m.motive)),
    participants: r.participants.map((p) => toPerson(p.user)!).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    createdBy: toPerson(r.createdBy),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

type KillInput = z.infer<typeof killRecordInputSchema>;

/** Checks participants and that every motive exists, concerns this target and is not in another active request. */
async function validateLinks(tx: Tx, input: KillInput, player: ResolvedPlayer, exceptKillId?: string) {
  const participantIds = [...new Set(input.participantIds)];
  if (participantIds.length > 0) {
    const users = await tx.user.findMany({ where: { id: { in: participantIds }, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
    if (users.length !== participantIds.length) throw badRequest("invalid_participants", "Uno o più membri indicati non esistono o non sono attivi.");
  }

  const motiveIds = [...new Set(input.motiveIds)];
  const motives = await tx.motive.findMany({ where: { id: { in: motiveIds }, deletedAt: null }, select: motiveSelect });
  if (motives.length !== motiveIds.length) throw badRequest("invalid_motives", "Uno o più motivi non esistono più.");

  const targetMatch = await tx.motive.count({ where: { id: { in: motiveIds }, AND: [targetWhere(player.key, player.uuid)] } });
  if (targetMatch !== motiveIds.length) throw badRequest("motive_wrong_target", `Tutti i motivi devono riguardare ${player.nickname}.`);

  const busy = motives.map((m) => ({ m, used: activeUsage(m, exceptKillId) })).find((x) => x.used);
  if (busy?.used) throw conflict("motive_in_use", `Il motivo "${busy.m.title}" è già allegato a ${killCode(busy.used.number)}.`);

  return { participantIds, motiveIds, motives };
}

function allowedFor(actor: Actor, status: ActionStatus): ActionStatus[] {
  return has(actor, "kills.manage") ? TRANSITIONS[status] : [];
}

async function participantsOf(tx: Tx, killId: string) {
  const rows = await tx.killRecordParticipant.findMany({ where: { killRecordId: killId }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

killsRouter.get("/", requirePermission("database.read"), async (req, res) => {
  const q = parseQuery(killRecordListQuerySchema, req);
  const and: Prisma.KillRecordWhereInput[] = [{ deletedAt: null }];
  if (q.q) {
    const num = /^(?:abt-?)?(\d{1,6})$/i.exec(q.q);
    and.push({
      OR: [
        { targetNickname: { contains: q.q, mode: "insensitive" } },
        { targetName: { contains: q.q, mode: "insensitive" } },
        ...(num ? [{ number: Number(num[1]) }] : []),
      ],
    });
  }
  if (q.status) and.push({ status: q.status });
  if (q.kind) and.push({ kind: q.kind });
  if (q.memberId) and.push({ OR: [{ participants: { some: { userId: q.memberId } } }, { createdById: q.memberId }] });
  const where: Prisma.KillRecordWhereInput = { AND: and };

  const [rows, total, grouped] = await Promise.all([
    prisma.killRecord.findMany({ where, orderBy: [{ createdAt: "desc" }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: summarySelect }),
    prisma.killRecord.count({ where }),
    prisma.killRecord.groupBy({ by: ["status"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);
  const counts: Record<ActionStatus, number> = { DA_VALUTARE: 0, IN_ESECUZIONE: 0, APPROVATA: 0, ANNULLATA: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  const body: Paginated<KillRecordSummary> & { counts: Record<ActionStatus, number> } = {
    items: rows.map(toSummary),
    page: q.page,
    pageSize: q.pageSize,
    total,
    counts,
  };
  res.json(body);
});

killsRouter.get("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const r = await prisma.killRecord.findFirst({
    where: { id, deletedAt: null },
    select: {
      ...summarySelect,
      forumUrl: true,
      notes: true,
      executedAt: true,
      motives: { select: { motive: { select: motiveSelect } } },
      statusChanges: { orderBy: { createdAt: "asc" }, select: { id: true, fromStatus: true, toStatus: true, note: true, createdAt: true, actor: { select: personSelect } } },
    },
  });
  if (!r) throw notFound();
  const motives = r.motives.map((m) => m.motive).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const closed = r.status === "APPROVATA" || r.status === "ANNULLATA";
  const canEdit = !closed && canEditOwned(actor, r.createdById, "kills.write", "kills.manage") && (r.status === "DA_VALUTARE" || has(actor, "kills.manage"));
  const allowed = allowedFor(actor, r.status);
  const body: KillRecordDetail = {
    ...toSummary({ ...r, motives: motives.map((m) => ({ motive: { severity: m.severity } })) }),
    forumUrl: r.forumUrl,
    notes: r.notes,
    executedAt: iso(r.executedAt),
    motives: motives.map((m) => toMotive(m, actor)),
    history: r.statusChanges.map((h) => ({
      id: h.id,
      from: h.fromStatus,
      to: h.toStatus,
      note: h.note,
      actor: toPerson(h.actor),
      createdAt: h.createdAt.toISOString(),
    })),
    canEdit,
    canChangeStatus: allowed.length > 0,
    allowedStatuses: allowed,
  };
  res.json(body);
});

killsRouter.post("/", requirePermission("kills.write"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(killRecordInputSchema, req);
  const player = await resolvePlayer(input.targetNickname);

  const created = await prisma.$transaction(async (tx) => {
    const { participantIds, motiveIds } = await validateLinks(tx, input, player);
    const rec = await tx.killRecord.create({
      data: {
        kind: input.kind,
        status: "DA_VALUTARE",
        targetNickname: player.nickname,
        targetKey: player.key,
        targetUuid: player.uuid,
        targetName: input.targetName || null,
        forumUrl: input.forumUrl || null,
        forumKey: input.forumUrl ? forumKey(input.forumUrl) : null,
        notes: input.notes || null,
        createdById: actor.id,
        updatedById: actor.id,
        participants: { create: participantIds.map((userId) => ({ userId })) },
        motives: { create: motiveIds.map((motiveId) => ({ motiveId })) },
        statusChanges: { create: { fromStatus: null, toStatus: "DA_VALUTARE", actorId: actor.id, note: "Richiesta inviata" } },
      },
      select: { id: true, number: true },
    });
    const code = killCode(rec.number);
    await audit(
      { action: "kill.created", actorId: actor.id, targetType: "kill", targetId: rec.id, meta: { code, kind: input.kind, target: player.nickname, motives: motiveIds.length }, req },
      tx,
    );
    const managers = await tx.user.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        NOT: { id: actor.id },
        OR: [
          { grade: { permissions: { some: { permission: { key: "kills.manage" } } } } },
          { permissions: { some: { permission: { key: "kills.manage" } } } },
        ],
      },
      select: { id: true },
    });
    await notifyUsers(
      [...managers.map((m) => m.id), ...participantIds.filter((p) => p !== actor.id)],
      { kind: "DATABASE", title: `Nuova richiesta ${code}: ${player.nickname}`, body: `${motiveIds.length} motivi allegati · da valutare`, link: `/database/abbattimenti/${rec.id}` },
      tx,
    );
    return { id: rec.id, code };
  });
  res.status(201).json(created);
});

killsRouter.put("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.killRecord.findFirst({ where: { id, deletedAt: null }, select: { id: true, number: true, status: true, createdById: true } });
  if (!current) throw notFound();
  const manager = has(actor, "kills.manage");
  if (!canEditOwned(actor, current.createdById, "kills.write", "kills.manage")) throw forbidden();
  if (!manager && current.status !== "DA_VALUTARE") throw forbidden("locked", "La richiesta è già in valutazione: solo la Direzione può modificarla.");
  if (current.status === "APPROVATA" || current.status === "ANNULLATA") throw conflict("final_status", "Una richiesta chiusa non può essere modificata.");

  const input = parseBody(killRecordInputSchema, req);
  const player = await resolvePlayer(input.targetNickname);
  await prisma.$transaction(async (tx) => {
    const { participantIds, motiveIds } = await validateLinks(tx, input, player, id);
    await tx.killRecordMotive.deleteMany({ where: { killRecordId: id } });
    await tx.killRecordParticipant.deleteMany({ where: { killRecordId: id } });
    await tx.killRecord.update({
      where: { id },
      data: {
        kind: input.kind,
        targetNickname: player.nickname,
        targetKey: player.key,
        targetUuid: player.uuid,
        targetName: input.targetName || null,
        forumUrl: input.forumUrl || null,
        forumKey: input.forumUrl ? forumKey(input.forumUrl) : null,
        notes: input.notes || null,
        updatedById: actor.id,
        participants: { create: participantIds.map((userId) => ({ userId })) },
        motives: { create: motiveIds.map((motiveId) => ({ motiveId })) },
      },
    });
    await audit(
      { action: "kill.updated", actorId: actor.id, targetType: "kill", targetId: id, meta: { code: killCode(current.number), target: player.nickname, byManager: current.createdById !== actor.id }, req },
      tx,
    );
  });
  res.json({ ok: true });
});

export type StatusChangeResult = { code: string; changed: boolean; status: ActionStatus; reason?: "same_status" | "final_status" | "invalid_transition" };

/**
 * Single path for every status change (portal and forum extension): transition rules,
 * optimistic locking, history row, audit entry and notifications.
 */
export async function changeKillStatus(opts: {
  killId: string;
  actorId: string;
  to: ActionStatus;
  note?: string | null;
  forumUrl?: string | null;
  source: "portal" | "forum";
  req?: Request;
}): Promise<StatusChangeResult> {
  const current = await prisma.killRecord.findFirst({
    where: { id: opts.killId, deletedAt: null },
    select: { id: true, number: true, status: true, targetNickname: true, createdById: true },
  });
  if (!current) throw notFound();
  const code = killCode(current.number);
  if (current.status === opts.to) return { code, changed: false, status: current.status, reason: "same_status" };
  if (!TRANSITIONS[current.status].includes(opts.to)) {
    return { code, changed: false, status: current.status, reason: TRANSITIONS[current.status].length === 0 ? "final_status" : "invalid_transition" };
  }
  await prisma.$transaction(async (tx) => {
    const moved = await tx.killRecord.updateMany({
      where: { id: current.id, status: current.status },
      data: {
        status: opts.to,
        updatedById: opts.actorId,
        ...(opts.to === "APPROVATA" ? { executedAt: new Date() } : {}),
        ...(opts.forumUrl ? { forumUrl: opts.forumUrl, forumKey: forumKey(opts.forumUrl) } : {}),
      },
    });
    if (moved.count !== 1) throw conflict("status_changed", "Lo stato è stato modificato da qualcun altro, ricarica la pagina.");
    const note = opts.note || (opts.source === "forum" ? "Sincronizzato dal forum" : null);
    await tx.killStatusChange.create({ data: { killRecordId: current.id, fromStatus: current.status, toStatus: opts.to, note, actorId: opts.actorId } });
    await audit(
      {
        action: "kill.status_changed",
        actorId: opts.actorId,
        targetType: "kill",
        targetId: current.id,
        meta: { code, target: current.targetNickname, from: current.status, to: opts.to, note, source: opts.source },
        ...(opts.req ? { req: opts.req } : { ip: null }),
      },
      tx,
    );
    const involved = [...(current.createdById ? [current.createdById] : []), ...(await participantsOf(tx, current.id))].filter((u) => u !== opts.actorId);
    await notifyUsers(
      involved,
      { kind: "DATABASE", title: `${code} · ${STATUS_LABEL[opts.to]}`, body: `${current.targetNickname}${note ? ` · ${note}` : ""}`, link: `/database/abbattimenti/${current.id}` },
      tx,
    );
  });
  return { code, changed: true, status: opts.to };
}

killsRouter.post("/:id/status", requirePermission("kills.manage"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(killStatusChangeSchema, req);
  const r = await changeKillStatus({ killId: idParam(req), actorId: actor.id, to: input.status, note: input.note, forumUrl: input.forumUrl, source: "portal", req });
  if (r.reason === "invalid_transition" || r.reason === "final_status") {
    throw conflict("invalid_transition", `Non puoi passare da "${STATUS_LABEL[r.status]}" a "${STATUS_LABEL[input.status]}".`);
  }
  res.json({ ok: true, changed: r.changed });
});

killsRouter.delete("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.killRecord.findFirst({ where: { id, deletedAt: null }, select: { id: true, number: true, status: true, targetNickname: true, createdById: true } });
  if (!current) throw notFound();
  const manager = has(actor, "kills.manage");
  const ownDraft = current.createdById === actor.id && has(actor, "kills.write") && current.status === "DA_VALUTARE";
  if (!manager && !ownDraft) throw forbidden();
  await prisma.$transaction(async (tx) => {
    // Detaching the motives frees them for a new request; the record itself stays as a soft-deleted row.
    await tx.killRecordMotive.deleteMany({ where: { killRecordId: id } });
    await tx.killRecord.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.id } });
    await audit(
      { action: "kill.deleted", actorId: actor.id, targetType: "kill", targetId: id, meta: { code: killCode(current.number), target: current.targetNickname, status: current.status }, req },
      tx,
    );
  });
  res.status(204).end();
});
