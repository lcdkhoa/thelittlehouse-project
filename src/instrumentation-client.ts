import { config } from "zod/v4/core";

/**
 * Disable zod JIT compilation on the client to satisfy strict CSP (no eval).
 * Next 16 runs this before any client code; see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation-client.md
 * Server-side zod keeps JIT (do not touch server code).
 * Config is stored on globalThis.__zod_globalConfig, shared with classic `z` from "zod".
 */
config({ jitless: true });
