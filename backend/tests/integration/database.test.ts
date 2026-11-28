import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { syncPermissionCatalog } from "../../src/modules/system/seed.js";
import { createUser, ensureSeeded, login, mutate, type Session } from "../helpers/factory.js";

beforeAll(ensureSeeded);

const nick = () => `P${crypto.randomBytes(5).toString("hex")}`;
const hourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

async function addMotive(s: Session, target: string, extra: Record<string, unknown> = {}) {
  const r = await mutate(s, "post", "/database/motives").send({
    targetNickname: target,
    title: "Insulti in pubblico",
    description: "Ha insultato un membro davanti a testimoni.",
    severity: "LIEVE",
    videoUrl: "https://youtu.be/abc123",
    occurredAt: hourAgo(),
    ...extra,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string; code: string; usedIn: unknown; takenBy: { id: string } };
}

async function request(s: Session, target: string, motiveIds: string[], extra: Record<string, unknown> = {}) {
  return mutate(s, "post", "/database/kills").send({ targetNickname: target, motiveIds, ...extra });
}

describe("motivi", () => {
  it("records who took it, severity and video evidence; defaults the taker to the author", async () => {
    const u = await createUser({ grade: "Membro" });
    const s = await login(u);
    const target = nick();
    const m = await addMotive(s, target, { severity: "GRAVE" });
    expect(m.code).toMatch(/^MOT-\d{4,}$/);
    expect(m.takenBy.id).toBe(u.id);
    expect(m.usedIn).toBeNull();

    const partner = await createUser({ grade: "Membro" });
    const other = await addMotive(s, target, { takenById: partner.id, severity: "AGGRAVANTE" });
    expect(other.takenBy.id).toBe(partner.id);

    const list = await s.agent.get(`/database/motives?target=${target}`);
    expect(list.body.total).toBe(2);
    const card = await s.agent.get(`/database/players/${target}`);
    expect(card.body.motives).toMatchObject({ available: 2, used: 0, bySeverity: { GRAVE: 1, AGGRAVANTE: 1, LIEVE: 0 } });
  });

  it("rejects non-http evidence links and future dates", async () => {
    const s = await login(await createUser({ grade: "Membro" }));
    const base = { targetNickname: nick(), title: "Titolo valido", severity: "LIEVE", occurredAt: hourAgo() };
    for (const videoUrl of ["javascript:alert(1)", "data:text/html,x", "ftp://host/v.mp4", "youtube.com/watch", "https://"]) {
      expect((await mutate(s, "post", "/database/motives").send({ ...base, videoUrl })).status, videoUrl).toBe(400);
    }
    const future = await mutate(s, "post", "/database/motives").send({ ...base, videoUrl: "https://youtu.be/x", occurredAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(future.body.error).toBe("future_date");
  });

  it("authors edit their own motives, others need motives.manage", async () => {
    const author = await login(await createUser({ grade: "Membro" }));
    const m = await addMotive(author, nick());
    const other = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(other, "patch", `/database/motives/${m.id}`).send({ severity: "GRAVE" })).status).toBe(403);
    expect((await mutate(author, "patch", `/database/motives/${m.id}`).send({ severity: "GRAVE" })).body.severity).toBe("GRAVE");
    const manager = await login(await createUser({ grade: "Amministratore" }));
    expect((await mutate(manager, "patch", `/database/motives/${m.id}`).send({ title: "Rivisto dalla Direzione" })).status).toBe(200);
  });
});

describe("abbattimenti", () => {
  it("submits a request with the target's motives and starts as Da valutare", async () => {
    const author = await createUser({ grade: "Membro" });
    const s = await login(author);
    const target = nick();
    const m1 = await addMotive(s, target, { severity: "GRAVE" });
    const m2 = await addMotive(s, target);
    const partner = await createUser({ grade: "Membro" });

    const r = await request(s, target, [m1.id, m2.id], { participantIds: [partner.id], forumUrl: "https://forum.example.org/threads/123", notes: "Da eseguire al porto." });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.code).toMatch(/^ABT-\d{4,}$/);

    const d = await s.agent.get(`/database/kills/${r.body.id}`);
    expect(d.body).toMatchObject({ status: "DA_VALUTARE", kind: "ABBATTIMENTO", motiveCount: 2, bySeverity: { GRAVE: 1, LIEVE: 1 }, canEdit: true, canChangeStatus: false });
    expect(d.body.history).toHaveLength(1);
    expect(d.body.history[0]).toMatchObject({ from: null, to: "DA_VALUTARE" });

    const motive = await s.agent.get(`/database/motives/${m1.id}`);
    expect(motive.body.usedIn).toMatchObject({ killId: r.body.id, status: "DA_VALUTARE" });
    expect(await prisma.notification.count({ where: { userId: partner.id, kind: "DATABASE" } })).toBe(1);
  });

  it("refuses motives about another player or already attached to an active request", async () => {
    const s = await login(await createUser({ grade: "Membro" }));
    const a = nick();
    const b = nick();
    const ma = await addMotive(s, a);
    const mb = await addMotive(s, b);
    const wrong = await request(s, a, [ma.id, mb.id]);
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("motive_wrong_target");

    expect((await request(s, a, [ma.id])).status).toBe(201);
    const twice = await request(s, a, [ma.id]);
    expect(twice.status).toBe(409);
    expect(twice.body.error).toBe("motive_in_use");
    expect((await request(s, a, [])).status).toBe(400);
  });

  it("only kills.manage moves the status, along the allowed transitions; closed requests are final", async () => {
    const author = await login(await createUser({ grade: "Membro" }));
    const target = nick();
    const m = await addMotive(author, target);
    const created = await request(author, target, [m.id]);
    const id = created.body.id as string;

    expect((await mutate(author, "post", `/database/kills/${id}/status`).send({ status: "APPROVATA" })).status).toBe(403);

    const boss = await login(await createUser({ grade: "Direzione" }));
    const detail = await boss.agent.get(`/database/kills/${id}`);
    expect(detail.body.allowedStatuses).toEqual(["IN_ESECUZIONE", "APPROVATA", "ANNULLATA"]);
    expect((await mutate(boss, "post", `/database/kills/${id}/status`).send({ status: "IN_ESECUZIONE", note: "Approvata sul forum, in attesa" })).status).toBe(200);
    expect((await mutate(boss, "post", `/database/kills/${id}/status`).send({ status: "APPROVATA" })).status).toBe(200);

    const done = await boss.agent.get(`/database/kills/${id}`);
    expect(done.body.status).toBe("APPROVATA");
    expect(done.body.executedAt).not.toBeNull();
    expect(done.body.history.map((h: { to: string }) => h.to)).toEqual(["DA_VALUTARE", "IN_ESECUZIONE", "APPROVATA"]);
    expect(done.body.allowedStatuses).toEqual([]);

    const back = await mutate(boss, "post", `/database/kills/${id}/status`).send({ status: "DA_VALUTARE" });
    expect(back.status).toBe(409);
    expect(back.body.error).toBe("invalid_transition");
    expect((await mutate(boss, "put", `/database/kills/${id}`).send({ targetNickname: target, motiveIds: [m.id] })).status).toBe(409);

    // Approved requests keep their motives: they cannot be reused.
    expect((await author.agent.get(`/database/motives/${m.id}`)).body.usedIn.status).toBe("APPROVATA");
    expect(await prisma.notification.count({ where: { title: { contains: "Approvata" } } })).toBeGreaterThan(0);
  });

  it("a cancelled request frees its motives for a new one", async () => {
    const s = await login(await createUser({ grade: "Membro" }));
    const target = nick();
    const m = await addMotive(s, target);
    const first = await request(s, target, [m.id]);
    const boss = await login(await createUser({ grade: "Direzione" }));
    expect((await mutate(boss, "post", `/database/kills/${first.body.id}/status`).send({ status: "ANNULLATA", note: "Motivi insufficienti" })).status).toBe(200);
    expect((await s.agent.get(`/database/motives/${m.id}`)).body.usedIn).toBeNull();
    expect((await request(s, target, [m.id])).status).toBe(201);
  });

  it("members edit or withdraw their own request only while it is Da valutare", async () => {
    const author = await login(await createUser({ grade: "Membro" }));
    const target = nick();
    const m1 = await addMotive(author, target);
    const m2 = await addMotive(author, target);
    const created = await request(author, target, [m1.id]);
    const id = created.body.id as string;

    const stranger = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(stranger, "put", `/database/kills/${id}`).send({ targetNickname: target, motiveIds: [m1.id, m2.id] })).status).toBe(403);
    expect((await mutate(author, "put", `/database/kills/${id}`).send({ targetNickname: target, motiveIds: [m1.id, m2.id] })).status).toBe(200);
    expect((await author.agent.get(`/database/kills/${id}`)).body.motiveCount).toBe(2);

    const boss = await login(await createUser({ grade: "Direzione" }));
    await mutate(boss, "post", `/database/kills/${id}/status`).send({ status: "IN_ESECUZIONE" });
    const locked = await mutate(author, "put", `/database/kills/${id}`).send({ targetNickname: target, motiveIds: [m1.id] });
    expect(locked.body.error).toBe("locked");
    expect((await mutate(author, "delete", `/database/kills/${id}`)).status).toBe(403);
    expect((await mutate(boss, "delete", `/database/kills/${id}`)).status).toBe(204);
    expect((await author.agent.get(`/database/motives/${m1.id}`)).body.usedIn).toBeNull();
  });

  it("motives in an active request cannot be deleted or moved to another player", async () => {
    const s = await login(await createUser({ grade: "Membro" }));
    const target = nick();
    const m = await addMotive(s, target);
    await request(s, target, [m.id]);
    expect((await mutate(s, "delete", `/database/motives/${m.id}`)).body.error).toBe("motive_in_use");
    expect((await mutate(s, "patch", `/database/motives/${m.id}`).send({ targetNickname: nick() })).body.error).toBe("motive_in_use");
  });

  it("members without database.read cannot see the database", async () => {
    const s = await login(await createUser({ grade: null }));
    expect((await s.agent.get("/database/overview")).status).toBe(403);
    expect((await s.agent.get("/database/kills")).status).toBe(403);
    expect((await s.agent.get("/database/motives")).status).toBe(403);
  });

  it("the overview counts requests by status", async () => {
    const s = await login(await createUser({ grade: "Membro" }));
    const o = await s.agent.get("/database/overview");
    expect(o.status).toBe(200);
    expect(Object.keys(o.body.kills.byStatus).sort()).toEqual(["ANNULLATA", "APPROVATA", "DA_VALUTARE", "IN_ESECUZIONE"]);
    expect(o.body.motives.total).toBeGreaterThanOrEqual(o.body.motives.available);
  });
});

describe("documenti", () => {
  it("nested folders, unique names, no cycles, no deleting non-empty folders", async () => {
    const s = await login(await createUser({ grade: "Responsabile" }));
    const root = await mutate(s, "post", "/database/folders").send({ name: `Contratti ${Date.now()}` });
    expect(root.status).toBe(201);
    const child = await mutate(s, "post", "/database/folders").send({ name: "2026", parentId: root.body.id });
    expect(child.status).toBe(201);
    expect((await mutate(s, "post", "/database/folders").send({ name: "2026", parentId: root.body.id })).status).toBe(409);
    expect((await mutate(s, "post", "/database/folders").send({ name: "a\\b" })).status).toBe(400);
    expect((await mutate(s, "patch", `/database/folders/${root.body.id}`).send({ parentId: child.body.id })).status).toBe(400);

    const doc = await mutate(s, "post", "/database/documents").send({ folderId: child.body.id, title: "Accordo col porto", body: "Testo dell'accordo." });
    expect(doc.status).toBe(201);
    expect((await mutate(s, "delete", `/database/folders/${child.body.id}`)).status).toBe(409);

    const listing = await s.agent.get(`/database/folders?folderId=${child.body.id}`);
    expect(listing.body.path.map((p: { id: string }) => p.id)).toEqual([root.body.id, child.body.id]);
    expect(listing.body.documents[0]).toMatchObject({ title: "Accordo col porto" });

    const search = await s.agent.get("/database/folders?q=accordo");
    expect(search.body.documents.some((d: { id: string }) => d.id === doc.body.id)).toBe(true);

    expect((await mutate(s, "delete", `/database/documents/${doc.body.id}`)).status).toBe(204);
    expect((await mutate(s, "delete", `/database/folders/${child.body.id}`)).status).toBe(204);
  });

  it("restricted documents are invisible below their audience", async () => {
    const boss = await login(await createUser({ grade: "Direzione" }));
    const doc = await mutate(boss, "post", "/database/documents").send({ title: "Riservato vertici", body: "Solo Direzione.", audienceRank: 20 });
    expect(doc.status).toBe(201);
    const member = await login(await createUser({ grade: "Membro" }));
    expect((await member.agent.get(`/database/documents/${doc.body.id}`)).status).toBe(404);
    expect((await boss.agent.get(`/database/documents/${doc.body.id}`)).status).toBe(200);
    const resp = await login(await createUser({ grade: "Responsabile" }));
    expect((await mutate(resp, "post", "/database/documents").send({ title: "Troppo in alto", body: "x", audienceRank: 20 })).status).toBe(400);
  });
});

describe("minecraft accounts assigned by admins", () => {
  it("links by nickname, keeps one UUID per account, and allows self-assignment for managers", async () => {
    const boss = await createUser({ grade: "Direzione" });
    const bs = await login(boss);
    const m = await createUser({ grade: "Membro" });
    const name = nick();
    const r = await mutate(bs, "put", `/members/${m.id}/minecraft`).send({ nickname: name });
    expect(r.status).toBe(200);
    expect((await prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: m.id } })).nickname).toBe(name);

    const other = await createUser({ grade: "Membro" });
    expect((await mutate(bs, "put", `/members/${other.id}/minecraft`).send({ nickname: name })).body.error).toBe("uuid_already_linked");
    expect((await mutate(bs, "put", `/members/${boss.id}/minecraft`).send({ nickname: nick() })).status).toBe(200);

    const ms = await login(m);
    expect((await mutate(ms, "put", `/members/${other.id}/minecraft`).send({ nickname: nick() })).status).toBe(403);
  });
});

describe("permission catalog updates", () => {
  it("grants permissions introduced by an update to the top grade only", async () => {
    const key = "database.read";
    const perm = await prisma.permission.findUniqueOrThrow({ where: { key } });
    const originalRoles = (await prisma.rolePermission.findMany({ where: { permissionId: perm.id } })).map((r) => r.roleId);
    await prisma.rolePermission.deleteMany({ where: { permissionId: perm.id } });
    await prisma.userPermission.deleteMany({ where: { permissionId: perm.id } });
    await prisma.permission.delete({ where: { id: perm.id } });

    await syncPermissionCatalog();

    const holders = await prisma.rolePermission.findMany({ where: { permission: { key } }, include: { role: true } });
    expect(holders.map((h) => h.role.name)).toEqual(["Fondatore"]);

    // Test files share one database: put the grants back for the files that run after this one.
    const restored = await prisma.permission.findUniqueOrThrow({ where: { key } });
    await prisma.rolePermission.createMany({ data: originalRoles.map((roleId) => ({ roleId, permissionId: restored.id })), skipDuplicates: true });
  });
});
