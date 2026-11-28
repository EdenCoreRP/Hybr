import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { base32Decode, currentStep, hotp } from "../../src/lib/totp.js";
import { ORIGIN, createUser, ensureSeeded, getApp, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

async function enable2fa() {
  const u = await createUser();
  const s = await login(u);
  const setup = await mutate(s, "post", "/me/2fa/setup").send({ password: u.password });
  expect(setup.status).toBe(200);
  const secret = setup.body.secret as string;
  const enable = await mutate(s, "post", "/me/2fa/enable").send({ code: hotp(base32Decode(secret), currentStep()) });
  expect(enable.status).toBe(200);
  return { u, s, secret };
}

describe("two-factor authentication", () => {
  it("setup requires the current password and stores the secret encrypted", async () => {
    const u = await createUser();
    const s = await login(u);
    expect((await mutate(s, "post", "/me/2fa/setup").send({ password: "not-my-password" })).status).toBe(401);
    const setup = await mutate(s, "post", "/me/2fa/setup").send({ password: u.password });
    expect(setup.status).toBe(200);
    expect(setup.body.qrSvg).toContain("<svg");
    expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.totpEnabled).toBe(false);
    expect(row.totpPendingEnc).toMatch(/^v1\./);
    expect(row.totpPendingEnc).not.toContain(setup.body.secret);
  });

  it("login becomes two-step and a pending session cannot reach the API", async () => {
    const { u, secret } = await enable2fa();
    const agent = request.agent(getApp());
    const first = await agent.post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect(first.body).toEqual({ stage: "mfa" });
    expect((await agent.get("/auth/session")).status).toBe(401);
    expect((await agent.get("/dashboard")).status).toBe(401);

    expect((await agent.post("/auth/login/totp").set("Origin", ORIGIN).send({ code: "000000" })).status).toBe(401);
    const code = hotp(base32Decode(secret), currentStep() + 1);
    const ok = await agent.post("/auth/login/totp").set("Origin", ORIGIN).send({ code });
    expect(ok.status).toBe(200);
    expect((await agent.get("/auth/session")).status).toBe(200);

    // The same code cannot be replayed on a second login.
    const agent2 = request.agent(getApp());
    await agent2.post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    expect((await agent2.post("/auth/login/totp").set("Origin", ORIGIN).send({ code })).status).toBe(401);
  });

  it("kills the pending session after 5 wrong codes", async () => {
    const { u, secret } = await enable2fa();
    const agent = request.agent(getApp());
    await agent.post("/auth/login").set("Origin", ORIGIN).send({ username: u.username, password: u.password });
    for (let i = 0; i < 5; i++) await agent.post("/auth/login/totp").set("Origin", ORIGIN).send({ code: "111111" });
    const after = await agent.post("/auth/login/totp").set("Origin", ORIGIN).send({ code: hotp(base32Decode(secret), currentStep() + 1) });
    expect([401, 429]).toContain(after.status);
    expect((await agent.get("/auth/session")).status).toBe(401);
  });

  it("disabling requires both password and a valid code", async () => {
    const { u, s, secret } = await enable2fa();
    const code = hotp(base32Decode(secret), currentStep() + 1);
    expect((await mutate(s, "post", "/me/2fa/disable").send({ password: "wrong-password", code })).status).toBe(401);
    expect((await mutate(s, "post", "/me/2fa/disable").send({ password: u.password, code })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).totpEnabled).toBe(false);
  });
});
