import { DEFAULT_ROLES, PERMISSIONS } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { logger } from "../../lib/logger.js";
import { audit } from "../audit/service.js";

/**
 * Keeps the permission catalog in sync with the code. Permissions introduced by an update are
 * granted to the top grade: nobody can grant a permission they do not hold, so without this a new
 * permission could never be handed out on an existing installation.
 */
export async function syncPermissionCatalog() {
  const existing = new Set((await prisma.permission.findMany({ select: { key: true } })).map((p) => p.key));
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  }
  // Permissions removed from the code (e.g. a dropped section) disappear with their grants.
  await prisma.permission.deleteMany({ where: { key: { notIn: Object.keys(PERMISSIONS) } } });
  const added = Object.keys(PERMISSIONS).filter((k) => !existing.has(k));
  if (added.length === 0 || existing.size === 0) return;

  const top = await prisma.role.findFirst({ where: { kind: "GRADE" }, orderBy: { rank: "asc" } });
  if (!top) return;
  const rows = await prisma.permission.findMany({ where: { key: { in: added } }, select: { id: true } });
  await prisma.rolePermission.createMany({ data: rows.map((p) => ({ roleId: top.id, permissionId: p.id })), skipDuplicates: true });
  await audit({ action: "role.updated", targetType: "role", targetId: top.id, meta: { name: top.name, added, automatic: true }, ip: null });
  logger.info({ role: top.name, added }, "new_permissions_granted_to_top_grade");
}

/** Seeds the default hierarchy only on an empty database, so later edits made in the UI are never overwritten. */
export async function seedDefaultRolesIfEmpty(): Promise<boolean> {
  if ((await prisma.role.count()) > 0) return false;
  const catalog = await prisma.permission.findMany();
  const idOf = new Map(catalog.map((p) => [p.key, p.id]));
  await prisma.$transaction(async (tx) => {
    for (const r of DEFAULT_ROLES) {
      const role = await tx.role.create({
        data: { name: r.name, kind: r.kind, rank: r.rank, color: r.color, description: r.description },
      });
      await tx.rolePermission.createMany({
        data: r.permissions.filter((k) => idOf.has(k)).map((k) => ({ roleId: role.id, permissionId: idOf.get(k)! })),
      });
    }
  });
  logger.info({ roles: DEFAULT_ROLES.map((r) => r.name) }, "default_roles_seeded");
  return true;
}
