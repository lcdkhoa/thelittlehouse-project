import type { InstrumentationOnRequestError } from "next/dist/server/instrumentation/types";
import { checkEnv, formatEnvReport } from "@/lib/env-requirements";

/**
 * Next runs this once when the server process starts (`register()` — Next 16,
 * `node_modules/next/dist/server/lib/router-utils/instrumentation-globals.external.js:51-68`;
 * skipped during `next build`).
 *
 * Its only job: print what the running container is missing, so a configuration
 * gap shows up in `docker compose logs` at boot instead of in a customer's face
 * at the pay button (D-401).
 *
 * It deliberately does NOT throw. A hard failure here would refuse to start the
 * whole site over, say, an absent CRON_SECRET — trading a broken feature for a
 * total outage. The blocking gate belongs in `deploy/deploy.sh`, which can stop
 * a rollout while the previous container keeps serving.
 */
export async function register(): Promise<void> {
  // Edge and node runtimes see different environments; only the node server
  // holds the real one.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { installAccessLog } = await import("@/lib/observability/access-log");
  installAccessLog();

  const result = checkEnv();

  if (result.ok) {
    console.info("[env-check] Cấu hình đầy đủ.");
    return;
  }

  const report = formatEnvReport(result);
  const header =
    result.missingCritical.length > 0 || result.clientGaps.length > 0
      ? `[env-check] THIẾU CẤU HÌNH NGHIÊM TRỌNG (${result.missingCritical.length + result.clientGaps.length}):`
      : `[env-check] Thiếu cấu hình không nghiêm trọng (${result.missing.length}):`;

  if (result.missingCritical.length > 0 || result.clientGaps.length > 0) {
    console.error(`${header}\n${report}`);
  } else {
    console.warn(`${header}\n${report}`);
  }
}

/**
 * Next 16 instrumentation hook for server/render errors
 * (node_modules/next/dist/server/instrumentation/types.d.ts:8-12).
 */
export const onRequestError: InstrumentationOnRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/lib/observability");
  const { redactUrl } = await import("@/lib/observability/redact");
  const { requestMeta } = await import("@/lib/observability/request-meta");

  const ray = request.headers["cf-ray"];
  const requestId = typeof ray === "string" ? ray : Array.isArray(ray) ? ray[0] : undefined;
  reportError(err, {
    source: "render",
    method: request.method,
    route: `${request.method} ${context.routePath}`,
    status: 500,
    fields: {
      path: redactUrl(request.path),
      routeType: context.routeType,
      ...requestMeta(request.headers),
    },
    ...(requestId ? { requestId } : {}),
  });
};
