import { Router, type Request } from "express";
import { pluginHeartbeatSchema, pluginLinkConsumeSchema, pluginPresenceSchema, uuidSchema } from "@hybris/shared";
import { prisma, type Tx } from "../../lib/db.js";
import { HttpError, badRequest } from "../../lib/errors.js";
import { parseBody } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { consumeLinkCode } from "../minecraft/link.js";
import { getSetting } from "../settings/service.js";
import { enforce } from "../../lib/rateLimit.js";
import { requirePluginSignature } from "./hmac.js";

export const pluginRouter = Router();

async function trackNickname(tx: Tx, account: { id: string; userId: string; nickname: string }, nickname: string) {
  if (account.nickname === nickname) return;
  await tx.minecraftAccount.update({ where: { id: account.id }, data: { nickname } });
  await audit(
    {
      action: "minecraft.nickname_changed",
      actorId: account.userId,
      targetType: "user",
      targetId: account.userId,
      meta: { from: account.nickname, to: nickname },
      ip: null,
    },
    tx,
  );
}

pluginRouter.post("/link/consume", requirePluginSignature("link"), async (req: Request, res) => {
  const input = parseBody(pluginLinkConsumeSchema, req);
  enforce(`link-consume:${input.uuid}`, 5, 10 * 60 * 1000);
  try {
    const result = await consumeLinkCode(input);
    res.json({ ok: true, displayName: result.displayName });
  } catch (err) {
    if (err instanceof HttpError) {
      await audit({
        action: "minecraft.link_failed",
        success: false,
        targetType: "minecraft",
        targetId: input.uuid,
        meta: { reason: err.code, nickname: input.nickname },
        ip: null,
      });
    }
    throw err;
  }
});

pluginRouter.post("/presence", requirePluginSignature("presence"), async (req, res) => {
  const { event, uuid, nickname } = parseBody(pluginPresenceSchema, req);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const account = await tx.minecraftAccount.findUnique({ where: { uuid }, select: { id: true, userId: true, nickname: true } });
    if (!account) return;
    await trackNickname(tx, account, nickname);
    await tx.minecraftAccount.update({
      where: { id: account.id },
      data: event === "join" ? { online: true, lastSeenAt: now, lastJoinAt: now } : { online: false, lastSeenAt: now },
    });
  });
  res.status(204).end();
});

pluginRouter.post("/heartbeat", requirePluginSignature("presence"), async (req, res) => {
  const { server, players } = parseBody(pluginHeartbeatSchema, req);
  const serverId = req.pluginKeyId!;
  const now = new Date();
  const uuids = players.map((p) => p.uuid);
  const byUuid = new Map(players.map((p) => [p.uuid, p]));

  await prisma.$transaction(async (tx) => {
    const status = {
      online: true,
      playerCount: players.length,
      maxPlayers: server.maxPlayers,
      motd: server.motd ?? null,
      version: server.version ?? null,
      tps: server.tps ?? null,
      lastHeartbeatAt: now,
    };
    await tx.serverStatus.upsert({ where: { id: serverId }, create: { id: serverId, ...status }, update: status });

    const linked = await tx.minecraftAccount.findMany({
      where: { uuid: { in: uuids } },
      select: { id: true, uuid: true, userId: true, nickname: true },
    });
    for (const account of linked) {
      const p = byUuid.get(account.uuid)!;
      await trackNickname(tx, account, p.nickname);
      await tx.minecraftAccount.update({
        where: { id: account.id },
        data: {
          online: true,
          lastSeenAt: now,
          ...(p.playtimeTicks !== undefined ? { playtimeSeconds: Math.min(2_147_483_647, Math.floor(p.playtimeTicks / 20)) } : {}),
        },
      });
    }
    await tx.minecraftAccount.updateMany({ where: { online: true, uuid: { notIn: uuids } }, data: { online: false } });
  });
  res.status(204).end();
});

pluginRouter.post("/shutdown", requirePluginSignature("presence"), async (req, res) => {
  const now = new Date();
  await prisma.$transaction([
    prisma.serverStatus.updateMany({ where: { id: req.pluginKeyId! }, data: { online: false, playerCount: 0, lastHeartbeatAt: now } }),
    prisma.minecraftAccount.updateMany({ where: { online: true }, data: { online: false, lastSeenAt: now } }),
  ]);
  res.status(204).end();
});

pluginRouter.get("/members/:uuid", requirePluginSignature("read"), async (req, res) => {
  const parsed = uuidSchema.safeParse(req.params.uuid);
  if (!parsed.success) throw badRequest("invalid_uuid");
  const account = await prisma.minecraftAccount.findUnique({
    where: { uuid: parsed.data },
    select: {
      user: {
        select: {
          displayName: true,
          status: true,
          deletedAt: true,
          grade: { select: { name: true, color: true, rank: true } },
        },
      },
    },
  });
  if (!account || account.user.deletedAt) {
    res.json({ linked: false });
    return;
  }
  res.json({
    linked: true,
    displayName: account.user.displayName,
    status: account.user.status,
    grade: account.user.status === "ACTIVE" ? account.user.grade : null,
  });
});

pluginRouter.get("/config", requirePluginSignature("read"), async (_req, res) => {
  res.json({ tabPrefix: await getSetting("minecraft.tabPrefix") });
});
