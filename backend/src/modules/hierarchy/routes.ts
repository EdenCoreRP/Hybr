import { Router } from "express";
import { pageQuerySchema, type HierarchyGrade, type Paginated, type RoleHistoryEntry } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { parseQuery } from "../../lib/http.js";
import { authenticated } from "../auth/middleware.js";
import { toRoleRef } from "../members/serialize.js";
import { requirePermission } from "../rbac/service.js";
import { roleHistorySelect, toRoleHistory } from "./serialize.js";

export const hierarchyRouter = Router();
hierarchyRouter.use(authenticated, requirePermission("hierarchy.read"));

const memberSelect = {
  id: true,
  displayName: true,
  username: true,
  status: true,
  minecraft: { select: { uuid: true, nickname: true, online: true } },
} as const;

const visibleMember = { deletedAt: null, status: { not: "REMOVED" as const } };

hierarchyRouter.get("/", async (_req, res) => {
  const [grades, ungraded] = await Promise.all([
    prisma.role.findMany({
      where: { kind: "GRADE" },
      orderBy: { rank: "asc" },
      select: {
        id: true,
        name: true,
        rank: true,
        color: true,
        kind: true,
        description: true,
        gradeMembers: { where: visibleMember, orderBy: { displayName: "asc" }, select: memberSelect },
      },
    }),
    prisma.user.findMany({ where: { ...visibleMember, gradeId: null }, orderBy: { displayName: "asc" }, select: memberSelect }),
  ]);
  const body: { grades: HierarchyGrade[]; ungraded: HierarchyGrade["members"] } = {
    grades: grades.map((g) => ({ ...toRoleRef(g), description: g.description, members: g.gradeMembers })),
    ungraded,
  };
  res.json(body);
});

hierarchyRouter.get("/history", async (req, res) => {
  const q = parseQuery(pageQuerySchema, req);
  const [rows, total] = await Promise.all([
    prisma.roleHistory.findMany({
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: roleHistorySelect,
    }),
    prisma.roleHistory.count(),
  ]);
  const body: Paginated<RoleHistoryEntry> = { items: rows.map(toRoleHistory), page: q.page, pageSize: q.pageSize, total };
  res.json(body);
});
