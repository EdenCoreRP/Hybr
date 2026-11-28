import { z } from "zod";
import { PLUGIN_SCOPES } from "@hybris/shared";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const days = (fallback: number) => z.coerce.number().int().min(1).max(3650).default(fallback);

const pluginKeySchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{3,32}$/, "id: 3-32 chars a-z 0-9 _ -"),
  secret: z.string().regex(/^[0-9a-fA-F]{64,128}$/, "secret: 32-64 random bytes, hex encoded"),
  scopes: z.array(z.enum(PLUGIN_SCOPES)).min(1),
});
export type PluginKey = z.infer<typeof pluginKeySchema>;

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "postgresql:// connection string"),
  APP_ORIGINS: z.string().default("http://localhost:3000"),
  TRUST_PROXY: z.string().default("loopback"),
  SESSION_SECRET: z.string().min(32, "at least 32 characters"),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(43_200),
  SESSION_IDLE_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(7_200),
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "32 random bytes, base64 encoded"),
  PLUGIN_KEYS: z.string().default("[]"),
  PLUGIN_HMAC_SKEW_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  MINECRAFT_ONLINE_MODE: bool.default(true),
  LINK_CODE_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(300),
  IP_RETENTION_DAYS: days(30),
  LOGIN_ATTEMPT_RETENTION_DAYS: days(90),
  MOJANG_API_BASE: z.url().default("https://api.mojang.com"),
  MINECRAFT_SERVICES_BASE: z.url().default("https://api.minecraftservices.com"),
  MOJANG_SESSION_BASE: z.url().default("https://sessionserver.mojang.com"),
});

export type Env = z.infer<typeof schema> & {
  appOrigins: string[];
  trustProxy: boolean | number | string;
  pluginKeys: PluginKey[];
  isProd: boolean;
};

function parseTrustProxy(raw: string): boolean | number | string {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

function loadEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join("\n")}`);
  }
  const e = parsed.data;

  let pluginKeys: PluginKey[];
  try {
    pluginKeys = z.array(pluginKeySchema).parse(JSON.parse(e.PLUGIN_KEYS));
  } catch (err) {
    throw new Error(`Invalid PLUGIN_KEYS: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (new Set(pluginKeys.map((k) => k.id)).size !== pluginKeys.length) {
    throw new Error("Invalid PLUGIN_KEYS: duplicate key id");
  }

  const appOrigins = e.APP_ORIGINS.split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const isProd = e.NODE_ENV === "production";

  if (isProd) {
    const insecure = appOrigins.filter((o) => !o.startsWith("https://"));
    if (insecure.length > 0) throw new Error(`APP_ORIGINS must be https in production: ${insecure.join(", ")}`);
    if (/change.?me/i.test(e.SESSION_SECRET)) throw new Error("SESSION_SECRET still has the example value");
  }

  return { ...e, appOrigins, trustProxy: parseTrustProxy(e.TRUST_PROXY), pluginKeys, isProd };
}

export const env: Env = loadEnv(process.env);
