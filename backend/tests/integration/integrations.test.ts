import crypto from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { forumKey } from "@hybris/shared";
import { prisma } from "../../src/lib/db.js";
import { hashIntegrationToken } from "../../src/modules/integrations/tokens.js";
import { createUser, ensureSeeded, getApp, login, mutate, type Session } from "../helpers/factory.js";

beforeAll(ensureSeeded);

const nick = () => `F${crypto.randomBytes(5).toString("hex")}`;
// A well-formed token inserted straight into the database, for a member who could never create one.
const FORGED = `hyb_${"a".repeat(43)}`;

async function requestWithForum(s: Session, url: string) {
  const target = nick();
  const m = await mutate(s, "post", "/database/motives").send({
    targetNickname: target,
    title: "Motivo di prova",
    severity: "GRAVE",
    videoUrl: "https://youtu.be/x",
    occurredAt: new Date(Date.now() - 3_600_000).toISOString(),
  });
  const k = await mutate(s, "post", "/database/kills").send({ targetNickname: target, motiveIds: [m.body.id], forumUrl: url });
  expect(k.status).toBe(201);
  return k.body as { id: string; code: string };
}

describe("forum URL normalisation", () => {
  it.each([
    ["https://zeroroleplay.it/forum/discussioni/abbattimento-123/", "zeroroleplay.it/forum/discussioni/abbattimento-123"],
    ["https://www.ZeroRoleplay.it/forum/discussioni/abbattimento-123?x=1#post-9", "zeroroleplay.it/forum/discussioni/abbattimento-123"],
    ["https://zeroroleplay.it/forum/discussioni/abbattimento-123/page-3", "zeroroleplay.it/forum/discussioni/abbattimento-123"],
    ["https://zeroroleplay.it/forum/discussioni/abbattimento-123/pagina/2", "zeroroleplay.it/forum/discussioni/abbattimento-123"],
  ])("%s", (url, key) => {
    expect(forumKey(url)).toBe(key);
  });
  it("rejects non-http input", () => {
    expect(forumKey("javascript:alert(1)")).toBeNull();
  });
});

describe("integration tokens", () => {
  it("only kills.manage can create tokens; the secret is shown once and stored hashed", async () => {
    const member = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(member, "post", "/me/tokens").send({ name: "Estensione" })).status).toBe(403);

    const bossUser = await createUser({ grade: "Vice Boss" });
    const boss = await login(bossUser);
    const created = await mutate(boss, "post", "/me/tokens").send({ name: "Chrome di casa" });
    expect(created.status).toBe(201);
    expect(created.body.token).toMatch(/^hyb_[A-Za-z0-9_-]{40,}$/);
    const row = await prisma.integrationToken.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(row.tokenHash).not.toContain(created.body.token);
    expect(JSON.stringify(row)).not.toContain(created.body.token);

    const list = await boss.agent.get("/me/tokens");
    expect(list.body).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(created.body.token);
  });

  it("syncs a request's status from the forum page it is linked to", async () => {
    const boss = await login(await createUser({ grade: "Vice Boss" }));
    const url = `https://zeroroleplay.it/forum/discussioni/richiesta-${crypto.randomBytes(3).toString("hex")}`;
    const kill = await requestWithForum(boss, url);
    const { body: tok } = await mutate(boss, "post", "/me/tokens").send({ name: "Estensione" });
    const auth = { Authorization: `Bearer ${tok.token}` };

    const lookup = await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(`${url}/page-2?foo=1`)}`).set(auth);
    expect(lookup.body).toMatchObject({ matched: true, id: kill.id, status: "DA_VALUTARE" });

    const sync = await request(getApp()).post("/integrations/forum/sync").set(auth).send({ url, status: "APPROVATA", title: "[Approvata] Abbattimento" });
    expect(sync.body).toMatchObject({ matched: true, changed: true, status: "APPROVATA" });

    const d = await boss.agent.get(`/database/kills/${kill.id}`);
    expect(d.body.status).toBe("APPROVATA");
    expect(d.body.history.at(-1).note).toContain("Sincronizzato dal forum");
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "kill.status_changed", targetId: kill.id } });
    expect(log.meta).toMatchObject({ source: "forum" });

    // Repeating the sync, or trying to reopen a closed request, changes nothing.
    const again = await request(getApp()).post("/integrations/forum/sync").set(auth).send({ url, status: "APPROVATA" });
    expect(again.body).toMatchObject({ changed: false, reason: "same_status" });
    const back = await request(getApp()).post("/integrations/forum/sync").set(auth).send({ url, status: "DA_VALUTARE" });
    expect(back.body).toMatchObject({ changed: false, reason: "final_status" });

    const unknown = await request(getApp()).post("/integrations/forum/sync").set(auth).send({ url: "https://zeroroleplay.it/forum/discussioni/nessuna", status: "APPROVATA" });
    expect(unknown.body).toEqual({ matched: false });
  });

  it("rejects missing, malformed, revoked and expired tokens, and owners who lost the permission", async () => {
    const bossUser = await createUser({ grade: "Vice Boss" });
    const boss = await login(bossUser);
    const url = "https://zeroroleplay.it/forum/discussioni/test";
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`)).status).toBe(401);
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set({ Authorization: "Bearer nope" })).status).toBe(401);

    const { body: tok } = await mutate(boss, "post", "/me/tokens").send({ name: "Da revocare" });
    const auth = { Authorization: `Bearer ${tok.token}` };
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set(auth)).status).toBe(200);

    expect((await mutate(boss, "delete", `/me/tokens/${tok.id}`)).status).toBe(204);
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set(auth)).status).toBe(401);

    const { body: tok2 } = await mutate(boss, "post", "/me/tokens").send({ name: "Scaduto" });
    await prisma.integrationToken.update({ where: { id: tok2.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set({ Authorization: `Bearer ${tok2.token}` })).status).toBe(401);

    const { body: tok3 } = await mutate(boss, "post", "/me/tokens").send({ name: "Degradato" });
    const membro = await prisma.role.findFirstOrThrow({ where: { name: "Membro" } });
    await prisma.user.update({ where: { id: bossUser.id }, data: { gradeId: membro.id } });
    expect((await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set({ Authorization: `Bearer ${tok3.token}` })).status).toBe(403);
  });

  it("imports a forum topic after confirmation: motives, members found on the page, forum status", async () => {
    const gestioneUser = await createUser({ grade: "Gestione" });
    const g = await login(gestioneUser);
    const { body: tok } = await mutate(g, "post", "/me/tokens").send({ name: "Estensione" });
    const auth = { Authorization: `Bearer ${tok.token}` };

    const partnerNick = `M${crypto.randomBytes(4).toString("hex")}`;
    const partner = await createUser({ grade: "Gestione" });
    await prisma.minecraftAccount.create({ data: { userId: partner.id, uuid: crypto.randomUUID(), nickname: partnerNick } });

    const target = nick();
    const url = `https://zeroroleplay.it/forum/discussioni/richiesta-${crypto.randomBytes(3).toString("hex")}`;
    const payload = {
      url,
      status: "IN_ESECUZIONE",
      kind: "ABBATTIMENTO",
      title: "[In esecuzione] Abbattimento",
      targetNickname: target,
      motives: [
        { title: "Furto armato", severity: "GRAVE", videoUrl: "https://youtu.be/aaa" },
        { title: "Insulti", severity: "LIEVE", videoUrl: "https://medal.tv/clips/bbb" },
      ],
      candidates: [partnerNick.toUpperCase(), target, "NonUnMembro"],
    };
    const r = await request(getApp()).post("/integrations/forum/import").set(auth).send(payload);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ created: true, status: "IN_ESECUZIONE", motives: 2, participants: [partnerNick] });

    const d = await g.agent.get(`/database/kills/${r.body.id}`);
    expect(d.body).toMatchObject({ status: "IN_ESECUZIONE", motiveCount: 2, forumUrl: url });
    expect(d.body.participants.map((p: { id: string }) => p.id)).toEqual([partner.id]);
    expect(d.body.motives.every((m: { takenBy: { id: string } }) => m.takenBy.id === gestioneUser.id)).toBe(true);
    expect(d.body.history[0].note).toBe("Importata dal forum");

    const again = await request(getApp()).post("/integrations/forum/import").set(auth).send(payload);
    expect(again.body).toMatchObject({ created: false, reason: "already_linked", id: r.body.id });
    expect(await prisma.motive.count({ where: { targetKey: target.toLowerCase() } })).toBe(2);
  });

  it("refuses imports from members without the database permissions", async () => {
    const membro = await createUser({ grade: "Membro" });
    const t = await prisma.integrationToken.create({
      data: { userId: membro.id, name: "forzato", prefix: "hyb_x", tokenHash: hashIntegrationToken(FORGED), scopes: ["forum.sync"] },
    });
    const r = await request(getApp())
      .post("/integrations/forum/import")
      .set({ Authorization: `Bearer ${FORGED}` })
      .send({ url: "https://zeroroleplay.it/forum/x", targetNickname: "Someone", motives: [{ title: "Motivo", severity: "LIEVE", videoUrl: "https://youtu.be/z" }] });
    expect(r.status).toBe(403);
    await prisma.integrationToken.delete({ where: { id: t.id } });
  });

  it("other users cannot revoke someone else's token", async () => {
    const a = await login(await createUser({ grade: "Vice Boss" }));
    const b = await login(await createUser({ grade: "Vice Boss" }));
    const { body: tok } = await mutate(a, "post", "/me/tokens").send({ name: "Mio" });
    expect((await mutate(b, "delete", `/me/tokens/${tok.id}`)).status).toBe(404);
  });
});
