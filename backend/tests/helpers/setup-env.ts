import { beforeEach, inject } from "vitest";

// Must run before any src/ module is imported: env.ts validates process.env at import time.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = inject("databaseUrl");
process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef-0123456789";
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.APP_ORIGINS = "http://localhost:3000";
process.env.TRUST_PROXY = "false";
process.env.MINECRAFT_ONLINE_MODE = "false";
process.env.PLUGIN_HMAC_SKEW_SECONDS = "30";
process.env.PLUGIN_KEYS = JSON.stringify([
  { id: "test-server", secret: "ab".repeat(32), scopes: ["link", "presence", "read"] },
  { id: "read-only", secret: "cd".repeat(32), scopes: ["read"] },
]);

beforeEach(async () => {
  const { resetAllRateLimits } = await import("../../src/lib/rateLimit.js");
  resetAllRateLimits();
});
