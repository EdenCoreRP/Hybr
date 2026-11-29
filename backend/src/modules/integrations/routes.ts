import { Router } from "express";
import {
  createTokenSchema,
  forumImportSchema,
  forumKey,
  forumDecisionSchema,
  forumLinkSchema,
  forumLookupManySchema,
  forumLookupQuerySchema,
  forumPost,
  forumSyncSchema,
  nicknameSchema,
  type ForumDecisionResult,
  type ForumDraft,
  type ForumDraftsResult,
  type ForumImportResult,
  type ForumLinkResult,
  type ForumLookupManyResult,
  type ForumLookupResult,
  type ForumSyncResult,
  type IntegrationTokenItem,
  type PlayerMotivesResult,
} from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { romeEndOfDay } from "../../lib/time.js";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { authenticated } from "../auth/middleware.js";
import { changeKillStatus, createKillRecord } from "../database/kills.js";
import { ACTIVE_KILL, killCode, motiveCode, targetWhere } from "../database/common.js";
import { resolvePlayer } from "../minecraft/players.js";
import { getActor, requirePermission } from "../rbac/service.js";
import { newIntegrationToken, requireIntegrationToken } from "./tokens.js";

const MAX_ACTIVE_TOKENS = 5;

// ---- token management (session + CSRF, mounted under /me/tokens) ----

export const tokensRouter = Router();
tokensRouter.use(authenticated, requirePermission("kills.write"));

tokensRouter.get("/", async (req, res) => {
  const rows = await prisma.integrationToken.findMany({
    where: { userId: req.auth!.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: { createdAt: "desc" },
  });
  const body: IntegrationTokenItem[] = rows.map((t) => ({
    id: t.id,
    name: t.name,
    prefix: t.prefix,
    scopes: t.scopes,
    createdAt: t.createdAt.toISOString(),
    lastUsedAt: iso(t.lastUsedAt),
    expiresAt: iso(t.expiresAt),
  }));
  res.json(body);
});

tokensRouter.post("/", async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(createTokenSchema, req);
  const active = await prisma.integrationToken.count({ where: { userId: actor.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
  if (active >= MAX_ACTIVE_TOKENS) throw conflict("too_many_tokens", `Hai già ${MAX_ACTIVE_TOKENS} token attivi: revocane uno.`);
  const { token, prefix, hash } = newIntegrationToken();
  const row = await prisma.$transaction(async (tx) => {
    const t = await tx.integrationToken.create({
      data: {
        userId: actor.id,
        name: input.name,
        prefix,
        tokenHash: hash,
        scopes: ["forum.sync"],
        expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
      },
    });
    await audit({ action: "integration.token_created", actorId: actor.id, targetType: "token", targetId: t.id, meta: { name: t.name, prefix, expiresAt: iso(t.expiresAt) }, req }, tx);
    return t;
  });
  // The token itself is returned exactly once; only its hash is stored.
  res.status(201).json({ id: row.id, token, prefix, expiresAt: iso(row.expiresAt) });
});

tokensRouter.delete("/:id", async (req, res) => {
  const actor = await getActor(req);
  const id = idParam(req);
  const r = await prisma.integrationToken.updateMany({ where: { id, userId: actor.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count === 0) throw notFound();
  await audit({ action: "integration.token_revoked", actorId: actor.id, targetType: "token", targetId: id, req });
  res.status(204).end();
});

// ---- forum extension (Bearer token, mounted under /integrations before cookie/origin middleware) ----

export const integrationsRouter = Router();

const lookupSelect = { id: true, number: true, status: true, targetNickname: true, expiresAt: true, forumKey: true } as const;

async function findByForumUrl(url: string) {
  const key = forumKey(url);
  if (!key) throw badRequest("invalid_url");
  return prisma.killRecord.findFirst({ where: { forumKey: key, deletedAt: null }, orderBy: { createdAt: "desc" }, select: lookupSelect });
}

integrationsRouter.get("/forum/lookup", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const { url } = parseQuery(forumLookupQuerySchema, req);
  const k = await findByForumUrl(url);
  const body: ForumLookupResult = k
    ? { matched: true, id: k.id, code: killCode(k.number), status: k.status, target: k.targetNickname, link: `/database/abbattimenti/${k.id}`, expiresAt: iso(k.expiresAt) }
    : { matched: false };
  res.json(body);
});

/** For the badges on forum list pages: which of the visible topics are already HYBRIS requests. */
integrationsRouter.post("/forum/lookup-many", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const { urls } = parseBody(forumLookupManySchema, req);
  const byKey = new Map<string, string>();
  for (const url of urls) {
    const key = forumKey(url);
    if (key && !byKey.has(key)) byKey.set(key, url);
  }
  const rows = byKey.size
    ? await prisma.killRecord.findMany({ where: { forumKey: { in: [...byKey.keys()] }, deletedAt: null }, orderBy: { createdAt: "asc" }, select: lookupSelect })
    : [];
  const items = new Map<string, ForumLookupManyResult["items"][number]>();
  for (const k of rows) {
    const url = k.forumKey ? byKey.get(k.forumKey) : undefined;
    if (url) items.set(url, { url, id: k.id, code: killCode(k.number), status: k.status, target: k.targetNickname, link: `/database/abbattimenti/${k.id}`, expiresAt: iso(k.expiresAt) });
  }
  const body: ForumLookupManyResult = { items: [...items.values()] };
  res.json(body);
});

/**
 * The member's requests prepared on HYBRIS and not on the forum yet, each with the topic title and
 * text in the forum's form layout ("Io" is the member posting it).
 */
integrationsRouter.get("/forum/drafts", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const actor = req.integration!.actor;
  const rows = await prisma.killRecord.findMany({
    where: { createdById: actor.id, forumKey: null, deletedAt: null, status: { in: ["DA_VALUTARE", "IN_ESECUZIONE"] } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      number: true,
      kind: true,
      status: true,
      targetNickname: true,
      participants: { select: { user: { select: { id: true, displayName: true, minecraft: { select: { nickname: true } } } } } },
      motives: { select: { motive: { select: { title: true, severity: true, videoUrl: true, occurredAt: true } } } },
    },
  });
  const items: ForumDraft[] = rows.map((r) => {
    const post = forumPost({
      kind: r.kind,
      target: r.targetNickname,
      participants: r.participants.filter((p) => p.user.id !== actor.id).map((p) => p.user.minecraft?.nickname ?? p.user.displayName),
      motives: r.motives.map((m) => m.motive).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime()),
    });
    return { id: r.id, code: killCode(r.number), target: r.targetNickname, kind: r.kind, status: r.status, title: post.title, text: post.text, link: `/database/abbattimenti/${r.id}` };
  });
  const mc = await prisma.minecraftAccount.findUnique({ where: { userId: actor.id }, select: { nickname: true } });
  const body: ForumDraftsResult = { me: mc?.nickname ?? null, items };
  res.json(body);
});

/**
 * The free motives on a player, for the forum's request form: typing the name in "Utente colpito"
 * fills "Elenco dei motivi" and "Prove" with them.
 */
integrationsRouter.get("/players/:nickname/motives", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const parsed = nicknameSchema.safeParse(req.params.nickname);
  if (!parsed.success) throw badRequest("invalid_nickname");
  const player = await resolvePlayer(parsed.data);
  const rows = await prisma.motive.findMany({
    where: { deletedAt: null, AND: [targetWhere(player.key, player.uuid)], usages: { none: { killRecord: ACTIVE_KILL } } },
    orderBy: [{ occurredAt: "asc" }, { number: "asc" }],
    take: 30,
    select: { id: true, number: true, title: true, severity: true, videoUrl: true, occurredAt: true, takenBy: { select: { displayName: true } } },
  });
  const body: PlayerMotivesResult = {
    player: { nickname: player.nickname, uuid: player.uuid },
    motives: rows.map((m) => ({ id: m.id, code: motiveCode(m.number), title: m.title, severity: m.severity, videoUrl: m.videoUrl, occurredAt: m.occurredAt.toISOString(), takenBy: m.takenBy?.displayName ?? null })),
  };
  res.json(body);
});

/**
 * The staff's reply on the topic (who approved or cancelled it, and their message), read by the
 * extension. On an approval the date in the message ("fino al 04/12/2026") becomes the deadline.
 */
integrationsRouter.post("/forum/decision", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const actor = req.integration!.actor;
  const input = parseBody(forumDecisionSchema, req);
  const k = await findByForumUrl(input.url);
  if (!k) {
    const body: ForumDecisionResult = { matched: false };
    res.json(body);
    return;
  }
  const current = await prisma.killRecord.findUniqueOrThrow({
    where: { id: k.id },
    select: { status: true, expiresAt: true, decisionOutcome: true, decisionAuthor: true, decisionText: true, decisionUrl: true },
  });
  const deadline = input.outcome === "APPROVATA" && input.deadline && current.status !== "ANNULLATA" ? romeEndOfDay(input.deadline) : null;
  const newExpiry = deadline && current.expiresAt?.getTime() !== deadline.getTime() ? deadline : null;
  const same =
    current.decisionOutcome === input.outcome && current.decisionAuthor === input.author && current.decisionText === input.text && (current.decisionUrl ?? null) === (input.postUrl ?? null);
  if (same && !newExpiry) {
    const body: ForumDecisionResult = { matched: true, code: killCode(k.number), changed: false, expiresAt: iso(current.expiresAt) };
    res.json(body);
    return;
  }
  await prisma.$transaction(async (tx) => {
    await tx.killRecord.update({
      where: { id: k.id },
      data: {
        decisionOutcome: input.outcome,
        decisionAuthor: input.author,
        decisionRole: input.role ?? null,
        decisionText: input.text,
        decisionAt: input.postedAt ?? null,
        decisionUrl: input.postUrl ?? null,
        ...(newExpiry ? { expiresAt: newExpiry } : {}),
      },
    });
    await audit(
      { action: "kill.decision_recorded", actorId: actor.id, targetType: "kill", targetId: k.id, meta: { code: killCode(k.number), by: input.author, outcome: input.outcome, deadline: input.deadline ?? null }, req },
      tx,
    );
  });
  const body: ForumDecisionResult = { matched: true, code: killCode(k.number), changed: true, expiresAt: iso(newExpiry ?? current.expiresAt) };
  res.json(body);
});

/** Links a prepared request to the topic the member just published (done by the extension on its own). */
integrationsRouter.post("/forum/link", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const actor = req.integration!.actor;
  const { url, id } = parseBody(forumLinkSchema, req);
  const key = forumKey(url);
  if (!key) throw badRequest("invalid_url");
  const k = await prisma.killRecord.findFirst({ where: { id, deletedAt: null }, select: { id: true, number: true, status: true, forumKey: true, createdById: true } });
  if (!k) throw notFound();
  if (k.createdById !== actor.id && !actor.permissions.has("kills.manage")) throw forbidden();
  if (k.forumKey && k.forumKey !== key) throw conflict("already_linked", "Questa richiesta è già collegata a un altro topic.");
  const other = await findByForumUrl(url);
  if (other && other.id !== k.id) throw conflict("topic_taken", `Questo topic è già collegato a ${killCode(other.number)}.`);
  await prisma.$transaction(async (tx) => {
    await tx.killRecord.update({ where: { id: k.id }, data: { forumUrl: url, forumKey: key, updatedById: actor.id } });
    await audit({ action: "kill.forum_linked", actorId: actor.id, targetType: "kill", targetId: k.id, meta: { code: killCode(k.number), url }, req }, tx);
  });
  const body: ForumLinkResult = { id: k.id, code: killCode(k.number), status: k.status, link: `/database/abbattimenti/${k.id}` };
  res.json(body);
});

integrationsRouter.post("/forum/sync", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const { url, status, title } = parseBody(forumSyncSchema, req);
  const k = await findByForumUrl(url);
  if (!k) {
    const body: ForumSyncResult = { matched: false };
    res.json(body);
    return;
  }
  const r = await changeKillStatus({
    killId: k.id,
    actorId: req.integration!.actor.id,
    to: status,
    note: title ? `Sincronizzato dal forum · ${title.slice(0, 120)}` : null,
    source: "forum",
    req,
  });
  const body: ForumSyncResult = { matched: true, code: r.code, changed: r.changed, status: r.status, ...(r.reason ? { reason: r.reason } : {}) };
  res.json(body);
});

/**
 * Creates motives and the request from what the extension read on a forum topic, after the
 * member confirmed it in the extension. The extension only reads the page; nothing is sent to
 * the forum. A motive already on file for the same player and video is reused, not duplicated.
 */
integrationsRouter.post("/forum/import", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const actor = req.integration!.actor;
  if (!actor.permissions.has("motives.write")) throw forbidden("missing_permission", "Serve il permesso di registrare motivi.");
  const input = parseBody(forumImportSchema, req);

  const existing = await findByForumUrl(input.url);
  if (existing) {
    const body: ForumImportResult = { created: false, reason: "already_linked", id: existing.id, code: killCode(existing.number), status: existing.status };
    res.json(body);
    return;
  }

  const player = await resolvePlayer(input.targetNickname);
  const wanted = new Set(input.candidates.map((c) => c.toLowerCase()));
  wanted.delete(player.nickname.toLowerCase());
  const accounts = wanted.size
    ? await prisma.minecraftAccount.findMany({ where: { user: { status: "ACTIVE", deletedAt: null } }, select: { userId: true, nickname: true } })
    : [];
  const participants = accounts.filter((a) => wanted.has(a.nickname.toLowerCase()));

  const result = await prisma.$transaction(async (tx) => {
    const motiveIds: string[] = [];
    const seenVideos = new Set<string>();
    for (const m of input.motives) {
      if (seenVideos.has(m.videoUrl)) continue;
      seenVideos.add(m.videoUrl);
      const same = await tx.motive.findFirst({
        where: { deletedAt: null, videoUrl: m.videoUrl, AND: [targetWhere(player.key, player.uuid)] },
        select: { id: true, number: true, usages: { where: { killRecord: ACTIVE_KILL }, select: { killRecordId: true } } },
      });
      if (same && same.usages.length > 0) throw conflict("motive_in_use", `Il motivo ${motiveCode(same.number)} è già in un'altra richiesta.`);
      if (same) {
        motiveIds.push(same.id);
        continue;
      }
      const created = await tx.motive.create({
        data: {
          targetNickname: player.nickname,
          targetKey: player.key,
          targetUuid: player.uuid,
          title: m.title,
          severity: m.severity,
          videoUrl: m.videoUrl,
          occurredAt: new Date(),
          takenById: actor.id,
          createdById: actor.id,
        },
        select: { id: true, number: true },
      });
      await audit(
        { action: "motive.created", actorId: actor.id, targetType: "motive", targetId: created.id, meta: { code: motiveCode(created.number), target: player.nickname, severity: m.severity, title: m.title, source: "forum" }, req },
        tx,
      );
      motiveIds.push(created.id);
    }
    return createKillRecord(tx, {
      actorId: actor.id,
      kind: input.kind,
      status: input.status,
      player,
      participantIds: [...new Set(participants.map((p) => p.userId))],
      motiveIds,
      forumUrl: input.url,
      source: "forum",
    });
  });

  const body: ForumImportResult = { created: true, id: result.id, code: result.code, status: input.status, motives: input.motives.length, participants: participants.map((p) => p.nickname) };
  res.status(201).json(body);
});
