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
    const target = await createUser({ grade: "Vice Boss" });
    const r = await viewer.agent.get(`/members/${target.id}`);
    expect(r.status).toBe(200);
    expect(r.body.effectivePermissions).toBeNull();
    expect(r.body.directPermissions).toEqual([]);
    expect(r.body.canManage).toBe(false);
  });
});
