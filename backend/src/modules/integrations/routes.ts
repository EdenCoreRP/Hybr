import { Router } from "express";
import {
  createTokenSchema,
  forumImportSchema,
  forumKey,
  forumLookupQuerySchema,
  forumSyncSchema,
  type ForumImportResult,
  type ForumLookupResult,
  type ForumSyncResult,
  type IntegrationTokenItem,
} from "@hybris/shared";
import { prisma } from "../../lib/db.js";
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

async function findByForumUrl(url: string) {
  const key = forumKey(url);
  if (!key) throw badRequest("invalid_url");
  return prisma.killRecord.findFirst({
    where: { forumKey: key, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, number: true, status: true, targetNickname: true },
  });
}

integrationsRouter.get("/forum/lookup", requireIntegrationToken("forum.sync", "kills.write"), async (req, res) => {
  const { url } = parseQuery(forumLookupQuerySchema, req);
  const k = await findByForumUrl(url);
  const body: ForumLookupResult = k
    ? { matched: true, id: k.id, code: killCode(k.number), status: k.status, target: k.targetNickname, link: `/database/abbattimenti/${k.id}` }
    : { matched: false };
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
