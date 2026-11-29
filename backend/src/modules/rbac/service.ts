import type { Request, RequestHandler } from "express";
import { isPermissionKey, type PermissionKey } from "@hybris/shared";
import { prisma, type Tx } from "../../lib/db.js";
import { forbidden, unauthorized } from "../../lib/errors.js";
import type { Actor } from "../auth/context.js";

// Users without a grade sit below every grade and can manage nobody.
export const NO_RANK = 1_000_000;

const permSelect = { select: { permission: { select: { key: true } } } } as const;

export async function loadActor(userId: string, db: Tx | typeof prisma = prisma): Promise<Actor> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      status: true,
      grade: { select: { rank: true, permissions: permSelect } },
      assignments: { select: { role: { select: { permissions: permSelect } } } },
      permissions: permSelect,
    },
  });
  if (!u) throw unauthorized();
  const permissions = new Set<PermissionKey>();
  if (u.status === "ACTIVE") {
    const add = (rows: Array<{ permission: { key: string } }>) => {
      for (const r of rows) if (isPermissionKey(r.permission.key)) permissions.add(r.permission.key);
    };
    if (u.grade) add(u.grade.permissions);
    for (const a of u.assignments) add(a.role.permissions);
    add(u.permissions);
  }
  return { id: u.id, rank: u.grade?.rank ?? NO_RANK, permissions };
}

export function getActor(req: Request): Promise<Actor> {
  if (!req.auth) return Promise.reject(unauthorized());
  req.actorPromise ??= loadActor(req.auth.userId);
  return req.actorPromise;
}

export function has(actor: Actor, ...keys: PermissionKey[]): boolean {
  return keys.every((k) => actor.permissions.has(k));
}

export function hasAny(actor: Actor, ...keys: PermissionKey[]): boolean {
  return keys.some((k) => actor.permissions.has(k));
}

export function requirePermission(...keys: PermissionKey[]): RequestHandler {
  return async (req, _res, next) => {
    const actor = await getActor(req);
    if (!has(actor, ...keys)) return next(forbidden("missing_permission", `Permesso richiesto: ${keys.join(", ")}`));
    next();
  };
}

export function requireAnyPermission(...keys: PermissionKey[]): RequestHandler {
  return async (req, _res, next) => {
    const actor = await getActor(req);
    if (!hasAny(actor, ...keys)) return next(forbidden("missing_permission"));
    next();
  };
}

// ---- Escalation guards. Pure functions: covered directly by unit tests. ----

/** Nobody manages themselves, and only a strictly higher grade manages a lower one. */
export function canManageUser(actor: Pick<Actor, "id" | "rank">, target: { id: string; rank: number }): boolean {
  return actor.id !== target.id && actor.rank < target.rank;
}

/** A role (grade or assignment) can only be handed out, edited or created strictly below the actor. */
export function canUseRole(actor: Pick<Actor, "rank">, role: { rank: number }): boolean {
  return actor.rank < role.rank;
}

/** Permissions can only be granted or revoked by someone who holds them. */
export function canGrant(actor: Pick<Actor, "permissions">, keys: Iterable<PermissionKey>): boolean {
  for (const k of keys) if (!actor.permissions.has(k)) return false;
  return true;
}

export function assertCanManageUser(actor: Actor, target: { id: string; rank: number }) {
  if (actor.id === target.id) throw forbidden("self_management", "Non puoi modificare i tuoi privilegi.");
  if (!canManageUser(actor, target)) throw forbidden("rank_insufficient", "Grado insufficiente per questo membro.");
}

export function assertCanUseRole(actor: Actor, role: { rank: number; name: string }) {
  if (!canUseRole(actor, role)) throw forbidden("rank_insufficient", `Non puoi gestire il ruolo "${role.name}".`);
}

export function assertCanGrant(actor: Actor, keys: Iterable<PermissionKey>) {
  if (!canGrant(actor, keys)) throw forbidden("permission_not_held", "Non puoi concedere permessi che non possiedi.");
}

/** Active users holding `key` through their grade, an assignment or a direct grant; optionally limited to `ids`. */
export async function usersWithPermission(key: PermissionKey, db: Tx | typeof prisma = prisma, ids?: string[]): Promise<string[]> {
  const viaRole = { permissions: { some: { permission: { key } } } };
  const rows = await db.user.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
      ...(ids ? { id: { in: ids } } : {}),
      OR: [{ grade: viaRole }, { assignments: { some: { role: viaRole } } }, { permissions: { some: { permission: { key } } } }],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function userRank(userId: string, db: Tx | typeof prisma = prisma): Promise<number> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { grade: { select: { rank: true } } } });
  return u?.grade?.rank ?? NO_RANK;
}
