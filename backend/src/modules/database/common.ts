import type { ActionStatus, MotiveItem, PersonRef, SeverityCounts } from "@hybris/shared";
import type { Prisma } from "../../lib/db.js";
import type { Actor } from "../auth/context.js";
import { has } from "../rbac/service.js";

export const personSelect = {
  id: true,
  displayName: true,
  minecraft: { select: { uuid: true } },
} as const;

type PersonRow = { id: string; displayName: string; minecraft: { uuid: string } | null };

export function toPerson(p: PersonRow | null | undefined): PersonRef | null {
  return p ? { id: p.id, displayName: p.displayName, minecraftUuid: p.minecraft?.uuid ?? null } : null;
}

export function killCode(n: number): string {
  return `ABT-${String(n).padStart(4, "0")}`;
}

export function motiveCode(n: number): string {
  return `MOT-${String(n).padStart(4, "0")}`;
}

/** Authors edit their own entries with the write permission; managers edit everything. */
export function canEditOwned(actor: Actor, authorId: string | null, write: string, manage: string) {
  return has(actor, manage as never) || (authorId === actor.id && has(actor, write as never));
}

export function excerpt(body: string, max = 180): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** A motive is "used" while it is attached to a request that is neither deleted nor cancelled. */
export const ACTIVE_KILL: Prisma.KillRecordWhereInput = { deletedAt: null, status: { not: "ANNULLATA" } };

/** Motives about a player: matched by UUID when known, otherwise by lower-cased nickname. */
export function targetWhere(key: string, uuid: string | null): Prisma.MotiveWhereInput {
  return uuid ? { OR: [{ targetUuid: uuid }, { targetUuid: null, targetKey: key }] } : { targetKey: key };
}

export const motiveSelect = {
  id: true,
  number: true,
  targetNickname: true,
  targetUuid: true,
  title: true,
  description: true,
  severity: true,
  videoUrl: true,
  occurredAt: true,
  createdAt: true,
  createdById: true,
  takenBy: { select: personSelect },
  usages: { select: { killRecord: { select: { id: true, number: true, status: true, deletedAt: true } } } },
} as const;

type MotiveRow = Prisma.MotiveGetPayload<{ select: typeof motiveSelect }>;

export function activeUsage(row: Pick<MotiveRow, "usages">, exceptKillId?: string) {
  return row.usages.map((u) => u.killRecord).find((k) => k.deletedAt === null && k.status !== "ANNULLATA" && k.id !== exceptKillId) ?? null;
}

export function toMotive(row: MotiveRow, actor: Actor): MotiveItem {
  const used = activeUsage(row);
  return {
    id: row.id,
    number: row.number,
    code: motiveCode(row.number),
    target: { nickname: row.targetNickname, uuid: row.targetUuid },
    title: row.title,
    description: row.description,
    severity: row.severity,
    videoUrl: row.videoUrl,
    occurredAt: row.occurredAt.toISOString(),
    takenBy: toPerson(row.takenBy),
    createdAt: row.createdAt.toISOString(),
    usedIn: used ? { killId: used.id, code: killCode(used.number), status: used.status as ActionStatus } : null,
    canEdit: canEditOwned(actor, row.createdById, "motives.write", "motives.manage"),
  };
}

export function emptyCounts(): SeverityCounts {
  return { GRAVE: 0, AGGRAVANTE: 0, LIEVE: 0 };
}

export function countSeverity(rows: Array<{ severity: keyof SeverityCounts }>): SeverityCounts {
  const c = emptyCounts();
  for (const r of rows) c[r.severity] += 1;
  return c;
}
