import { prisma, type Tx } from "../../lib/db.js";
import type { NotificationKind } from "../../generated/prisma/client.js";

export type NotificationInput = {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  link?: string | null;
};

export async function notifyUsers(userIds: string[], n: NotificationInput, db: Tx | typeof prisma = prisma) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await db.notification.createMany({
    data: unique.map((userId) => ({
      userId,
      kind: n.kind,
      title: n.title.slice(0, 160),
      body: n.body?.slice(0, 500) ?? null,
      link: n.link ?? null,
    })),
  });
}

export function notifyUser(userId: string, n: NotificationInput, db: Tx | typeof prisma = prisma) {
  return notifyUsers([userId], n, db);
}

export function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}
