import type { RoleHistoryEntry } from "@hybris/shared";
import type { GradeChange } from "../../generated/prisma/client.js";

export const roleHistorySelect = {
  id: true,
  change: true,
  fromRoleName: true,
  toRoleName: true,
  reason: true,
  createdAt: true,
  subject: { select: { id: true, displayName: true } },
  actor: { select: { id: true, displayName: true } },
} as const;

type Row = {
  id: string;
  change: GradeChange;
  fromRoleName: string | null;
  toRoleName: string | null;
  reason: string | null;
  createdAt: Date;
  subject: { id: string; displayName: string } | null;
  actor: { id: string; displayName: string } | null;
};

export function toRoleHistory(r: Row): RoleHistoryEntry {
  return {
    id: r.id,
    change: r.change,
    fromRole: r.fromRoleName,
    toRole: r.toRoleName,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    subject: r.subject,
    actor: r.actor,
  };
}
