import "server-only";
import type { NextRequest } from "next/server";
import { runWithTenant } from "./context";
import { getRequestTenant } from "./resolve";

/**
 * withTenant: HOF for API route handlers. Resolves the request's tenant from
 * Host and runs the handler inside that AsyncLocalStorage context so every
 * `getTenantDb()` query is auto-scoped. Mirrors `withFeature`. Does NOT catch
 * errors — handlers keep their own try/catch → handleApiError. Compose with
 * withFeature: `withTenant(withFeature(KEY, handler))`.
 */
export function withTenant<Ctx>(
  handler: (req: NextRequest, ctx: Ctx) => Promise<Response>,
): (req: NextRequest, ctx: Ctx) => Promise<Response> {
  return async (req, ctx) => {
    const tenant = await getRequestTenant();
    return runWithTenant(tenant, () => handler(req, ctx));
  };
}

/**
 * runRequestTenant: establishes the request's tenant context around a Server
 * Component page/layout body. Wrap the WHOLE body: the root layout resolves DB
 * before returning children and React renders children in a separate async
 * context, so context set in the layout does not reach pages — each entry
 * point wraps its own body.
 */
export async function runRequestTenant<T>(fn: () => Promise<T>): Promise<T> {
  const tenant = await getRequestTenant();
  return runWithTenant(tenant, fn);
}

const PLATFORM_CONTEXT = {
  tenantId: "platform",
  scope: "platform" as const,
  datasourceKey: "shared",
};

/**
 * runAsPlatform: runs `fn` under platform scope, where the tenant extension
 * bypasses the tenantId filter. ONLY for system endpoints with no trustworthy
 * tenant Host that legitimately act cross-tenant on unique-id-keyed rows: the
 * subscription cron and the payment IPN/webhook callbacks (D-C3).
 */
export async function runAsPlatform<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(PLATFORM_CONTEXT, fn);
}
