import { Router } from "express";
import {
  announcementListQuerySchema,
  createAnnouncementSchema,
  pinAnnouncementSchema,
  updateAnnouncementSchema,
  type Announcement,
  type Paginated,
} from "@hybris/shared";
import { prisma, type Prisma } from "../../lib/db.js";
import { badRequest, forbidden, notFound } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import type { Actor } from "../auth/context.js";
import { authenticated } from "../auth/middleware.js";
import { notifyUsers } from "../notifications/service.js";
import { getActor, has, NO_RANK, requirePermission } from "../rbac/service.js";
import { getSetting } from "../settings/service.js";
import type { AnnouncementKind } from "../../generated/prisma/client.js";

export const announcementsRouter = Router();
announcementsRouter.use(authenticated);

export const announcementSelect = {
  id: true,
  kind: true,
  title: true,
  body: true,
  pinned: true,
  audienceRank: true,
  createdAt: true,
  updatedAt: true,
  editedAt: true,
  authorId: true,
  author: { select: { id: true, displayName: true, minecraft: { select: { uuid: true } } } },
} as const;

type Row = {
  id: string;
  kind: AnnouncementKind;
  title: string;
  body: string;
  pinned: boolean;
  audienceRank: number | null;
  createdAt: Date;
  updatedAt: Date;
  editedAt: Date | null;
  authorId: string | null;
  author: { id: string; displayName: string; minecraft: { uuid: string } | null } | null;
};

export function visibleTo(actor: Actor): Prisma.AnnouncementWhereInput {
  return { deletedAt: null, OR: [{ audienceRank: null }, { audienceRank: { gte: actor.rank } }] };
}

function canEdit(actor: Actor, row: { authorId: string | null }) {
  return has(actor, "announcements.manage") || (row.authorId === actor.id && has(actor, "announcements.write"));
}

export function toAnnouncement(row: Row, actor: Actor): Announcement {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    pinned: row.pinned,
    audienceRank: row.audienceRank,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    editedAt: iso(row.editedAt),
    author: row.author
      ? { id: row.author.id, displayName: row.author.displayName, minecraftUuid: row.author.minecraft?.uuid ?? null }
      : null,
    canEdit: canEdit(actor, row),
  };
}

async function loadVisible(id: string, actor: Actor) {
  const row = await prisma.announcement.findFirst({ where: { id, ...visibleTo(actor) }, select: announcementSelect });
  if (!row) throw notFound();
  return row;
}

function assertAudience(actor: Actor, audienceRank: number | null) {
  // An author can narrow the audience but never publish to a circle they are not part of.
  if (audienceRank !== null && (actor.rank === NO_RANK || audienceRank < actor.rank)) {
    throw badRequest("invalid_audience", "Il pubblico scelto deve includere il tuo grado.");
  }
}

announcementsRouter.get("/", requirePermission("announcements.read"), async (req, res) => {
  const actor = await getActor(req);
  const q = parseQuery(announcementListQuerySchema, req);
  const where: Prisma.AnnouncementWhereInput = { ...visibleTo(actor), ...(q.kind ? { kind: q.kind } : {}) };
  const [rows, total] = await Promise.all([
    prisma.announcement.findMany({
      where,
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: announcementSelect,
    }),
    prisma.announcement.count({ where }),
  ]);
  const body: Paginated<Announcement> = { items: rows.map((r) => toAnnouncement(r, actor)), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

announcementsRouter.post("/", requirePermission("announcements.write"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(createAnnouncementSchema, req);
  if (input.pinned && !has(actor, "announcements.manage")) throw forbidden("missing_permission", "Solo i moderatori possono fissare.");
  assertAudience(actor, input.audienceRank);

  const notify = (input.kind === "OFFICIAL" || input.kind === "ALERT") && (await getSetting("announcements.notify"));
  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.announcement.create({
      data: {
        authorId: actor.id,
        kind: input.kind,
        title: input.title,
        body: input.body,
        pinned: input.pinned,
        audienceRank: input.audienceRank,
      },
      select: announcementSelect,
    });
    await audit(
      {
        action: "announcement.created",
        actorId: actor.id,
        targetType: "announcement",
        targetId: row.id,
        meta: { title: row.title, kind: row.kind, audienceRank: row.audienceRank },
        req,
      },
      tx,
    );
    if (notify) {
      const audience = await tx.user.findMany({
        where: {
          status: "ACTIVE",
          deletedAt: null,
          NOT: { id: actor.id },
          ...(input.audienceRank !== null ? { grade: { rank: { lte: input.audienceRank } } } : {}),
        },
        select: { id: true },
      });
      await notifyUsers(
        audience.map((u) => u.id),
        { kind: "ANNOUNCEMENT", title: input.kind === "ALERT" ? `Avviso: ${input.title}` : input.title, link: "/comunicazioni" },
        tx,
      );
    }
    return row;
  });
  res.status(201).json(toAnnouncement(created, actor));
});

announcementsRouter.patch("/:id", requirePermission("announcements.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const row = await loadVisible(id, actor);
  if (!canEdit(actor, row)) throw forbidden();
  const input = parseBody(updateAnnouncementSchema, req);
  if (input.audienceRank !== undefined) assertAudience(actor, input.audienceRank);
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.announcement.update({
      where: { id },
      data: {
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.audienceRank !== undefined ? { audienceRank: input.audienceRank } : {}),
        editedAt: new Date(),
      },
      select: announcementSelect,
    });
    await audit(
      {
        action: "announcement.updated",
        actorId: actor.id,
        targetType: "announcement",
        targetId: id,
        meta: { title: u.title, fields: Object.keys(input), byModerator: row.authorId !== actor.id },
        req,
      },
      tx,
    );
    return u;
  });
  res.json(toAnnouncement(updated, actor));
});

announcementsRouter.post("/:id/pin", requirePermission("announcements.manage"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  await loadVisible(id, actor);
  const { pinned } = parseBody(pinAnnouncementSchema, req);
  await prisma.$transaction(async (tx) => {
    await tx.announcement.update({ where: { id }, data: { pinned } });
    await audit({ action: "announcement.pinned", actorId: actor.id, targetType: "announcement", targetId: id, meta: { pinned }, req }, tx);
  });
  res.json({ ok: true });
});

announcementsRouter.delete("/:id", requirePermission("announcements.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const row = await loadVisible(id, actor);
  if (!canEdit(actor, row)) throw forbidden();
  await prisma.$transaction(async (tx) => {
    await tx.announcement.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.id, pinned: false } });
    await audit(
      { action: "announcement.deleted", actorId: actor.id, targetType: "announcement", targetId: id, meta: { title: row.title, byModerator: row.authorId !== actor.id }, req },
      tx,
    );
  });
  res.status(204).end();
});
