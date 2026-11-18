// Relative imports on purpose: next.config.ts is transpiled without the `@/` alias
// (see the header comment in ./csp.ts).
import { buildContentSecurityPolicy } from "./csp";

/**
 * Response headers for every path (D-455 F8). The CSP is unchanged; HSTS has no
 * includeSubDomains or preload, because a subdomain of a brand domain may not serve HTTPS.
 * No Permissions-Policy yet: the proctoring and media features were not audited for it.
 */
export function buildSecurityHeaders(): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ];
}
