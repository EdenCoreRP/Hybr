import { Router } from "express";
import { nicknameSchema, type ActionStatus, type DatabaseOverview, type PlayerLookup } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { badRequest } from "../../lib/errors.js";
import { iso } from "../../lib/http.js";
import { enforce } from "../../lib/rateLimit.js";
import { authenticated } from "../auth/middleware.js";
import { resolvePlayer } from "../minecraft/players.js";
import { getActor, requirePermission } from "../rbac/service.js";
import { ACTIVE_KILL, countSeverity, targetWhere } from "./common.js";
import { documentsRouter } from "./documents.js";
import { killsRouter } from "./kills.js";
import { motivesRouter } from "./motives.js";

export const databaseRouter = Router();
databaseRouter.use(authenticated);

databaseRouter.get("/overview", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const visibleDocs = { deletedAt: null, OR: [{ audienceRank: null }, { audienceRank: { gte: actor.rank } }] };
  const [grouped, lastKill, motivesTotal, motivesAvailable, lastMotive, docsTotal, folders, lastDoc] = await Promise.all([
    prisma.killRecord.groupBy({ by: ["status"], where: { deletedAt: null }, _count: { _all: true } }),
    prisma.killRecord.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.motive.count({ where: { deletedAt: null } }),
    prisma.motive.count({ where: { deletedAt: null, usages: { none: { killRecord: ACTIVE_KILL } } } }),
    prisma.motive.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.document.count({ where: visibleDocs }),
    prisma.documentFolder.count(),
    prisma.document.findFirst({ where: visibleDocs, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
  ]);
  const byStatus: Record<ActionStatus, number> = { DA_VALUTARE: 0, IN_ESECUZIONE: 0, APPROVATA: 0, ANNULLATA: 0 };
  for (const g of grouped) byStatus[g.status] = g._count._all;
  const body: DatabaseOverview = {
    kills: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus, lastAt: iso(lastKill?.createdAt) },
    motives: { total: motivesTotal, available: motivesAvailable, lastAt: iso(lastMotive?.createdAt) },
    documents: { total: docsTotal, folders, lastAt: iso(lastDoc?.updatedAt) },
  };
  res.json(body);
});

/** Player card used by the forms: canonical name, UUID (for the skin) and motive counts. */
databaseRouter.get("/players/:nickname", requirePermission("database.read"), async (req, res) => {
  const parsed = nicknameSchema.safeParse(req.params.nickname);
  if (!parsed.success) throw badRequest("invalid_nickname", "Nickname Minecraft non valido.");
  enforce(`player-lookup:${req.auth!.userId}`, 60, 60_000);
  const p = await resolvePlayer(parsed.data);
  const motives = await prisma.motive.findMany({
    where: { deletedAt: null, AND: [targetWhere(p.key, p.uuid)] },
    select: { severity: true, usages: { where: { killRecord: ACTIVE_KILL }, select: { killRecordId: true } } },
  });
  const available = motives.filter((m) => m.usages.length === 0);
  const body: PlayerLookup = {
    nickname: p.nickname,
    uuid: p.uuid,
    verified: p.verified,
    motives: { available: available.length, used: motives.length - available.length, bySeverity: countSeverity(available) },
  };
  res.json(body);
});

databaseRouter.use("/motives", motivesRouter);
databaseRouter.use("/kills", killsRouter);
databaseRouter.use("/", documentsRouter);
