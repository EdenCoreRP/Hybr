import crypto from "node:crypto";
import express, { type Request, type RequestHandler } from "express";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { prisma } from "./lib/db.js";
import { errorHandler, notFoundHandler } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { clientIp } from "./lib/http.js";
import { isLoopback, rateLimit } from "./lib/rateLimit.js";
import { auditRouter } from "./modules/audit/routes.js";
import { originCheck } from "./modules/auth/middleware.js";
import { authRouter } from "./modules/auth/routes.js";
import { dashboardRouter } from "./modules/dashboard/routes.js";
import { databaseRouter } from "./modules/database/routes.js";
import { hierarchyRouter } from "./modules/hierarchy/routes.js";
import { integrationsRouter, tokensRouter } from "./modules/integrations/routes.js";
import { membersRouter } from "./modules/members/routes.js";
import { minecraftRouter } from "./modules/minecraft/routes.js";
import { notificationsRouter } from "./modules/notifications/routes.js";
import { pluginRouter } from "./modules/plugin/routes.js";
import { profileRouter } from "./modules/profile/routes.js";
import { rolesRouter } from "./modules/rbac/routes.js";
import { settingsRouter } from "./modules/settings/routes.js";
import { cronRouter } from "./modules/system/cron.js";
import { syncPermissionCatalog } from "./modules/system/seed.js";

const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const requestId = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.set({
    "X-Request-Id": requestId,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
  });
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    logger[level]({ requestId, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) }, "request");
  });
  next();
};

function captureRawBody(req: Request, _res: unknown, buf: Buffer) {
  req.rawBody = Buffer.from(buf);
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxy);

  // The deployment routes /api/* to this service. Strip the prefix before routing so the routers
  // below keep their own paths, which the Paper plugin, the forum extension and the tests share.
  const stripApiPrefix: RequestHandler = (req, _res, next) => {
    if (req.url === "/api" || req.url.startsWith("/api/")) req.url = req.url.slice(4) || "/";
    next();
  };

  // Serverless hosts never run server.ts: keep the permission catalog in sync on the first request
  // each instance serves (one upsert per permission, then a resolved promise).
  let catalogReady: Promise<void> | null = null;
  const ensureCatalog: RequestHandler = async (_req, _res, next) => {
    catalogReady ??= syncPermissionCatalog().catch((err: unknown) => {
      catalogReady = null;
      throw err;
    });
    await catalogReady;
    next();
  };

  app.use(stripApiPrefix);
  app.use(requestContext);
  app.get("/health", async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  });
  app.use("/cron", cronRouter);
  app.use(ensureCatalog);

  // Signed server-to-server traffic: raw body is needed for the HMAC, no cookies involved.
  app.use("/plugin", express.json({ limit: "256kb", verify: captureRawBody }), pluginRouter);
  // Forum browser extension: Bearer token only, no cookies, so it sits outside the Origin/CSRF layer.
  app.use("/integrations", express.json({ limit: "8kb" }), integrationsRouter);

  app.use(cookieParser());
  app.use(express.json({ limit: "32kb" }));
  // Server-side rendering calls arrive from the frontend over loopback without a client IP; they are
  // exempt from the global per-IP budget (login, MFA and plugin limits still apply to everything).
  app.use(rateLimit({ name: "api-ip", limit: 600, windowMs: 60_000, skip: (req) => isLoopback(clientIp(req)) }));
  app.use(originCheck);

  app.use("/auth", authRouter);
  app.use("/me/tokens", tokensRouter);
  app.use("/me", profileRouter);
  app.use("/dashboard", dashboardRouter);
  app.use("/members", membersRouter);
  app.use("/hierarchy", hierarchyRouter);
  app.use("/roles", rolesRouter);
  app.use("/database", databaseRouter);
  app.use("/notifications", notificationsRouter);
  app.use("/audit", auditRouter);
  app.use("/settings", settingsRouter);
  app.use("/minecraft", minecraftRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Vercel's Express builder loads src/app.ts and takes the default export as the application.
export default createApp();
