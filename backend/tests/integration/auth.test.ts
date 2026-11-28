import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { sessionIdFromToken } from "../../src/modules/auth/session.js";
import { ORIGIN, createUser, ensureSeeded, getApp, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

function tokenFrom(setCookie: string | string[] | undefined): string {
  const c = ([] as string[]).concat(setCookie ?? []).find((x) => x.startsWith("hybris_sid="));
  if (!c) throw new Error("no session cookie");
  return decodeURIComponent(c.split(";")[0]!.slice("hybris_sid=".length));
}

describe("login", () => {
  it("sets an HttpOnly, SameSite=Lax cookie and stores only an HMAC of the token", async () => {
    const u = await createUser();
    const res = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stage: "ok", mustChangePassword: false });
    const cookie = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hybris_sid="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    const token = tokenFrom(res.headers["set-cookie"]);
    expect(await prisma.session.findUnique({ where: { id: token } })).toBeNull();
    expect(await prisma.session.findUnique({ where: { id: sessionIdFromToken(token) } })).not.toBeNull();
  });

  it("answers identically for unknown users and wrong passwords", async () => {
    const u = await createUser();
    const a = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: "wrong-password-123" });
    const b = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: "nobody.here", password: "wrong-password-123" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });

  it("treats usernames case-insensitively", async () => {
    const u = await createUser();
    const res = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username.toUpperCase(), password: u.password });
    expect(res.status).toBe(200);
  });

  it("throttles after 5 failures, even with the right password", async () => {
    const u = await createUser();
    for (let i = 0; i < 5; i++) {
      const r = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: `bad-password-${i}` });
      expect(r.status).toBe(401);
    }
    const blocked = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBeDefined();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    const attempts = await prisma.loginAttempt.count({ where: { userId: u.id, success: false } });
    expect(attempts).toBeGreaterThanOrEqual(5);
  });

  it("throttles unknown usernames the same way", async () => {
    for (let i = 0; i < 5; i++) {
      await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: "ghost.user", password: `bad-password-${i}` });
    }
    const r = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: "ghost.user", password: "bad-password-x" });
    expect(r.status).toBe(429);
    expect(r.body.error).toBe("too_many_attempts");
  });

  it("rejects state-changing requests from a foreign origin", async () => {
    const u = await createUser();
    const r = await request(getApp()).post("/auth/login").set("Origin", "https://evil.example").send({ username: u.username, password: u.password });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("bad_origin");
  });

  it("rotates the session id on login (no session fixation)", async () => {
    const u = await createUser();
    const s = await login(u);
    const oldToken = decodeURIComponent(s.cookie.split(";")[0]!.slice("hybris_sid=".length));
    const again = await s.agent.post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect(again.status).toBe(200);
    const old = await prisma.session.findUniqueOrThrow({ where: { id: sessionIdFromToken(oldToken) } });
    expect(old.revokedAt).not.toBeNull();
    expect(tokenFrom(again.headers["set-cookie"])).not.toBe(oldToken);
  });

  it("refuses suspended accounts", async () => {
    const u = await createUser();
    await prisma.user.update({ where: { id: u.id }, data: { status: "SUSPENDED" } });
    const r = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("account_disabled");
  });
});

describe("session gates", () => {
  it("keeps a first-login account locked to the password change", async () => {
    const u = await createUser({ mustChangePassword: true });
    const s = await login(u);
    expect((await s.agent.get("/dashboard")).status).toBe(403);
    expect((await s.agent.get("/members")).status).toBe(403);
    expect((await s.agent.get("/auth/session")).status).toBe(200);
    const changed = await mutate(s, "post", "/me/password").send({ currentPassword: u.password, newPassword: "una nuova passphrase sicura" });
    expect(changed.status).toBe(200);
    expect((await s.agent.get("/dashboard")).status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.mustChangePassword).toBe(false);
  });

  it("requires the CSRF token bound to the session on every mutation", async () => {
    const u = await createUser();
    const s = await login(u);
    const other = await login(await createUser());
    const none = await s.agent.post("/notifications/read-all").set("Origin", ORIGIN);
    const wrong = await s.agent.post("/notifications/read-all").set("Origin", ORIGIN).set("x-csrf-token", other.csrf);
    const right = await mutate(s, "post", "/notifications/read-all");
    expect(none.status).toBe(403);
    expect(wrong.status).toBe(403);
    expect(right.status).toBe(204);
  });

  it("logout revokes the session server-side", async () => {
    const u = await createUser();
    const s = await login(u);
    const raw = s.cookie.split(";")[0]!;
    expect((await request(getApp()).get("/auth/session").set("Cookie", raw)).status).toBe(200);
    expect((await s.agent.post("/auth/logout").set("Origin", ORIGIN)).status).toBe(204);
    expect((await request(getApp()).get("/auth/session").set("Cookie", raw)).status).toBe(401);
  });

  it("expires idle sessions", async () => {
    const u = await createUser();
    const s = await login(u);
    await prisma.session.updateMany({ where: { userId: u.id }, data: { lastSeenAt: new Date(Date.now() - 3 * 60 * 60 * 1000) } });
    expect((await s.agent.get("/auth/session")).status).toBe(401);
  });

  it("changing the password closes every other session", async () => {
    const u = await createUser();
    const a = await login(u);
    const b = await login(u);
    const r = await mutate(a, "post", "/me/password").send({ currentPassword: u.password, newPassword: "cambio password per test" });
    expect(r.status).toBe(200);
    expect((await b.agent.get("/auth/session")).status).toBe(401);
    expect((await a.agent.get("/auth/session")).status).toBe(200);
  });

  it("rejects malformed JSON and oversized bodies cleanly", async () => {
    const bad = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).set("Content-Type", "application/json").send("{nope");
    expect(bad.status).toBe(400);
    const big = await request(getApp()).post("/auth/login").set("Origin", ORIGIN).send({ username: "x", password: "y".repeat(40_000) });
    expect(big.status).toBe(413);
  });
});
