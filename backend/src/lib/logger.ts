import pino from "pino";
import { env } from "../config/env.js";

export const logger = pino({
  level: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : env.isProd ? "info" : "debug"),
  base: { service: "hybris-backend" },
  redact: {
    paths: [
      "password",
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.passwordHash",
      "*.totpSecretEnc",
      "*.totpPendingEnc",
      "*.csrfToken",
      "*.secret",
      "*.code",
      "headers.cookie",
      "headers.authorization",
      "headers['x-hybris-signature']",
      "headers['x-csrf-token']",
    ],
    censor: "[redacted]",
  },
});
