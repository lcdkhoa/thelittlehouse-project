import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/**
 * Database connection adapter.
 *
 * Exposes a single, shared PrismaClient instance. Prisma is the abstraction
 * layer that keeps the rest of the app database-agnostic — switching engines is
 * a schema `provider` + driver-adapter change, not an application change.
 *
 * Prisma 7 supplies the connection at runtime through a driver adapter
 * (`@prisma/adapter-pg` over the `pg` driver) rather than a URL in the schema.
 * Use the pooled connection string in production (Supabase port 6543); the CLI
 * uses the direct connection via prisma.config.ts.
 *
 * In development, Next.js hot-reload re-evaluates modules repeatedly; caching
 * the client on `globalThis` prevents exhausting the connection pool with a new
 * client per reload.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Missing DATABASE_URL environment variable.");
}

const logging = process.env.DATABASE_LOGGING === "true";

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({
    adapter,
    log: logging ? ["query", "warn", "error"] : ["warn", "error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
