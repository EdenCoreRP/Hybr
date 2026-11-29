import { Router, type RequestHandler } from "express";
import { env } from "../../config/env.js";
import { safeEqual } from "../../lib/crypto.js";
import { notFound, unauthorized } from "../../lib/errors.js";
import { notifyExpiringKills } from "../database/kills.js";
import { syncMinecraftNames } from "../minecraft/nameSync.js";
import { runRetention } from "./retention.js";

/**
 * Scheduled jobs for serverless hosting (Vercel Cron, see vercel.json). Vercel calls these with
 * "Authorization: Bearer $CRON_SECRET"; without CRON_SECRET configured the routes do not exist.
 */
export const cronRouter = Router();

const requireCronSecret: RequestHandler = (req, _res, next) => {
  if (!env.CRON_SECRET) return next(notFound());
  const header = req.get("authorization") ?? "";
  if (!safeEqual(header, `Bearer ${env.CRON_SECRET}`)) return next(unauthorized());
  next();
};

cronRouter.use(requireCronSecret);

cronRouter.get("/retention", async (_req, res) => {
  await runRetention();
  const expiringNotified = await notifyExpiringKills();
  res.json({ ok: true, expiringNotified });
});

// Kept well under the function time limit; the next run continues where Mojang lookups left off.
cronRouter.get("/name-sync", async (_req, res) => {
  res.json(await syncMinecraftNames({ maxLookups: 120, budgetMs: 45_000 }));
});
