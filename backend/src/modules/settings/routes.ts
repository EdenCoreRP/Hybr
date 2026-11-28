import { Router } from "express";
import { SETTINGS, SETTING_KEYS, updateSettingSchema, type SettingEntry, type SettingKey } from "@hybris/shared";
import { prisma, type Prisma } from "../../lib/db.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { iso, parseBody } from "../../lib/http.js";
import { audit } from "../audit/service.js";
import { authenticated } from "../auth/middleware.js";
import { getActor, requirePermission } from "../rbac/service.js";
import { getSetting } from "./service.js";

export const settingsRouter = Router();

// Shown on the login screen, so readable without a session. Contains nothing sensitive.
settingsRouter.get("/public", async (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.json({ motto: await getSetting("org.motto") });
});

settingsRouter.use(authenticated);

settingsRouter.get("/", requirePermission("admin.config"), async (_req, res) => {
  const rows = await prisma.setting.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const body: SettingEntry[] = await Promise.all(
    SETTING_KEYS.map(async (key) => ({
      key,
      label: SETTINGS[key].label,
      value: await getSetting(key),
      updatedAt: iso(byKey.get(key)?.updatedAt),
    })),
  );
  res.json(body);
});

settingsRouter.put("/:key", requirePermission("admin.config"), async (req, res) => {
  const key = req.params.key as string;
  if (!SETTING_KEYS.includes(key as SettingKey)) throw notFound("unknown_setting");
  const def = SETTINGS[key as SettingKey];
  const { value } = parseBody(updateSettingSchema, req);
  const parsed = def.schema.safeParse(value);
  if (!parsed.success) throw badRequest("invalid_value", parsed.error.issues[0]?.message ?? "Valore non valido");
  const actor = await getActor(req);
  const before = await getSetting(key as SettingKey);
  await prisma.$transaction(async (tx) => {
    const json = parsed.data as Prisma.InputJsonValue;
    await tx.setting.upsert({
      where: { key },
      create: { key, value: json, updatedById: actor.id },
      update: { value: json, updatedById: actor.id },
    });
    await audit({ action: "settings.updated", actorId: actor.id, targetType: "setting", targetId: key, meta: { key, from: before, to: parsed.data }, req }, tx);
  });
  res.json({ ok: true });
});
