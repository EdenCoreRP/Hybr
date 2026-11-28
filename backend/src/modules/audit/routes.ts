import { Router } from "express";
import { z } from "zod";
import { auditListQuerySchema, pageQuerySchema, type AuditEntry, type LoginRecord, type Paginated } from "@hybris/shared";
import { prisma, type Prisma } from "../../lib/db.js";
import { parseQuery } from "../../lib/http.js";
import { authenticated } from "../auth/middleware.js";
import { getActor, has, requirePermission } from "../rbac/service.js";
import { auditSelect, loginSelect, toAuditEntry, toLoginRecord } from "./serialize.js";

// Read-only by design: there is no route that updates or deletes audit rows, and the database
// trigger in the migrations rejects UPDATE/DELETE as a second line of defence.
export const auditRouter = Router();
auditRouter.use(authenticated, requirePermission("audit.read"));

auditRouter.get("/", async (req, res) => {
  const actor = await getActor(req);
  const q = parseQuery(auditListQuerySchema, req);
  const where: Prisma.AuditLogWhereInput = {
    ...(q.action ? { action: q.action.endsWith(".") ? { startsWith: q.action } : q.action } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.targetId ? { targetId: q.targetId } : {}),
    ...(q.success ? { success: q.success === "1" } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: auditSelect }),
    prisma.auditLog.count({ where }),
  ]);
  const showIp = has(actor, "audit.ip");
  const body: Paginated<AuditEntry> = { items: rows.map((r) => toAuditEntry(r, showIp)), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});

auditRouter.get("/actions", async (_req, res) => {
  const rows = await prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } });
  res.json(rows.map((r) => r.action));
});

const loginQuery = pageQuerySchema.extend({ success: z.enum(["1", "0"]).optional() });

auditRouter.get("/logins", async (req, res) => {
  const actor = await getActor(req);
  const q = parseQuery(loginQuery, req);
  const where: Prisma.LoginAttemptWhereInput = q.success ? { success: q.success === "1" } : {};
  const [rows, total] = await Promise.all([
    prisma.loginAttempt.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { ...loginSelect, username: true },
    }),
    prisma.loginAttempt.count({ where }),
  ]);
  const showIp = has(actor, "audit.ip");
  const body: Paginated<LoginRecord & { username: string }> = {
    items: rows.map((r) => ({ ...toLoginRecord(r, showIp), username: r.username })),
    page: q.page,
    pageSize: q.pageSize,
    total,
  };
  res.json(body);
});
