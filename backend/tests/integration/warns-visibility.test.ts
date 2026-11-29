import crypto from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { createUser, ensureSeeded, getApp, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

describe("warns", () => {
  it("Gestione can warn a Membro for inactivity; the member sees it and the count", async () => {
    const gestione = await login(await createUser({ grade: "Gestione" }));
    const memberUser = await createUser({ grade: "Membro" });
    const added = await mutate(gestione, "post", `/members/${memberUser.id}/warns`).send({});
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ type: "INATTIVITA", revokedAt: null });

    const member = await login(memberUser);
    const own = await member.agent.get("/me/profile");
    expect(own.body.warns).toHaveLength(1);
    expect(own.body.activeWarns).toBe(1);
    expect(await prisma.notification.count({ where: { userId: memberUser.id, kind: "ACCOUNT" } })).toBe(1);

    const list = await gestione.agent.get(`/members?q=${memberUser.username}`);
    expect(list.body.items[0].activeWarns).toBe(1);

    expect((await mutate(gestione, "delete", `/members/${memberUser.id}/warns/${added.body.id}`)).status).toBe(204);
    expect((await mutate(gestione, "delete", `/members/${memberUser.id}/warns/${added.body.id}`)).status).toBe(404);
    expect((await member.agent.get("/me/profile")).body.activeWarns).toBe(0);
  });

  it("nobody warns themselves, peers or higher grades; Membro cannot warn at all", async () => {
    const gUser = await createUser({ grade: "Gestione" });
    const g = await login(gUser);
    expect((await mutate(g, "post", `/members/${gUser.id}/warns`).send({})).status).toBe(403);
    expect((await mutate(g, "post", `/members/${(await createUser({ grade: "Gestione" })).id}/warns`).send({})).status).toBe(403);
    expect((await mutate(g, "post", `/members/${(await createUser({ grade: "Vice Boss" })).id}/warns`).send({})).status).toBe(403);
    const m = await login(await createUser({ grade: "Membro" }));
    expect((await mutate(m, "post", `/members/${(await createUser({ grade: "Membro" })).id}/warns`).send({})).status).toBe(403);
  });

  it("other members' warns are hidden from those who cannot manage warns", async () => {
    const g = await login(await createUser({ grade: "Gestione" }));
    const target = await createUser({ grade: "Membro" });
    await mutate(g, "post", `/members/${target.id}/warns`).send({});
    const viewer = await login(await createUser({ grade: "Membro" }));
    const r = await viewer.agent.get(`/members/${target.id}`);
    expect(r.body.warns).toEqual([]);
  });
});

describe("visibility by grade", () => {
  it("hierarchy is visible from Gestione up", async () => {
    expect((await (await login(await createUser({ grade: "Membro" }))).agent.get("/hierarchy")).status).toBe(403);
    expect((await (await login(await createUser({ grade: "Gestione" }))).agent.get("/hierarchy")).status).toBe(200);
  });

  it("Membro never sees the database, nor gets notified about kills it is part of", async () => {
    const g = await login(await createUser({ grade: "Gestione" }));
    const member = await createUser({ grade: "Membro" });
    const target = `V${crypto.randomBytes(5).toString("hex")}`;
    const m = await mutate(g, "post", "/database/motives").send({
      targetNickname: target,
      title: "Motivo di prova",
      severity: "LIEVE",
      videoUrl: "https://youtu.be/x",
      occurredAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const k = await mutate(g, "post", "/database/kills").send({ targetNickname: target, motiveIds: [m.body.id], participantIds: [member.id] });
    expect(k.status).toBe(201);
    expect(await prisma.notification.count({ where: { userId: member.id, kind: "DATABASE" } })).toBe(0);

    const ms = await login(member);
    expect((await ms.agent.get(`/database/kills/${k.body.id}`)).status).toBe(403);
    const dash = await ms.agent.get("/dashboard");
    expect(dash.status).toBe(200);
    expect(dash.body).toMatchObject({ recentKills: null, stats: { openKills: null, freeMotives: null }, extension: null });
  });
});

describe("cron endpoints", () => {
  it("do not exist without CRON_SECRET", async () => {
    expect((await request(getApp()).get("/cron/retention")).status).toBe(404);
    expect((await request(getApp()).get("/api/cron/name-sync")).status).toBe(404);
  });
});
