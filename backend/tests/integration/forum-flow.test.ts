import crypto from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { notifyExpiringKills } from "../../src/modules/database/kills.js";
import { createUser, ensureSeeded, getApp, login, mutate, type Session } from "../helpers/factory.js";

beforeAll(ensureSeeded);

const nick = () => `X${crypto.randomBytes(5).toString("hex")}`;
const topic = () => `https://zeroroleplay.it/forum/threads/abbattimento-${crypto.randomBytes(3).toString("hex")}.42/`;
const DAY = 86_400_000;

async function prepared(s: Session, opts: { forumUrl?: string; participantIds?: string[] } = {}) {
  const target = nick();
  const motives = [];
  for (const [title, severity, videoUrl] of [
    ["Rapina con passamontagna", "GRAVE", "https://youtu.be/aaa"],
    ["Insulti in chat", "LIEVE", "https://medal.tv/clips/bbb"],
  ]) {
    const m = await mutate(s, "post", "/database/motives").send({ targetNickname: target, title, severity, videoUrl, occurredAt: new Date(Date.now() - DAY).toISOString() });
    expect(m.status).toBe(201);
    motives.push(m.body.id);
  }
  const k = await mutate(s, "post", "/database/kills").send({ targetNickname: target, motiveIds: motives, forumUrl: opts.forumUrl ?? null, participantIds: opts.participantIds ?? [] });
  expect(k.status).toBe(201);
  return { ...(k.body as { id: string; code: string }), target };
}

async function tokenFor(s: Session) {
  const { body } = await mutate(s, "post", "/me/tokens").send({ name: "Estensione" });
  return { Authorization: `Bearer ${body.token}` };
}

describe("expiry of requests in esecuzione", () => {
  it("starts when the request goes in esecuzione, follows the setting, clears when sent back", async () => {
    const boss = await login(await createUser({ grade: "Vice Boss" }));
    const k = await prepared(boss);
    const before = Date.now();
    expect((await mutate(boss, "post", `/database/kills/${k.id}/status`).send({ status: "IN_ESECUZIONE" })).status).toBe(200);
    const detail = await boss.agent.get(`/database/kills/${k.id}`);
    const expires = new Date(detail.body.expiresAt).getTime();
    expect(expires).toBeGreaterThanOrEqual(before + 7 * DAY - 5_000);
    expect(expires).toBeLessThanOrEqual(Date.now() + 7 * DAY + 5_000);

    // A manager can move the deadline while it is in esecuzione.
    const newDate = new Date(Date.now() + 2 * DAY).toISOString();
    const motiveIds = detail.body.motives.map((m: { id: string }) => m.id);
    expect((await mutate(boss, "put", `/database/kills/${k.id}`).send({ targetNickname: k.target, motiveIds, expiresAt: newDate })).status).toBe(200);
    expect((await boss.agent.get(`/database/kills/${k.id}`)).body.expiresAt).toBe(newDate);

    expect((await mutate(boss, "post", `/database/kills/${k.id}/status`).send({ status: "DA_VALUTARE" })).status).toBe(200);
    expect((await boss.agent.get(`/database/kills/${k.id}`)).body.expiresAt).toBeNull();
  });

  it("warns author and participants once, within 24 hours of the deadline", async () => {
    const author = await createUser({ grade: "Vice Boss" });
    const boss = await login(author);
    const k = await prepared(boss);
    await mutate(boss, "post", `/database/kills/${k.id}/status`).send({ status: "IN_ESECUZIONE" });
    await prisma.killRecord.update({ where: { id: k.id }, data: { expiresAt: new Date(Date.now() + 3_600_000) } });

    const count = () => prisma.notification.count({ where: { userId: author.id, title: { contains: "scade entro 24 ore" }, link: { contains: k.id } } });
    expect(await notifyExpiringKills()).toBeGreaterThanOrEqual(1);
    await notifyExpiringKills();
    expect(await count()).toBe(1);
  });
});

describe("forum extension: badges, prepared requests, automatic link", () => {
  it("lookup-many answers only for topics that are HYBRIS requests, with their deadline", async () => {
    const boss = await login(await createUser({ grade: "Vice Boss" }));
    const url = topic();
    const k = await prepared(boss, { forumUrl: url });
    await mutate(boss, "post", `/database/kills/${k.id}/status`).send({ status: "IN_ESECUZIONE" });
    const auth = await tokenFor(boss);
    const r = await request(getApp())
      .post("/integrations/forum/lookup-many")
      .set(auth)
      .send({ urls: [`${url}page-2`, topic(), url] });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ url: `${url}page-2`, code: k.code, status: "IN_ESECUZIONE" });
    expect(r.body.items[0].expiresAt).toBeTruthy();
  });

  it("drafts carry the topic in the forum's layout; linking makes the topic a known request", async () => {
    const author = await createUser({ grade: "Vice Boss" });
    const boss = await login(author);
    const mate = await createUser({ grade: "Membro" });
    const k = await prepared(boss, { participantIds: [mate.id] });
    const auth = await tokenFor(boss);

    const drafts = await request(getApp()).get("/integrations/forum/drafts").set(auth);
    const d = drafts.body.items.find((x: { id: string }) => x.id === k.id);
    expect(d.title).toBe(`Abbattimento contro ${k.target}`);
    expect(d.text).toContain(`Utente colpito:\n${k.target}`);
    // No Minecraft account: the display name, which the test factory sets to the username.
    expect(d.text).toContain(`Partecipanti all'azione:\nIo, ${mate.username}`);
    expect(d.text).toContain("1. Rapina con passamontagna (grave)\n2. Insulti in chat (lieve)");
    expect(d.text).toContain("Prove:\nhttps://youtu.be/aaa\nhttps://medal.tv/clips/bbb");

    const url = topic();
    expect((await request(getApp()).post("/integrations/forum/link").set(auth).send({ url, id: k.id })).status).toBe(200);
    const lookup = await request(getApp()).get(`/integrations/forum/lookup?url=${encodeURIComponent(url)}`).set(auth);
    expect(lookup.body).toMatchObject({ matched: true, id: k.id });
    // No longer a draft; and the topic cannot be taken by another request.
    expect((await request(getApp()).get("/integrations/forum/drafts").set(auth)).body.items.some((x: { id: string }) => x.id === k.id)).toBe(false);
    const other = await prepared(boss);
    expect((await request(getApp()).post("/integrations/forum/link").set(auth).send({ url, id: other.id })).status).toBe(409);
  });

  it("a player's free motives, for the forum's request form (those in an active request are left out)", async () => {
    const boss = await login(await createUser({ grade: "Vice Boss" }));
    const k = await prepared(boss); // two motives, both now in an active request
    const free = await mutate(boss, "post", "/database/motives").send({ targetNickname: k.target, title: "Minacce", severity: "AGGRAVANTE", videoUrl: "https://youtu.be/ccc", occurredAt: new Date(Date.now() - DAY).toISOString() });
    expect(free.status).toBe(201);
    const auth = await tokenFor(boss);
    const r = await request(getApp()).get(`/integrations/players/${k.target}/motives`).set(auth);
    expect(r.status).toBe(200);
    expect(r.body.player.nickname).toBe(k.target);
    expect(r.body.motives.map((m: { title: string; severity: string; videoUrl: string }) => [m.title, m.severity, m.videoUrl])).toEqual([["Minacce", "AGGRAVANTE", "https://youtu.be/ccc"]]);
    expect((await request(getApp()).get("/integrations/players/no!/motives").set(auth)).status).toBe(400);
  });

  it("nobody links someone else's request unless they manage requests", async () => {
    const owner = await login(await createUser({ grade: "Gestione" }));
    const k = await prepared(owner);
    const peer = await login(await createUser({ grade: "Gestione" }));
    const r = await request(getApp()).post("/integrations/forum/link").set(await tokenFor(peer)).send({ url: topic(), id: k.id });
    expect(r.status).toBe(403);
  });
});
