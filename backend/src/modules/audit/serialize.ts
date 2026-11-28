import type { AuditEntry, LoginRecord } from "@hybris/shared";

export const auditSelect = {
  id: true,
  action: true,
  success: true,
  targetType: true,
  targetId: true,
  meta: true,
  ip: true,
  createdAt: true,
  actor: { select: { id: true, displayName: true, username: true } },
} as const;

type AuditRow = {
  id: string;
  action: string;
  success: boolean;
  targetType: string | null;
  targetId: string | null;
  meta: unknown;
  ip: string | null;
  createdAt: Date;
  actor: { id: string; displayName: string; username: string } | null;
};

export function toAuditEntry(row: AuditRow, showIp: boolean): AuditEntry {
  const meta = row.meta && typeof row.meta === "object" && !Array.isArray(row.meta) ? (row.meta as Record<string, unknown>) : null;
  return {
    id: row.id,
    action: row.action,
    success: row.success,
    targetType: row.targetType,
    targetId: row.targetId,
    meta,
    ip: showIp ? row.ip : null,
    createdAt: row.createdAt.toISOString(),
    actor: row.actor,
  };
}

export const loginSelect = {
  id: true,
  success: true,
  reason: true,
  ip: true,
  userAgent: true,
  createdAt: true,
  user: { select: { id: true, displayName: true } },
} as const;

type LoginRow = {
  id: string;
  success: boolean;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  user: { id: string; displayName: string } | null;
};

export function toLoginRecord(row: LoginRow, showIp: boolean): LoginRecord {
  return {
    id: row.id,
    success: row.success,
    reason: row.reason,
    ip: showIp ? row.ip : null,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    user: row.user,
  };
}
