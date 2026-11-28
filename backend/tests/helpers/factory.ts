import crypto from "node:crypto";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/lib/db.js";
import { hashPassword } from "../../src/lib/password.js";
import { seedDefaultRolesIfEmpty, syncPermissionCatalog } from "../../src/modules/system/seed.js";

export const ORIGIN = "http://localhost:3000";

let app: Express | null = null;
export function getApp(): Express {
  app ??= createApp();
  return app;
}

export async function ensureSeeded() {
  await syncPermissionCatalog();
  await seedDefaultRolesIfEmpty();
}

export function uniqueName(prefix: string) {
  return `${prefix}.${crypto.randomBytes(4).toString("hex")}`;
}

export async function gradeId(name: string) {
  const r = await prisma.role.findFirstOrThrow({ where: { name, kind: "GRADE" } });
  return r.id;
}

export type TestUser = { id: string; username: string; password: string };

export async function createUser(opts: { grade?: string | null; mustChangePassword?: boolean; prefix?: string } = {}): Promise<TestUser> {
  const username = uniqueName(opts.prefix ?? "user");
  const password = `Pw-${crypto.randomBytes(12).toString("base64url")}`;
  const u = await prisma.user.create({
    data: {
      username,
      displayName: username,
      passwordHash: await hashPassword(password),
      mustChangePassword: opts.mustChangePassword ?? false,
      gradeId: opts.grade === null ? null : await gradeId(opts.grade ?? "Membro"),
    },
  });
  return { id: u.id, username, password };
}

export type Session = {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  cookie: string;
};

export async function login(user: Pick<TestUser, "username" | "password">): Promise<Session> {
  const agent = request.agent(getApp());
  const res = await agent.post("/auth/login").set("Origin", ORIGIN).send({ username: user.username, password: user.password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const setCookie = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
  const cookie = setCookie.find((c) => c.startsWith("hybris_sid=")) ?? "";
  const s = await agent.get("/auth/session");
  return { agent, csrf: s.body.csrfToken as string, cookie };
}

/** Request builder with the headers a real browser session sends on mutations. */
export function mutate(s: Session, method: "post" | "patch" | "put" | "delete", url: string) {
  return s.agent[method](url).set("Origin", ORIGIN).set("x-csrf-token", s.csrf);
}
