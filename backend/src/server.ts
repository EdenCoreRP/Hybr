import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/db.js";
import { logger } from "./lib/logger.js";
import { scheduleNameSync } from "./modules/minecraft/nameSync.js";
import { scheduleRetention } from "./modules/system/retention.js";
import { syncPermissionCatalog } from "./modules/system/seed.js";

async function main() {
  await prisma.$connect();
  await syncPermissionCatalog();

  if (env.pluginKeys.length === 0) logger.warn("PLUGIN_KEYS is empty: the Paper plugin cannot authenticate");

  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ host: env.HOST, port: env.PORT, env: env.NODE_ENV }, "hybris_backend_listening");
  });
  const stopRetention = scheduleRetention();
  const stopNameSync = scheduleNameSync();

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, "shutting_down");
    stopRetention();
    stopNameSync();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch(async (err: unknown) => {
  logger.fatal({ err }, "startup_failed");
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
