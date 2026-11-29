import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { createUser, ensureSeeded, gradeId, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

const suffix = () => crypto.randomBytes(4).toString("hex");

describe("add member", () => {
  it("creates the account with Telegram and Minecraft in one step", async () => {
    const boss = await login(await createUser({ grade: "Boss" }));
    const username = `nuovo.${suffix()}`;
    const nickname = `Nuovo_${suffix()}`;
    const r = await mutate(boss, "post", "/members").send({
      username,
      displayName: "Nuovo",
      gradeId: await gradeId("Membro"),
      nickname,
      telegram: "@Nuovo_Tg1",
    });
    expect(r.status).toBe(201);
    expect(r.body.temporaryPassword).toBeTruthy();

    const profile = await boss.agent.get(`/members/${r.body.id}`);
    expect(profile.body.telegram).toBe("Nuovo_Tg1");
    expect(profile.body.minecraft.nickname).toBe(nickname);
  });

  it("rejects a bad Telegram or an already linked Minecraft account without creating anything", async () => {
    const boss = await login(await createUser({ grade: "Boss" }));
    const membro = await gradeId("Membro");

    const badTg = `bad.${suffix()}`;
    expect((await mutate(boss, "post", "/members").send({ username: badTg, displayName: "Bad", gradeId: membro, telegram: "ab" })).status).toBe(400);
    expect(await prisma.user.count({ where: { username: badTg } })).toBe(0);

    const nickname = `Taken_${suffix()}`;
    const first = await mutate(boss, "post", "/members").send({ username: `uno.${suffix()}`, displayName: "Uno", gradeId: membro, nickname });
    expect(first.status).toBe(201);
    const dup = `due.${suffix()}`;
    const second = await mutate(boss, "post", "/members").send({ username: dup, displayName: "Due", gradeId: membro, nickname });
    expect(second.status).toBe(409);
    expect(await prisma.user.count({ where: { username: dup } })).toBe(0);
  });
});

describe("telegram handle", () => {
  it("members set their own handle from a link or @name, and can clear it", async () => {
    const me = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(me, "patch", "/me/profile").send({ telegram: "https://t.me/hello_world" })).status).toBe(200);
    expect((await me.agent.get("/me/profile")).body.telegram).toBe("hello_world");
    expect((await mutate(me, "patch", "/me/profile").send({ telegram: "not a handle!" })).status).toBe(400);
    expect((await mutate(me, "patch", "/me/profile").send({ telegram: "" })).status).toBe(200);
    expect((await me.agent.get("/me/profile")).body.telegram).toBeNull();
  });

  it("only someone above the member can change it", async () => {
    const target = await createUser({ grade: "Membro" });
    const peer = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(peer, "patch", `/members/${target.id}`).send({ telegram: "@peer_edit" })).status).toBe(403);

    const boss = await login(await createUser({ grade: "Boss" }));
    expect((await mutate(boss, "patch", `/members/${target.id}`).send({ telegram: "@boss_edit" })).status).toBe(200);
    expect((await peer.agent.get(`/members/${target.id}`)).body.telegram).toBe("boss_edit");
  });
});
