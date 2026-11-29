import type { MemberRow, MinecraftSummary, RoleRef, SessionUser, WarnItem } from "@hybris/shared";
import { iso } from "../../lib/http.js";
import type { MemberStatus, RoleKind } from "../../generated/prisma/client.js";

export const roleRefSelect = { id: true, name: true, rank: true, color: true, kind: true } as const;

export const minecraftSelect = {
  uuid: true,
  nickname: true,
  online: true,
  lastSeenAt: true,
  linkedAt: true,
  playtimeSeconds: true,
} as const;

export const memberRowSelect = {
  id: true,
  username: true,
  displayName: true,
  telegram: true,
  status: true,
  joinedAt: true,
  lastLoginAt: true,
  grade: { select: roleRefSelect },
  minecraft: { select: minecraftSelect },
  _count: { select: { warns: { where: { revokedAt: null } } } },
} as const;

export const warnSelect = {
  id: true,
  type: true,
  createdAt: true,
  revokedAt: true,
  issuedBy: { select: { id: true, displayName: true } },
} as const;

type WarnRow = { id: string; type: "INATTIVITA"; createdAt: Date; revokedAt: Date | null; issuedBy: { id: string; displayName: string } | null };

export function toWarn(w: WarnRow): WarnItem {
  return { id: w.id, type: w.type, createdAt: w.createdAt.toISOString(), issuedBy: w.issuedBy, revokedAt: iso(w.revokedAt) };
}

type RoleRow = { id: string; name: string; rank: number; color: string; kind: RoleKind };
type McRow = {
  uuid: string;
  nickname: string;
  online: boolean;
  lastSeenAt: Date | null;
  linkedAt: Date;
  playtimeSeconds: number | null;
};

export function toRoleRef(r: RoleRow): RoleRef {
  return { id: r.id, name: r.name, rank: r.rank, color: r.color, kind: r.kind };
}

export function toMinecraft(m: McRow | null): MinecraftSummary | null {
  if (!m) return null;
  return {
    uuid: m.uuid,
    nickname: m.nickname,
    online: m.online,
    lastSeenAt: iso(m.lastSeenAt),
    linkedAt: m.linkedAt.toISOString(),
    playtimeSeconds: m.playtimeSeconds,
  };
}

export type MemberRowSource = {
  id: string;
  username: string;
  displayName: string;
  telegram: string | null;
  status: MemberStatus;
  joinedAt: Date;
  lastLoginAt: Date | null;
  grade: RoleRow | null;
  minecraft: McRow | null;
  _count: { warns: number };
};

export function toMemberRow(u: MemberRowSource): MemberRow {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    telegram: u.telegram,
    status: u.status,
    grade: u.grade ? toRoleRef(u.grade) : null,
    joinedAt: u.joinedAt.toISOString(),
    lastLoginAt: iso(u.lastLoginAt),
    minecraft: toMinecraft(u.minecraft),
    activeWarns: u._count.warns,
  };
}

export function toSessionUser(
  u: MemberRowSource & { mustChangePassword: boolean; totpEnabled: boolean },
): SessionUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    mustChangePassword: u.mustChangePassword,
    totpEnabled: u.totpEnabled,
    grade: u.grade ? toRoleRef(u.grade) : null,
    rank: u.grade?.rank ?? null,
    minecraft: toMinecraft(u.minecraft),
  };
}
