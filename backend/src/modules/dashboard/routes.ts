import { Router } from "express";
import { SERVER_STALE_SECONDS, type DashboardData, type ServerStatusInfo } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { iso } from "../../lib/http.js";
import { authenticated } from "../auth/middleware.js";
import { ACTIVE_KILL } from "../database/common.js";
import { recentKills } from "../database/kills.js";
import { getActor, has, requirePermission } from "../rbac/service.js";
import { getSetting } from "../settings/service.js";

export const dashboardRouter = Router();
dashboardRouter.use(authenticated, requirePermission("dashboard.view"));

export async function currentServerStatus(): Promise<ServerStatusInfo> {
  const s = await prisma.serverStatus.findFirst({ orderBy: { lastHeartbeatAt: { sort: "desc", nulls: "last" } } });
  if (!s) return { online: false, playerCount: 0, maxPlayers: 0, motd: null, version: null, tps: null, lastHeartbeatAt: null };
  const fresh = s.lastHeartbeatAt !== null && Date.now() - s.lastHeartbeatAt.getTime() < SERVER_STALE_SECONDS * 1000;
  const online = s.online && fresh;
  return {
    online,
    playerCount: online ? s.playerCount : 0,
    maxPlayers: s.maxPlayers,
    motd: s.motd,
    version: s.version,
    tps: online ? s.tps : null,
    lastHeartbeatAt: iso(s.lastHeartbeatAt),
  };
}

// Deliberately small: greeting, a few numbers, the latest requests and the extension status.
dashboardRouter.get("/", async (req, res) => {
  const actor = await getActor(req);
  const db = has(actor, "database.read");
  const activeMembers = { deletedAt: null, status: "ACTIVE" as const };

  const [welcome, members, linked, openKills, freeMotives, kills, myWarns, tokens] = await Promise.all([
    getSetting("dashboard.welcome"),
    prisma.user.count({ where: activeMembers }),
    prisma.minecraftAccount.count({ where: { user: activeMembers } }),
    db ? prisma.killRecord.count({ where: { deletedAt: null, status: { in: ["DA_VALUTARE", "IN_ESECUZIONE"] } } }) : Promise.resolve(null),
    db ? prisma.motive.count({ where: { deletedAt: null, usages: { none: { killRecord: ACTIVE_KILL } } } }) : Promise.resolve(null),
    db ? recentKills(5) : Promise.resolve(null),
    prisma.warn.count({ where: { userId: actor.id, revokedAt: null } }),
    has(actor, "kills.write")
      ? prisma.integrationToken.findMany({
          where: { userId: actor.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
          select: { lastUsedAt: true },
        })
      : Promise.resolve(null),
  ]);

  const lastUsed = tokens?.map((t) => t.lastUsedAt).filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const body: DashboardData = {
    welcome,
    stats: { members, linked, openKills, freeMotives },
    recentKills: kills,
    myWarns,
    extension: tokens ? { tokens: tokens.length, lastUsedAt: iso(lastUsed) } : null,
  };
  res.json(body);
});

dashboardRouter.get("/server", async (_req, res) => {
  res.json(await currentServerStatus());
});
