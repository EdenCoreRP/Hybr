import { Router } from "express";
import { uuidSchema } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { badRequest, forbidden, notFound } from "../../lib/errors.js";
import { enforce } from "../../lib/rateLimit.js";
import { authenticated } from "../auth/middleware.js";
import { getActor, has } from "../rbac/service.js";
import { getSkin } from "./skins.js";

export const minecraftRouter = Router();
minecraftRouter.use(authenticated);

/**
 * Members' skins are visible to anyone who can see the member list. Skins of other players
 * (targets in the database) need database.read and are rate limited per user, so the endpoint
 * is never an anonymous or unbounded proxy to Mojang.
 */
minecraftRouter.get("/skins/:uuid", async (req, res) => {
  const parsed = uuidSchema.safeParse(req.params.uuid);
  if (!parsed.success) throw badRequest("invalid_uuid");
  const uuid = parsed.data;
  const actor = await getActor(req);

  const account = await prisma.minecraftAccount.findUnique({ where: { uuid }, select: { userId: true } });
  if (account) {
    if (account.userId !== actor.id && !has(actor, "members.read")) throw forbidden();
  } else {
    if (!has(actor, "database.read")) throw forbidden();
    enforce(`skin-lookup:${actor.id}`, 120, 60_000);
  }

  const skin = await getSkin(uuid);
  if (!skin) throw notFound("skin_unavailable");
  res.set({
    "Content-Type": "image/png",
    "Cache-Control": "private, max-age=3600",
    "X-Skin-Model": skin.model,
  });
  res.send(skin.png);
});
