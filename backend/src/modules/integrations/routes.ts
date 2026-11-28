import { Router } from "express";
import {
  createTokenSchema,
  forumKey,
  forumLookupQuerySchema,
  forumSyncSchema,
  type ForumLookupResult,
  type ForumSyncResult,
  type IntegrationTokenItem,
} from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { idParam, iso, parseBody, parseQuery } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { authenticated } from "../auth/middleware.js";
import { changeKillStatus } from "../database/kills.js";
import { killCode } from "../database/common.js";
import { getActor, requirePermission } from "../rbac/service.js";
import { newIntegrationToken, requireIntegrationToken } from "./tokens.js";

const MAX_ACTIVE_TOKENS = 5;

// ---- token management (session + CSRF, mounted under /me/tokens) ----

export const tokensRouter = Router();
tokensRouter.use(authenticated, requirePermission("kills.manage"));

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

integrationsRouter.get("/forum/lookup", requireIntegrationToken("forum.sync", "kills.manage"), async (req, res) => {
  const { url } = parseQuery(forumLookupQuerySchema, req);
  const k = await findByForumUrl(url);
  const body: ForumLookupResult = k
    ? { matched: true, id: k.id, code: killCode(k.number), status: k.status, target: k.targetNickname, link: `/database/abbattimenti/${k.id}` }
    : { matched: false };
  res.json(body);
});

integrationsRouter.post("/forum/sync", requireIntegrationToken("forum.sync", "kills.manage"), async (req, res) => {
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
