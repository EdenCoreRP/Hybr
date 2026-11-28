import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { ORIGIN, createUser, ensureSeeded, getApp } from "../helpers/factory.js";

beforeAll(ensureSeeded);

describe("public /api prefix", () => {
  it("reaches the same routers the root paths use", async () => {
    expect((await request(getApp()).get("/api/auth/session")).status).toBe(401);
    expect((await request(getApp()).get("/auth/session")).status).toBe(401);
  });

  it("accepts a login on the public path", async () => {
    const u = await createUser();
    const res = await request(getApp())
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ username: u.username, password: u.password });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stage: "ok", mustChangePassword: false });
  });

  it("strips exactly one leading /api segment", async () => {
    expect((await request(getApp()).get("/health")).status).toBe(200);
    expect((await request(getApp()).get("/api/health")).status).toBe(200);
    expect((await request(getApp()).get("/api/api/auth/session")).status).toBe(404);
  });
});
