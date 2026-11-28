import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { createUser, ensureSeeded, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

describe("object-level authorization", () => {
  it("a user cannot revoke another user's session", async () => {
    const a = await login(await createUser());
    const bUser = await createUser();
    const b = await login(bUser);
    const bSession = await prisma.session.findFirstOrThrow({ where: { userId: bUser.id, revokedAt: null } });
    const r = await mutate(a, "delete", `/me/sessions/${bSession.publicId}`);
    expect(r.status).toBe(404);
    expect((await b.agent.get("/auth/session")).status).toBe(200);
  });

  it("a user cannot read or mark another user's notifications", async () => {
    const a = await login(await createUser());
    const bUser = await createUser();
    const n = await prisma.notification.create({ data: { userId: bUser.id, kind: "SECURITY", title: "privato" } });
    expect((await mutate(a, "post", `/notifications/${n.id}/read`)).status).toBe(404);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).readAt).toBeNull();
    const list = await a.agent.get("/notifications");
    expect(list.body.items.find((x: { id: string }) => x.id === n.id)).toBeUndefined();
  });

  it("another member's permissions are hidden from ordinary members", async () => {
    const viewer = await login(await createUser({ grade: "Membro" }));
    const target = await createUser({ grade: "Direzione" });
    const r = await viewer.agent.get(`/members/${target.id}`);
    expect(r.status).toBe(200);
    expect(r.body.effectivePermissions).toBeNull();
    expect(r.body.directPermissions).toEqual([]);
    expect(r.body.canManage).toBe(false);
  });

  it("announcements outside the viewer's audience are invisible and unreachable by id", async () => {
    const boss = await login(await createUser({ grade: "Direzione" }));
    const created = await mutate(boss, "post", "/announcements").send({ kind: "OFFICIAL", title: "Solo vertici", body: "riservato", audienceRank: 20 });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    const resp = await login(await createUser({ grade: "Responsabile" }));
    const list = await resp.agent.get("/announcements");
    expect(list.body.items.find((x: { id: string }) => x.id === id)).toBeUndefined();
    expect((await mutate(resp, "patch", `/announcements/${id}`).send({ title: "modificato" })).status).toBe(404);
    expect((await mutate(resp, "delete", `/announcements/${id}`)).status).toBe(404);
  });

  it("an author with write access cannot edit someone else's announcement", async () => {
    const boss = await login(await createUser({ grade: "Direzione" }));
    const created = await mutate(boss, "post", "/announcements").send({ kind: "NEWS", title: "Per tutti", body: "visibile" });
    const resp = await login(await createUser({ grade: "Responsabile" }));
    expect((await mutate(resp, "patch", `/announcements/${created.body.id}`).send({ title: "modificato" })).status).toBe(403);
    expect((await mutate(resp, "delete", `/announcements/${created.body.id}`)).status).toBe(403);
  });

  it("authors cannot publish to an audience above their own grade", async () => {
    const resp = await login(await createUser({ grade: "Responsabile" }));
    const r = await mutate(resp, "post", "/announcements").send({ kind: "NEWS", title: "Per i capi", body: "x", audienceRank: 20 });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("invalid_audience");
  });
});
