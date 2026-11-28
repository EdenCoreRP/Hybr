import { Router } from "express";
import {
  documentInputSchema,
  documentUpdateSchema,
  folderInputSchema,
  folderListQuerySchema,
  type DocumentDetail,
  type DocumentSummary,
  type FolderItem,
  type FolderListing,
} from "@hybris/shared";
import { prisma, type Prisma, type Tx } from "../../lib/db.js";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import { idParam, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import type { Actor } from "../auth/context.js";
import { getActor, has, NO_RANK, requirePermission } from "../rbac/service.js";
import { canEditOwned, excerpt, personSelect, toPerson } from "./common.js";

export const documentsRouter = Router();

const MAX_DEPTH = 6;

function visibleDocs(actor: Actor): Prisma.DocumentWhereInput {
  return { deletedAt: null, OR: [{ audienceRank: null }, { audienceRank: { gte: actor.rank } }] };
}

function assertAudience(actor: Actor, audienceRank: number | null) {
  if (audienceRank !== null && (actor.rank === NO_RANK || audienceRank < actor.rank)) {
    throw badRequest("invalid_audience", "La visibilità scelta deve includere il tuo grado.");
  }
}

async function folderPath(db: Tx | typeof prisma, folderId: string | null): Promise<Array<{ id: string; name: string; parentId: string | null; createdById: string | null }>> {
  const path: Array<{ id: string; name: string; parentId: string | null; createdById: string | null }> = [];
  let cursor = folderId;
  while (cursor && path.length <= MAX_DEPTH + 1) {
    const f = await db.documentFolder.findUnique({ where: { id: cursor }, select: { id: true, name: true, parentId: true, createdById: true } });
    if (!f) break;
    path.unshift(f);
    cursor = f.parentId;
  }
  return path;
}

async function assertUniqueName(db: Tx | typeof prisma, parentId: string | null, name: string, exceptId?: string) {
  const clash = await db.documentFolder.findFirst({
    where: { parentId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
  if (clash) throw conflict("folder_exists", "In questa posizione esiste già una cartella con questo nome.");
}

const docSummarySelect = {
  id: true,
  title: true,
  folderId: true,
  pinned: true,
  audienceRank: true,
  body: true,
  updatedAt: true,
  createdBy: { select: personSelect },
} as const;

type DocRow = Prisma.DocumentGetPayload<{ select: typeof docSummarySelect }>;

function toDocSummary(d: DocRow): DocumentSummary {
  return {
    id: d.id,
    title: d.title,
    folderId: d.folderId,
    pinned: d.pinned,
    audienceRank: d.audienceRank,
    excerpt: excerpt(d.body),
    updatedAt: d.updatedAt.toISOString(),
    author: toPerson(d.createdBy),
  };
}

// ---- listing (folder explorer) ----

documentsRouter.get("/folders", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const q = parseQuery(folderListQuerySchema, req);
  const folderId = q.folderId ?? null;

  let current: FolderListing["folder"] = null;
  let path: FolderListing["path"] = [];
  if (folderId) {
    const chain = await folderPath(prisma, folderId);
    const last = chain[chain.length - 1];
    if (!last || last.id !== folderId) throw notFound();
    current = { id: last.id, name: last.name, parentId: last.parentId, canEdit: canEditOwned(actor, last.createdById, "documents.write", "documents.manage") };
    path = chain.map(({ id, name }) => ({ id, name }));
  }

  if (q.q) {
    const docs = await prisma.document.findMany({
      where: {
        AND: [visibleDocs(actor), { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { body: { contains: q.q, mode: "insensitive" } }] }],
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: docSummarySelect,
    });
    const body: FolderListing = { folder: current, path, folders: [], documents: docs.map(toDocSummary), search: q.q };
    res.json(body);
    return;
  }

  const [folders, docs] = await Promise.all([
    prisma.documentFolder.findMany({
      where: { parentId: folderId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        parentId: true,
        updatedAt: true,
        createdById: true,
        _count: { select: { children: true, documents: { where: visibleDocs(actor) } } },
      },
    }),
    prisma.document.findMany({
      where: { AND: [visibleDocs(actor), { folderId }] },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      select: docSummarySelect,
    }),
  ]);
  const items: FolderItem[] = folders.map((f) => ({
    id: f.id,
    name: f.name,
    parentId: f.parentId,
    folderCount: f._count.children,
    documentCount: f._count.documents,
    updatedAt: f.updatedAt.toISOString(),
    canEdit: canEditOwned(actor, f.createdById, "documents.write", "documents.manage"),
  }));
  const body: FolderListing = { folder: current, path, folders: items, documents: docs.map(toDocSummary), search: null };
  res.json(body);
});

// ---- folders ----

documentsRouter.post("/folders", requirePermission("documents.write"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(folderInputSchema, req);
  const parentId = input.parentId ?? null;
  const folder = await prisma.$transaction(async (tx) => {
    if (parentId) {
      const chain = await folderPath(tx, parentId);
      if (chain[chain.length - 1]?.id !== parentId) throw notFound("parent_not_found");
      if (chain.length >= MAX_DEPTH) throw badRequest("too_deep", `Massimo ${MAX_DEPTH} livelli di cartelle.`);
    }
    await assertUniqueName(tx, parentId, input.name);
    const f = await tx.documentFolder.create({ data: { name: input.name, parentId, createdById: actor.id } });
    await audit({ action: "folder.created", actorId: actor.id, targetType: "folder", targetId: f.id, meta: { name: f.name }, req }, tx);
    return f;
  });
  res.status(201).json({ id: folder.id });
});

documentsRouter.patch("/folders/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const input = parseBody(folderInputSchema.partial(), req);
  const current = await prisma.documentFolder.findUnique({ where: { id } });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "documents.write", "documents.manage")) throw forbidden();
  const parentId = input.parentId === undefined ? current.parentId : input.parentId;
  await prisma.$transaction(async (tx) => {
    if (parentId !== current.parentId && parentId) {
      const chain = await folderPath(tx, parentId);
      if (chain[chain.length - 1]?.id !== parentId) throw notFound("parent_not_found");
      if (chain.some((f) => f.id === id)) throw badRequest("folder_cycle", "Non puoi spostare una cartella dentro sé stessa.");
      if (chain.length >= MAX_DEPTH) throw badRequest("too_deep", `Massimo ${MAX_DEPTH} livelli di cartelle.`);
    }
    const name = input.name ?? current.name;
    if (name !== current.name || parentId !== current.parentId) await assertUniqueName(tx, parentId, name, id);
    await tx.documentFolder.update({ where: { id }, data: { name, parentId } });
    await audit(
      { action: "folder.updated", actorId: actor.id, targetType: "folder", targetId: id, meta: { name, renamedFrom: name !== current.name ? current.name : undefined, moved: parentId !== current.parentId }, req },
      tx,
    );
  });
  res.json({ ok: true });
});

documentsRouter.delete("/folders/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.documentFolder.findUnique({
    where: { id },
    include: { _count: { select: { children: true, documents: { where: { deletedAt: null } } } } },
  });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "documents.write", "documents.manage")) throw forbidden();
  if (current._count.children > 0 || current._count.documents > 0) throw conflict("folder_not_empty", "La cartella non è vuota.");
  await prisma.$transaction(async (tx) => {
    await tx.documentFolder.delete({ where: { id } });
    await audit({ action: "folder.deleted", actorId: actor.id, targetType: "folder", targetId: id, meta: { name: current.name }, req }, tx);
  });
  res.status(204).end();
});

// ---- documents ----

documentsRouter.get("/documents/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const d = await prisma.document.findFirst({
    where: { id, ...visibleDocs(actor) },
    select: { ...docSummarySelect, createdAt: true, createdById: true, updatedBy: { select: personSelect } },
  });
  if (!d) throw notFound();
  const path = (await folderPath(prisma, d.folderId)).map(({ id: fid, name }) => ({ id: fid, name }));
  const body: DocumentDetail = {
    id: d.id,
    title: d.title,
    folderId: d.folderId,
    pinned: d.pinned,
    audienceRank: d.audienceRank,
    updatedAt: d.updatedAt.toISOString(),
    author: toPerson(d.createdBy),
    body: d.body,
    createdAt: d.createdAt.toISOString(),
    updatedBy: toPerson(d.updatedBy),
    path,
    canEdit: canEditOwned(actor, d.createdById, "documents.write", "documents.manage"),
  };
  res.json(body);
});

documentsRouter.post("/documents", requirePermission("documents.write"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(documentInputSchema, req);
  assertAudience(actor, input.audienceRank);
  if (input.pinned && !has(actor, "documents.manage")) throw forbidden("missing_permission", "Solo chi gestisce i documenti può fissarli.");
  const folderId = input.folderId ?? null;
  const doc = await prisma.$transaction(async (tx) => {
    if (folderId && !(await tx.documentFolder.findUnique({ where: { id: folderId }, select: { id: true } }))) throw notFound("folder_not_found");
    const d = await tx.document.create({
      data: {
        folderId,
        title: input.title,
        body: input.body,
        audienceRank: input.audienceRank,
        pinned: input.pinned,
        createdById: actor.id,
        updatedById: actor.id,
      },
    });
    await audit({ action: "document.created", actorId: actor.id, targetType: "document", targetId: d.id, meta: { title: d.title }, req }, tx);
    return d;
  });
  res.status(201).json({ id: doc.id });
});

documentsRouter.patch("/documents/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.document.findFirst({ where: { id, ...visibleDocs(actor) } });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "documents.write", "documents.manage")) throw forbidden();
  const input = parseBody(documentUpdateSchema, req);
  if (input.audienceRank !== undefined) assertAudience(actor, input.audienceRank);
  if (input.pinned !== undefined && input.pinned !== current.pinned && !has(actor, "documents.manage")) {
    throw forbidden("missing_permission", "Solo chi gestisce i documenti può fissarli.");
  }
  await prisma.$transaction(async (tx) => {
    if (input.folderId && !(await tx.documentFolder.findUnique({ where: { id: input.folderId }, select: { id: true } }))) throw notFound("folder_not_found");
    await tx.document.update({
      where: { id },
      data: {
        ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.audienceRank !== undefined ? { audienceRank: input.audienceRank } : {}),
        ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
        updatedById: actor.id,
      },
    });
    await audit(
      { action: "document.updated", actorId: actor.id, targetType: "document", targetId: id, meta: { title: input.title ?? current.title, fields: Object.keys(input), byManager: current.createdById !== actor.id }, req },
      tx,
    );
  });
  res.json({ ok: true });
});

documentsRouter.delete("/documents/:id", requirePermission("database.read"), async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const current = await prisma.document.findFirst({ where: { id, ...visibleDocs(actor) } });
  if (!current) throw notFound();
  if (!canEditOwned(actor, current.createdById, "documents.write", "documents.manage")) throw forbidden();
  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.id, pinned: false } });
    await audit({ action: "document.deleted", actorId: actor.id, targetType: "document", targetId: id, meta: { title: current.title }, req }, tx);
  });
  res.status(204).end();
});
