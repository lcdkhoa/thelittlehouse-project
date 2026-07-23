import "server-only";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { TenantContext } from "./context";

const ROOT_FALLBACK: TenantContext = { tenantId: "root", scope: "tenant", datasourceKey: "shared" };

/**
 * normalizeHost: lowercase, trim, strip a trailing `:<port>` suffix.
 */
function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/:\d+$/, "");
}

/**
 * resolveTenantByHost: pure(-ish) resolver — normalizes `host` and delegates
 * to the injected `lookup` to find the owning tenant. Falls back to the
 * `root` tenant (shared datasource) for a null/empty host or one `lookup`
 * doesn't recognize. `scope` is always `"tenant"` here; platform scope is
 * set elsewhere, not by host resolution.
 */
export async function resolveTenantByHost(
  host: string | null | undefined,
  lookup: (hostname: string) => Promise<{ tenantId: string; datasourceKey: string } | null>
): Promise<TenantContext> {
  if (!host) return ROOT_FALLBACK;

  const hostname = normalizeHost(host);
  if (!hostname) return ROOT_FALLBACK;

  const found = await lookup(hostname);
  if (!found) return ROOT_FALLBACK;

  return { tenantId: found.tenantId, scope: "tenant", datasourceKey: found.datasourceKey };
}

type CacheEntry = { value: { tenantId: string; datasourceKey: string } | null; expiresAt: number };

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, CacheEntry>();

async function cachedDbLookup(
  hostname: string
): Promise<{ tenantId: string; datasourceKey: string } | null> {
  const cached = cache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const row = await prisma.tenantDomain.findUnique({
    where: { hostname },
    select: { tenantId: true, tenant: { select: { datasourceKey: true } } },
  });
  const value = row ? { tenantId: row.tenantId, datasourceKey: row.tenant.datasourceKey } : null;

  cache.set(hostname, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/**
 * getRequestTenant: resolves the current request's tenant from the Host
 * header (`x-forwarded-host` preferred, falling back to `host`) against the
 * `TenantDomain` table, via a 60s in-memory cache keyed by hostname. Uses the
 * RAW `prisma` client (not the tenant-scoped one) — `TenantDomain` is a
 * global model and resolving the tenant must not itself be tenant-filtered.
 */
export async function getRequestTenant(): Promise<TenantContext> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return resolveTenantByHost(host, cachedDbLookup);
}
