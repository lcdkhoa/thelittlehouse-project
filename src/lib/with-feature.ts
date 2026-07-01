import "server-only";
import type { NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireFeature } from "@/lib/entitlements";

/**
 * Higher-order guard for route handlers: runs `requireFeature` before the handler
 * and funnels any thrown error (the gate's FEATURE_LOCKED, or the handler's own)
 * through `handleApiError`. Makes a static boolean gate part of the route's
 * signature instead of a line buried in the body:
 *
 *   export const POST = withFeature(FEATURES.X, async (req, { params }) => { … });
 *
 * Only for static boolean gates. Quota gates (`requireWithin`, which needs a
 * runtime count) stay inline in the handler.
 */
export function withFeature<Ctx>(
  featureKey: string,
  handler: (req: NextRequest, ctx: Ctx) => Promise<Response>,
): (req: NextRequest, ctx: Ctx) => Promise<Response> {
  return async (req, ctx) => {
    try {
      await requireFeature(req, featureKey);
      return await handler(req, ctx);
    } catch (error) {
      return handleApiError(error, `${req.method} ${new URL(req.url).pathname}`);
    }
  };
}
