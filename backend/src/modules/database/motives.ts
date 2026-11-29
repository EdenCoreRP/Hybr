import { Router } from "express";
import { motiveInputSchema, motiveListQuerySchema, motiveUpdateSchema, type MotiveItem, type MotivePlayerFolder, type Paginated } from "@hybris/shared";
import { prisma, type Prisma } from "../../lib/db.js";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import { idParam, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { resolvePlayer } from "../minecraft/players.js";
import { getActor, requirePermission } from "../rbac/service.js";
import { ACTIVE_KILL, activeUsage, canEditOwned, motiveCode, motiveSelect, targetWhere, toMotive } from "./common.js";

export const motivesRouter = Router();

const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

async function assertMember(id: string) {
  const u = await prisma.user.findFirst({ where: { id, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
  if (!u) throw badRequest("invalid_member", "Il membro indicato non esiste o non è attivo.");
}

motivesRouter.get("/", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const q = parseQuery(motiveListQuerySchema, req);
  const and: Prisma.MotiveWhereInput[] = [{ deletedAt: null }];
  if (q.target) {
    const p = await resolvePlayer(q.target);
    and.push(targetWhere(p.key, p.uuid));
  }
  if (q.q) {
    const num = /^(?:mot-?)?(\d{1,6})$/i.exec(q.q);
    and.push({
      OR: [
        { targetNickname: { contains: q.q, mode: "insensitive" } },
        { title: { contains: q.q, mode: "insensitive" } },
        ...(num ? [{ number: Number(num[1]) }] : []),
      ],
    });
  }
  if (q.severity) and.push({ severity: q.severity });
  if (q.takenById) and.push({ takenById: q.takenById });
  if (q.usage === "available") and.push({ usages: { none: { killRecord: ACTIVE_KILL } } });
  if (q.usage === "used") and.push({ usages: { some: { killRecord: ACTIVE_KILL } } });
  const where: Prisma.MotiveWhereInput = { AND: and };

  const [rows, total] = await Promise.all([
    prisma.motive.findMany({ where, orderBy: [{ occurredAt: "desc" }, { number: "desc" }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: motiveSelect }),
    prisma.motive.count({ where }),
  ]);
  const body: Paginated<MotiveItem> = { items: rows.map((r) => toMotive(r, actor)), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

/** One folder per player: how many motives, how many still free, by severity, most recent first. */
motivesRouter.get("/players", requirePermission("database.read"), async (_req, res) => {
  const rows = await prisma.motive.findMany({
    where: { deletedAt: null },
    orderBy: { occurredAt: "desc" },
    take: 5000,
    select: { targetKey: true, targetNickname: true, targetUuid: true, severity: true, occurredAt: true, usages: { where: { killRecord: ACTIVE_KILL }, select: { killRecordId: true }, take: 1 } },
  });
  const folders = new Map<string, MotivePlayerFolder>();
  for (const r of rows) {
    // Rows come newest first, so the first one seen gives the player's current name and the last date.
    let f = folders.get(r.targetKey);
    if (!f) {
      f = { target: { nickname: r.targetNickname, uuid: r.targetUuid }, total: 0, free: 0, bySeverity: { GRAVE: 0, AGGRAVANTE: 0, LIEVE: 0 }, lastAt: r.occurredAt.toISOString() };
      folders.set(r.targetKey, f);
    }
    f.total++;
    if (r.usages.length === 0) f.free++;
    f.bySeverity[r.severity]++;
  }
  res.json([...folders.values()]);
});

motivesRouter.get("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const row = await prisma.motive.findFirst({ where: { id: idParam(req), deletedAt: null }, select: motiveSelect });
  if (!row) throw notFound();
  res.json(toMotive(row, actor));
});

motivesRouter.post("/", requirePermission("motives.write"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(motiveInputSchema, req);
  if (input.occurredAt.getTime() > Date.now() + FUTURE_TOLERANCE_MS) throw badRequest("future_date", "La data non può essere nel futuro.");
  const takenById = input.takenById ?? actor.id;
  await assertMember(takenById);
  const player = await resolvePlayer(input.targetNickname);

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.motive.create({
      data: {
        targetNickname: player.nickname,
        targetKey: player.key,
        targetUuid: player.uuid,
        title: input.title,
        severity: input.severity,
        videoUrl: input.videoUrl,
        occurredAt: input.occurredAt,
        takenById,
        createdById: actor.id,
      },
      select: motiveSelect,
    });
    await audit(
      {
        action: "motive.created",
        actorId: actor.id,
        targetType: "motive",
        targetId: created.id,
        meta: { code: motiveCode(created.number), target: player.nickname, severity: input.severity, title: input.title },
        req,
      },
      tx,
    );
    return created;
  });
  res.status(201).json(toMotive(row, actor));
});

motivesRouter.patch("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.motive.findFirst({ where: { id, deletedAt: null }, select: motiveSelect });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "motives.write", "motives.manage")) throw forbidden();
  const input = parseBody(motiveUpdateSchema, req);
  if (input.occurredAt && input.occurredAt.getTime() > Date.now() + FUTURE_TOLERANCE_MS) throw badRequest("future_date", "La data non può essere nel futuro.");
  if (input.takenById) await assertMember(input.takenById);

  const usage = activeUsage(current);
  let target: { targetNickname: string; targetKey: string; targetUuid: string | null } | null = null;
  if (input.targetNickname && input.targetNickname.toLowerCase() !== current.targetNickname.toLowerCase()) {
    if (usage) throw conflict("motive_in_use", "Il motivo è allegato a una richiesta attiva: non puoi cambiarne il giocatore.");
    const p = await resolvePlayer(input.targetNickname);
    target = { targetNickname: p.nickname, targetKey: p.key, targetUuid: p.uuid };
  }

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.motive.update({
      where: { id },
      data: {
        ...(target ?? {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.severity !== undefined ? { severity: input.severity } : {}),
        ...(input.videoUrl !== undefined ? { videoUrl: input.videoUrl } : {}),
        ...(input.occurredAt !== undefined ? { occurredAt: input.occurredAt } : {}),
        ...(input.takenById !== undefined ? { takenById: input.takenById ?? actor.id } : {}),
      },
      select: motiveSelect,
    });
    await audit(
      {
        action: "motive.updated",
        actorId: actor.id,
        targetType: "motive",
        targetId: id,
        meta: { code: motiveCode(current.number), target: updated.targetNickname, fields: Object.keys(input), byManager: current.createdById !== actor.id },
        req,
      },
      tx,
    );
    return updated;
  });
  res.json(toMotive(row, actor));
});

motivesRouter.delete("/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.motive.findFirst({ where: { id, deletedAt: null }, select: motiveSelect });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "motives.write", "motives.manage")) throw forbidden();
  const usage = activeUsage(current);
  if (usage) throw conflict("motive_in_use", "Il motivo è allegato a una richiesta attiva e non può essere eliminato.");
  await prisma.$transaction(async (tx) => {
    await tx.motive.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.id } });
    await audit(
      { action: "motive.deleted", actorId: actor.id, targetType: "motive", targetId: id, meta: { code: motiveCode(current.number), target: current.targetNickname, title: current.title }, req },
      tx,
    );
  });
  res.status(204).end();
});
