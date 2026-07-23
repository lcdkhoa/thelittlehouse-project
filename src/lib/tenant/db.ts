import "server-only";
import { prisma } from "@/lib/prisma";
import { tenantExtension } from "./prisma-extension";

/**
 * getTenantDb: singleton tenant-scoped Prisma client, built by extending the
 * shared `prisma` client with `tenantExtension`. Cached on `globalThis` for
 * the same reason as `src/lib/prisma.ts` — Next.js dev hot-reload
 * re-evaluates modules repeatedly, so caching avoids rebuilding the extended
 * client (and re-registering its query hooks) on every reload.
 */
const g = globalThis as unknown as { tenantDb?: ReturnType<typeof build> };

function build() {
  return prisma.$extends(tenantExtension);
}

export function getTenantDb() {
  return (g.tenantDb ??= build());
}
