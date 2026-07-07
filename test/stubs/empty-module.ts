/**
 * Stub for the `server-only` / `client-only` import guards under test.
 *
 * These packages export nothing at runtime — they exist to make the bundler
 * throw if a server module is pulled into a client bundle (and vice-versa).
 * Vitest has no such bundler boundary, so we alias them here to a harmless
 * empty module (see vitest.config.ts → resolve.alias).
 */
export {};
