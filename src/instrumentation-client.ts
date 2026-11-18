import { z } from "zod";

/**
 * Disable zod JIT compilation on the client to satisfy strict CSP (no eval).
 * Next 16 runs this before any client code; see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation-client.md
 * Server-side zod keeps JIT (do not touch server code).
 */
z.config({ jitless: true });
