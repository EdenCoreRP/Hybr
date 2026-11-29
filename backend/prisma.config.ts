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
  // Migrations need a direct connection; the app itself can use a pooled DATABASE_URL (Vercel, Neon, Supabase).
  // Neon's Vercel integration provides the direct one as DATABASE_URL_UNPOOLED.
  datasource: {
    url: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
});
