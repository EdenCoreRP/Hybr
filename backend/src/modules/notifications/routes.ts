import { Router } from "express";
import { z } from "zod";
import { pageQuerySchema, type NotificationItem, type Paginated } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { idParam, iso, parseQuery } from "../../lib/http.js";
import { notFound } from "../../lib/errors.js";
import { authenticated } from "../auth/middleware.js";

export const notificationsRouter = Router();
notificationsRouter.use(authenticated);

type Row = { id: string; kind: NotificationItem["kind"]; title: string; body: string | null; link: string | null; readAt: Date | null; createdAt: Date };

export function toNotification(n: Row): NotificationItem {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link: n.link,
    readAt: iso(n.readAt),
    createdAt: n.createdAt.toISOString(),
  };
}

const listQuery = pageQuerySchema.extend({ unread: z.enum(["1", "0"]).optional() });

notificationsRouter.get("/", async (req, res) => {
  const q = parseQuery(listQuery, req);
  const where = { userId: req.auth!.userId, ...(q.unread === "1" ? { readAt: null } : {}) };
  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.notification.count({ where }),
  ]);
  const body: Paginated<NotificationItem> = { items: items.map(toNotification), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

notificationsRouter.post("/:id/read", async (req, res) => {
  const id = idParam(req);
  // Scoped by owner: another user's notification id behaves exactly like a missing one.
  const r = await prisma.notification.updateMany({
    where: { id, userId: req.auth!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (r.count === 0) {
    const exists = await prisma.notification.count({ where: { id, userId: req.auth!.userId } });
    if (!exists) throw notFound();
  }
  res.status(204).end();
});

notificationsRouter.post("/read-all", async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.auth!.userId, readAt: null }, data: { readAt: new Date() } });
  res.status(204).end();
});
