import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { createUser, ensureSeeded, gradeId, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

async function grantDirect(userId: string, key: string) {
  const p = await prisma.permission.findUniqueOrThrow({ where: { key } });
  await prisma.userPermission.create({ data: { userId, permissionId: p.id } });
}

describe("server-side permission checks", () => {
  it("a Membro is refused every privileged endpoint, regardless of what the UI shows", async () => {
    const m = await login(await createUser({ grade: "Membro" }));
    const victim = await createUser({ grade: "Membro" });
    const checks = await Promise.all([
      m.agent.get("/audit"),
      m.agent.get("/audit/logins"),
      m.agent.get("/roles/permissions"),
      m.agent.get("/settings"),
      mutate(m, "post", "/members").send({ username: "abc.def", displayName: "Abc", gradeId: await gradeId("Membro") }),
      mutate(m, "post", `/members/${victim.id}/grade`).send({ gradeId: await gradeId("Boss") }),
      mutate(m, "post", `/members/${victim.id}/status`).send({ status: "REMOVED" }),
      mutate(m, "post", `/members/${victim.id}/warns`).send({}),
      mutate(m, "put", `/members/${victim.id}/permissions`).send({ permissions: ["audit.read"] }),
      mutate(m, "post", "/roles").send({ name: "Hack", kind: "GRADE", rank: 99, color: "#000000", permissions: [] }),
      mutate(m, "put", "/settings/org.motto").send({ value: "pwned" }),
      m.agent.get("/hierarchy"),
      m.agent.get("/database/overview"),
      m.agent.get("/database/kills"),
      m.agent.get("/database/motives"),
      mutate(m, "post", "/database/motives").send({}),
      mutate(m, "post", "/me/tokens").send({ name: "Estensione" }),
    ]);
    for (const r of checks) expect(r.status).toBe(403);
  });

  it("a Vice Boss promotes below their grade and the change is recorded", async () => {
    const admin = await createUser({ grade: "Vice Boss" });
    const s = await login(admin);
    const m = await createUser({ grade: "Membro" });
    const r = await mutate(s, "post", `/members/${m.id}/grade`).send({ gradeId: await gradeId("Gestione"), reason: "merito" });
    expect(r.status).toBe(200);
    expect(r.body.change).toBe("PROMOTION");
    const hist = await prisma.roleHistory.findFirstOrThrow({ where: { subjectId: m.id }, orderBy: { createdAt: "desc" } });
    expect(hist).toMatchObject({ change: "PROMOTION", fromRoleName: "Membro", toRoleName: "Gestione", actorId: admin.id, reason: "merito" });
    expect(await prisma.notification.count({ where: { userId: m.id, kind: "GRADE" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "member.grade_changed", targetId: m.id } })).toBe(1);
  });

  it("blocks promotion to the actor's own grade or above", async () => {
    const s = await login(await createUser({ grade: "Vice Boss" }));
    const m = await createUser({ grade: "Membro" });
    for (const g of ["Vice Boss", "Boss"]) {
      const r = await mutate(s, "post", `/members/${m.id}/grade`).send({ gradeId: await gradeId(g) });
      expect(r.status).toBe(403);
    }
  });

  it("blocks self-management and touching equal or higher grades", async () => {
    const admin = await createUser({ grade: "Vice Boss" });
    const s = await login(admin);
    const peer = await createUser({ grade: "Vice Boss" });
    const boss = await createUser({ grade: "Boss" });
    const self = await mutate(s, "post", `/members/${admin.id}/grade`).send({ gradeId: await gradeId("Membro") });
    expect(self.status).toBe(403);
    expect(self.body.error).toBe("self_management");
    expect((await mutate(s, "post", `/members/${peer.id}/status`).send({ status: "REMOVED" })).status).toBe(403);
    expect((await mutate(s, "patch", `/members/${boss.id}`).send({ displayName: "Renamed" })).status).toBe(403);
  });

  it("permissions can only be granted by holders, never to oneself", async () => {
    const admin = await createUser({ grade: "Vice Boss" });
    await grantDirect(admin.id, "permission.manage");
    const s = await login(admin);
    const m = await createUser({ grade: "Membro" });
    const notHeld = await mutate(s, "put", `/members/${m.id}/permissions`).send({ permissions: ["audit.ip"] });
    expect(notHeld.status).toBe(403);
    expect(notHeld.body.error).toBe("permission_not_held");
    const held = await mutate(s, "put", `/members/${m.id}/permissions`).send({ permissions: ["audit.read"] });
    expect(held.status).toBe(200);
    expect(held.body.added).toEqual(["audit.read"]);
    const self = await mutate(s, "put", `/members/${admin.id}/permissions`).send({ permissions: ["permission.manage", "audit.read"] });
    expect(self.status).toBe(403);
    // Effective immediately: the Membro can now read the audit log.
    const ms = await login(m);
    expect((await ms.agent.get("/audit")).status).toBe(200);
  });

  it("roles cannot be created or moved above the actor", async () => {
    const f = await login(await createUser({ grade: "Boss" }));
    expect((await mutate(f, "post", "/roles").send({ name: "Sopra", kind: "GRADE", rank: 5, color: "#111111", permissions: [] })).status).toBe(403);
    const ok = await mutate(f, "post", "/roles").send({ name: `Recluta ${Date.now()}`, kind: "GRADE", rank: 60 + (Date.now() % 1000), color: "#242424", permissions: ["dashboard.view"] });
    expect(ok.status).toBe(201);
    const clash = await mutate(f, "post", "/roles").send({ name: "Doppione", kind: "GRADE", rank: 50, color: "#242424", permissions: [] });
    expect(clash.status).toBe(409);
    const move = await mutate(f, "patch", `/roles/${ok.body.id}`).send({ rank: 1 });
    expect(move.status).toBe(403);
  });

  it("account creation: no grade at or above the creator, temporary password, forced change", async () => {
    const s = await login(await createUser({ grade: "Vice Boss" }));
    const tooHigh = await mutate(s, "post", "/members").send({ username: `new.${Date.now()}`, displayName: "Nuovo", gradeId: await gradeId("Vice Boss") });
    expect(tooHigh.status).toBe(403);
    const created = await mutate(s, "post", "/members").send({ username: `new.${Date.now()}`, displayName: "Nuovo", gradeId: await gradeId("Membro") });
    expect(created.status).toBe(201);
    expect(created.body.temporaryPassword).toHaveLength(18);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(row.mustChangePassword).toBe(true);
    expect(row.passwordHash).not.toContain(created.body.temporaryPassword);
  });

  it("removing a member revokes their sessions immediately", async () => {
    const s = await login(await createUser({ grade: "Boss" }));
    const m = await createUser({ grade: "Membro" });
    const ms = await login(m);
    expect((await ms.agent.get("/dashboard")).status).toBe(200);
    expect((await mutate(s, "post", `/members/${m.id}/status`).send({ status: "REMOVED", reason: "test" })).status).toBe(200);
    expect((await ms.agent.get("/dashboard")).status).toBe(401);
  });
});
