import { Router } from "express";
import { SERVER_STALE_SECONDS, type DashboardData, type ServerStatusInfo } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { iso } from "../../lib/http.js";
import { announcementSelect, toAnnouncement, visibleTo } from "../announcements/routes.js";
import { PUBLIC_ACTIVITY_ACTIONS } from "../audit/service.js";
import { auditSelect, loginSelect, toAuditEntry, toLoginRecord } from "../audit/serialize.js";
import { authenticated } from "../auth/middleware.js";
import { toNotification } from "../notifications/routes.js";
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

dashboardRouter.get("/", async (req, res) => {
  const actor = await getActor(req);
  const userId = actor.id;
  const canSeeMembers = has(actor, "members.read");
  const canSeeAudit = has(actor, "audit.read");
  const showIp = has(actor, "audit.ip");
  const activeMembers = { deletedAt: null, status: "ACTIVE" as const };

  const [welcome, totalMembers, onlineMembers, linkedMembers, grades, server, announcements, activity, myLogins, orgLogins, notifications] =
    await Promise.all([
      getSetting("dashboard.welcome"),
      prisma.user.count({ where: activeMembers }),
      prisma.minecraftAccount.count({ where: { online: true, user: activeMembers } }),
      prisma.minecraftAccount.count({ where: { user: activeMembers } }),
      prisma.role.count({ where: { kind: "GRADE" } }),
      currentServerStatus(),
      has(actor, "announcements.read")
        ? prisma.announcement.findMany({
            where: visibleTo(actor),
            orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
            take: 5,
            select: announcementSelect,
          })
        : Promise.resolve([]),
      canSeeMembers
        ? prisma.auditLog.findMany({
            where: canSeeAudit ? {} : { action: { in: PUBLIC_ACTIVITY_ACTIONS }, success: true },
            orderBy: { createdAt: "desc" },
            take: 10,
            select: auditSelect,
          })
        : Promise.resolve([]),
      prisma.loginAttempt.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, select: loginSelect }),
      canSeeAudit
        ? prisma.loginAttempt.findMany({ where: { success: true }, orderBy: { createdAt: "desc" }, take: 8, select: loginSelect })
        : Promise.resolve(null),
      prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 6 }),
    ]);

  const body: DashboardData = {
    welcome,
    stats: { totalMembers, onlineMembers, linkedMembers, grades },
    server,
    announcements: announcements.map((a) => toAnnouncement(a, actor)),
    activity: activity.map((a) => toAuditEntry(a, showIp)),
    myLogins: myLogins.map((l) => toLoginRecord(l, true)),
    orgLogins: orgLogins ? orgLogins.map((l) => toLoginRecord(l, showIp)) : null,
    notifications: notifications.map(toNotification),
  };
  res.json(body);
});

dashboardRouter.get("/server", async (_req, res) => {
  res.json(await currentServerStatus());
});
