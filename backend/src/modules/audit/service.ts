import type { Request } from "express";
import { prisma, Prisma, type Tx } from "../../lib/db.js";
import { clientIp } from "../../lib/http.js";
import { logger } from "../../lib/logger.js";

export type AuditAction =
  | "auth.login"
  | "auth.login_failed"
  | "auth.mfa_failed"
  | "auth.logout"
  | "auth.password_changed"
  | "auth.totp_enabled"
  | "auth.totp_disabled"
  | "auth.session_revoked"
  | "account.bootstrap"
  | "account.created"
  | "account.status_changed"
  | "account.password_reset"
  | "account.sessions_revoked"
  | "member.updated"
  | "member.grade_changed"
  | "member.assignment_added"
  | "member.assignment_removed"
  | "member.permissions_changed"
  | "profile.updated"
  | "minecraft.link_started"
  | "minecraft.linked"
  | "minecraft.link_failed"
  | "minecraft.unlinked"
  | "minecraft.nickname_changed"
  | "role.created"
  | "role.updated"
  | "role.deleted"
  | "announcement.created"
  | "announcement.updated"
  | "announcement.deleted"
  | "announcement.pinned"
  | "settings.updated"
  | "plugin.auth_failed"
  | "motive.created"
  | "motive.updated"
  | "motive.deleted"
  | "kill.created"
  | "kill.updated"
  | "kill.status_changed"
  | "kill.deleted"
  | "folder.created"
  | "folder.updated"
  | "folder.deleted"
  | "document.created"
  | "document.updated"
  | "document.deleted"
  | "integration.token_created"
  | "integration.token_revoked"
  | "integration.auth_failed";

// Events every member with members.read may see in the activity feed.
export const PUBLIC_ACTIVITY_ACTIONS: AuditAction[] = [
  "member.grade_changed",
  "account.created",
  "minecraft.linked",
  "announcement.created",
];

const SENSITIVE_KEY = /pass|secret|token|totp|hash|cookie/i;

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrub(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(k)) continue;
    out[k] = scrub(v, depth + 1);
  }
  return out;
}

export type AuditEntryInput = {
  action: AuditAction;
  actorId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  success?: boolean;
  meta?: Record<string, unknown>;
  req?: Request;
  ip?: string | null;
};

export async function audit(entry: AuditEntryInput, db: Tx | typeof prisma = prisma): Promise<void> {
  const data = {
    action: entry.action,
    actorId: entry.actorId ?? null,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    success: entry.success ?? true,
    meta: entry.meta ? (scrub(entry.meta) as Prisma.InputJsonValue) : Prisma.DbNull,
    ip: entry.ip !== undefined ? entry.ip : entry.req ? clientIp(entry.req) : null,
  };
  try {
    await db.auditLog.create({ data });
  } catch (err) {
    // Inside a transaction the failure must propagate so the whole operation rolls back.
    if (db !== prisma) throw err;
    logger.error({ err, action: entry.action }, "audit_write_failed");
  }
}
