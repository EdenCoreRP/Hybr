import { defineConfig } from "prisma/config";

// Prisma 7 does not load .env on its own.
try {
  process.loadEnvFile("../.env");
} catch {
  // Environment provided by the shell / container.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
