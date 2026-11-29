import crypto from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { offlineUuid } from "../../src/lib/crypto.js";
import { canonicalRequest, signCanonical } from "../../src/modules/plugin/hmac.js";
import { createUser, ensureSeeded, getApp, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

const KEYS = { "test-server": "ab".repeat(32), "read-only": "cd".repeat(32) } as const;

function signed(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts: { key?: keyof typeof KEYS; ts?: number; nonce?: string; tamper?: boolean } = {},
) {
  const keyId = opts.key ?? "test-server";
  const raw = body === undefined ? "" : JSON.stringify(body);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const nonce = opts.nonce ?? crypto.randomBytes(16).toString("hex");
  let sig = signCanonical(KEYS[keyId], canonicalRequest(ts, nonce, method, path, Buffer.from(raw)));
  if (opts.tamper) sig = sig.replace(/^./, (c) => (c === "0" ? "1" : "0"));
  const req = method === "GET" ? request(getApp()).get(path) : request(getApp()).post(path);
  req.set({ "x-hybris-key": keyId, "x-hybris-timestamp": ts, "x-hybris-nonce": nonce, "x-hybris-signature": sig });
  if (body !== undefined) req.set("Content-Type", "application/json").send(raw);
  return { req, nonce, ts, raw };
}

function nick() {
  return `T${crypto.randomBytes(5).toString("hex")}`;
}

describe("account linking through the Paper plugin", () => {
  it("links a member end to end and invalidates the code", async () => {
    const u = await createUser();
    const s = await login(u);
    const nickname = nick();
    const start = await mutate(s, "post", "/me/minecraft/link").send({ nickname });
    expect(start.status).toBe(200);
    expect(start.body.uuid).toBe(offlineUuid(nickname));
    expect(start.body.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const stored = await prisma.accountLinkCode.findFirstOrThrow({ where: { userId: u.id } });
    expect(stored.codeHash).not.toContain(start.body.code);

    expect((await s.agent.get("/me/minecraft")).body.pending.nickname).toBe(nickname);

    const body = { code: start.body.code.toLowerCase(), uuid: start.body.uuid, nickname };
    const ok = signed("POST", "/plugin/link/consume", body);
    const res = await ok.req;
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const account = await prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.id } });
    expect(account.uuid).toBe(start.body.uuid);
    expect(await prisma.auditLog.count({ where: { action: "minecraft.linked", targetId: u.id } })).toBe(1);

    // Exact replay of the signed request is rejected by the nonce store.
    const replay = signed("POST", "/plugin/link/consume", body, { nonce: ok.nonce, ts: Number(ok.ts) });
    expect((await replay.req).status).toBe(401);
    // A freshly signed request with the same code finds it consumed.
    expect((await signed("POST", "/plugin/link/consume", body).req).status).toBe(404);
    expect((await s.agent.get("/me/minecraft")).body.linked.uuid).toBe(start.body.uuid);
  });

  it("rejects unsigned, tampered, stale and out-of-scope requests", async () => {
    const body = { code: "ABCDEFGH", uuid: offlineUuid("Someone"), nickname: "Someone" };
    expect((await request(getApp()).post("/plugin/link/consume").send(body)).status).toBe(401);
    expect((await signed("POST", "/plugin/link/consume", body, { tamper: true }).req).status).toBe(401);
    expect((await signed("POST", "/plugin/link/consume", body, { ts: Math.floor(Date.now() / 1000) - 120 }).req).status).toBe(401);
    const scoped = await signed("POST", "/plugin/link/consume", body, { key: "read-only" }).req;
    expect(scoped.status).toBe(403);
    expect(scoped.body.error).toBe("scope_denied");
  });

  it("refuses a code presented by a different Minecraft account", async () => {
    const s = await login(await createUser());
    const nickname = nick();
    const start = await mutate(s, "post", "/me/minecraft/link").send({ nickname });
    const intruder = nick();
    const r = await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: offlineUuid(intruder), nickname: intruder }).req;
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("uuid_mismatch");
    // The legitimate owner can still use it.
    const ok = await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: start.body.uuid, nickname }).req;
    expect(ok.status).toBe(200);
  });

  it("refuses expired codes", async () => {
    const u = await createUser();
    const s = await login(u);
    const nickname = nick();
    const start = await mutate(s, "post", "/me/minecraft/link").send({ nickname });
    await prisma.accountLinkCode.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r = await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: start.body.uuid, nickname }).req;
    expect(r.status).toBe(404);
  });

  it("one UUID can belong to only one web account", async () => {
    const nickname = nick();
    const a = await login(await createUser());
    const start = await mutate(a, "post", "/me/minecraft/link").send({ nickname });
    await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: start.body.uuid, nickname }).req;
    const b = await login(await createUser());
    const second = await mutate(b, "post", "/me/minecraft/link").send({ nickname });
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("uuid_already_linked");
  });

  it("only members with minecraft.self_unlink can unlink themselves; admins can with a reason", async () => {
    const m = await createUser({ grade: "Membro" });
    const ms = await login(m);
    const nickname = nick();
    const start = await mutate(ms, "post", "/me/minecraft/link").send({ nickname });
    await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: start.body.uuid, nickname }).req;
    expect((await mutate(ms, "delete", "/me/minecraft")).status).toBe(403);
    const boss = await login(await createUser({ grade: "Vice Boss" }));
    expect((await mutate(boss, "post", `/members/${m.id}/minecraft/unlink`).send({})).status).toBe(400);
    expect((await mutate(boss, "post", `/members/${m.id}/minecraft/unlink`).send({ reason: "cambio account" })).status).toBe(204);
    expect(await prisma.minecraftAccount.findUnique({ where: { userId: m.id } })).toBeNull();
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "minecraft.unlinked", targetId: m.id } });
    expect(log.meta).toMatchObject({ reason: "cambio account", uuid: start.body.uuid });
  });
});

describe("presence sync", () => {
  it("heartbeat marks linked members online, tracks playtime and renames, then offline", async () => {
    const u = await createUser();
    const s = await login(u);
    const nickname = nick();
    const start = await mutate(s, "post", "/me/minecraft/link").send({ nickname });
    await signed("POST", "/plugin/link/consume", { code: start.body.code, uuid: start.body.uuid, nickname }).req;

    const renamed = nick();
    const hb = await signed("POST", "/plugin/heartbeat", {
      server: { maxPlayers: 100, motd: "HYBRIS RP", version: "Paper 26.3", tps: 19.9 },
      players: [{ uuid: start.body.uuid, nickname: renamed, playtimeTicks: 72_000 }],
    }).req;
    expect(hb.status).toBe(204);
    let acc = await prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.id } });
    expect(acc).toMatchObject({ online: true, nickname: renamed, playtimeSeconds: 3600 });
    expect(await prisma.auditLog.count({ where: { action: "minecraft.nickname_changed", targetId: u.id } })).toBe(1);

    const server = await s.agent.get("/dashboard/server");
    expect(server.body).toMatchObject({ online: true, playerCount: 1, maxPlayers: 100 });

    await signed("POST", "/plugin/heartbeat", { server: { maxPlayers: 100 }, players: [] }).req;
    acc = await prisma.minecraftAccount.findUniqueOrThrow({ where: { userId: u.id } });
    expect(acc.online).toBe(false);

    const lookup = await signed("GET", `/plugin/members/${start.body.uuid}`, undefined, { key: "read-only" }).req;
    expect(lookup.status).toBe(200);
    expect(lookup.body).toMatchObject({ linked: true, grade: { name: "Membro" } });
    const unknown = await signed("GET", `/plugin/members/${offlineUuid("Nessuno")}`, undefined, { key: "read-only" }).req;
    expect(unknown.body).toEqual({ linked: false });
  });

  it("skins need a session; non-member skins need database.read", async () => {
    expect((await request(getApp()).get(`/minecraft/skins/${offlineUuid("NotLinked")}`)).status).toBe(401);
    const noPerms = await login(await createUser({ grade: null }));
    expect((await noPerms.agent.get(`/minecraft/skins/${offlineUuid("NotLinked")}`)).status).toBe(403);
    const s = await login(await createUser({ grade: "Gestione" }));
    // Offline mode in tests: no Mojang fetch, so an unknown player has no cached skin.
    expect((await s.agent.get(`/minecraft/skins/${offlineUuid("NotLinked")}`)).status).toBe(404);
    expect((await s.agent.get("/minecraft/skins/not-a-uuid")).status).toBe(400);
  });
});
