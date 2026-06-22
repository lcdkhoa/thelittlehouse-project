import { config as loadEnv } from "dotenv";
import { defineConfig, env } from "prisma/config";

// Next.js loads .env.local automatically at runtime, but Prisma CLI commands
// (migrate, db seed, studio) run outside Next, so load it explicitly here.
loadEnv({ path: ".env.local" });
loadEnv(); // fall back to .env for any unset values

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Used by the CLI for migrations. Point this at a direct connection
    // (Supabase port 5432) in production; the runtime app can use a pooled URL.
    url: env("DIRECT_URL"),
  },
});
