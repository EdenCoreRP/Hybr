import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/db.js";
import { runRetention } from "../../src/modules/system/retention.js";
import { createUser, ensureSeeded, login, mutate } from "../helpers/factory.js";

beforeAll(ensureSeeded);

describe("audit log", () => {
  it("never stores passwords, tokens or session ids", async () => {
    const u = await createUser({ mustChangePassword: true });
    const s = await login(u);
    const newPassword = "passphrase-da-non-loggare";
    await mutate(s, "post", "/me/password").send({ currentPassword: u.password, newPassword });
    const sessionIds = (await prisma.session.findMany({ where: { userId: u.id } })).flatMap((x) => [x.id, x.csrfToken]);
    const rows = await prisma.auditLog.findMany({ where: { OR: [{ actorId: u.id }, { targetId: u.id }] } });
    const attempts = await prisma.loginAttempt.findMany({ where: { userId: u.id } });
    const dump = JSON.stringify([rows, attempts]);
    expect(rows.length).toBeGreaterThan(0);
    for (const secret of [u.password, newPassword, s.csrf, ...sessionIds]) expect(dump).not.toContain(secret);
  });

  it("cannot be rewritten or deleted, even with raw SQL", async () => {
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'forged' WHERE id = $1`, row.id)).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = $1`, row.id)).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
    const hist = await prisma.roleHistory.findFirst();
    if (hist) await expect(prisma.roleHistory.update({ where: { id: hist.id }, data: { toRoleName: "Fondatore" } })).rejects.toThrow();
  });

  it("shows IP addresses only to holders of audit.ip", async () => {
    await login(await createUser());
    const dir = await login(await createUser({ grade: "Direzione" }));
    const fon = await login(await createUser({ grade: "Fondatore" }));
    const a = await dir.agent.get("/audit?action=auth.login&pageSize=20");
    const b = await fon.agent.get("/audit?action=auth.login&pageSize=20");
    expect(a.status).toBe(200);
    expect(a.body.items.every((e: { ip: string | null }) => e.ip === null)).toBe(true);
    expect(b.body.items.some((e: { ip: string | null }) => e.ip !== null)).toBe(true);
  });

  it("retention drops old IP addresses but keeps the events", async () => {
    await login(await createUser());
    const before = await prisma.auditLog.count();
    await runRetention(new Date(Date.now() + 40 * 24 * 60 * 60 * 1000));
    expect(await prisma.auditLog.count()).toBe(before);
    expect(await prisma.auditLog.count({ where: { ip: { not: null } } })).toBe(0);
  });
});
