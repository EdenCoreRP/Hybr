import { Router } from "express";
import {
  PERMISSIONS,
  createRoleSchema,
  isPermissionKey,
  updateRoleSchema,
  type PermissionKey,
  type RoleDetail,
} from "@hybris/shared";
import { prisma, type Tx } from "../../lib/db.js";
import { conflict, notFound } from "../../lib/errors.js";
import { idParam, parseBody } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { authenticated } from "../auth/middleware.js";
import { toRoleRef } from "../members/serialize.js";
import { assertCanGrant, assertCanUseRole, canUseRole, getActor, has, requirePermission } from "./service.js";

export const rolesRouter = Router();
rolesRouter.use(authenticated);

async function assertGradeRankFree(tx: Tx, rank: number, exceptId?: string) {
  const clash = await tx.role.findFirst({ where: { kind: "GRADE", rank, ...(exceptId ? { NOT: { id: exceptId } } : {}) } });
  if (clash) throw conflict("rank_taken", `Il livello ${rank} è già usato dal grado "${clash.name}".`);
}

async function setRolePermissions(tx: Tx, roleId: string, keys: PermissionKey[]) {
  const catalog = await tx.permission.findMany({ where: { key: { in: keys } }, select: { id: true } });
  await tx.rolePermission.deleteMany({ where: { roleId } });
  if (catalog.length > 0) await tx.rolePermission.createMany({ data: catalog.map((p) => ({ roleId, permissionId: p.id })) });
}

rolesRouter.get("/", requirePermission("members.read"), async (req, res) => {
  const actor = await getActor(req);
  const showPerms = has(actor, "permission.manage");
  const roles = await prisma.role.findMany({
    orderBy: [{ kind: "asc" }, { rank: "asc" }],
    include: {
      permissions: { select: { permission: { select: { key: true } } } },
      _count: { select: { gradeMembers: { where: { deletedAt: null } }, assignees: true } },
    },
  });
  const body: RoleDetail[] = roles.map((r) => ({
    ...toRoleRef(r),
    description: r.description,
    permissions: showPerms ? (r.permissions.map((p) => p.permission.key).filter(isPermissionKey) as PermissionKey[]) : null,
    memberCount: r.kind === "GRADE" ? r._count.gradeMembers : r._count.assignees,
    editable: showPerms && canUseRole(actor, r),
  }));
  res.json(body);
});

rolesRouter.get("/permissions", requirePermission("permission.manage"), (_req, res) => {
  res.json(Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description })));
});

rolesRouter.post("/", requirePermission("permission.manage"), async (req, res) => {
  const actor = await getActor(req);
  const input = parseBody(createRoleSchema, req);
  const perms = input.permissions.filter(isPermissionKey);
  assertCanUseRole(actor, { rank: input.rank, name: input.name });
  assertCanGrant(actor, perms);

  const role = await prisma.$transaction(async (tx) => {
    if (input.kind === "GRADE") await assertGradeRankFree(tx, input.rank);
    const created = await tx.role.create({
      data: { name: input.name, kind: input.kind, rank: input.rank, color: input.color, description: input.description || null },
    });
    await setRolePermissions(tx, created.id, perms);
    await audit(
      {
        action: "role.created",
        actorId: actor.id,
        targetType: "role",
        targetId: created.id,
        meta: { name: created.name, kind: created.kind, rank: created.rank, permissions: perms },
        req,
      },
      tx,
    );
    return created;
  });
  res.status(201).json({ id: role.id });
});

rolesRouter.patch("/:id", requirePermission("permission.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const input = parseBody(updateRoleSchema, req);
  const role = await prisma.role.findUnique({
    where: { id },
    include: { permissions: { select: { permission: { select: { key: true } } } } },
  });
  if (!role) throw notFound();
  assertCanUseRole(actor, role);
  if (input.rank !== undefined) assertCanUseRole(actor, { rank: input.rank, name: role.name });

  const before = role.permissions.map((p) => p.permission.key).filter(isPermissionKey) as PermissionKey[];
  let added: PermissionKey[] = [];
  let removed: PermissionKey[] = [];
  if (input.permissions) {
    const wanted = new Set(input.permissions.filter(isPermissionKey));
    added = [...wanted].filter((k) => !before.includes(k));
    removed = before.filter((k) => !wanted.has(k));
    assertCanGrant(actor, [...added, ...removed]);
  }

  await prisma.$transaction(async (tx) => {
    if (role.kind === "GRADE" && input.rank !== undefined && input.rank !== role.rank) await assertGradeRankFree(tx, input.rank, id);
    await tx.role.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.rank !== undefined ? { rank: input.rank } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
      },
    });
    if (input.permissions) await setRolePermissions(tx, id, input.permissions.filter(isPermissionKey) as PermissionKey[]);
    await audit(
      {
        action: "role.updated",
        actorId: actor.id,
        targetType: "role",
        targetId: id,
        meta: {
          name: input.name ?? role.name,
          renamedFrom: input.name && input.name !== role.name ? role.name : undefined,
          rank: input.rank !== undefined && input.rank !== role.rank ? { from: role.rank, to: input.rank } : undefined,
          added,
          removed,
        },
        req,
      },
      tx,
    );
  });
  res.json({ ok: true });
});

rolesRouter.delete("/:id", requirePermission("permission.manage"), async (req, res) => {
  const id = idParam(req);
  const actor = await getActor(req);
  const role = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { gradeMembers: true, assignees: true } } },
  });
  if (!role) throw notFound();
  assertCanUseRole(actor, role);
  if (role._count.gradeMembers > 0 || role._count.assignees > 0) {
    throw conflict("role_in_use", "Il ruolo è ancora assegnato a dei membri.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.role.delete({ where: { id } });
    await audit({ action: "role.deleted", actorId: actor.id, targetType: "role", targetId: id, meta: { name: role.name, kind: role.kind, rank: role.rank }, req }, tx);
  });
  res.status(204).end();
});
