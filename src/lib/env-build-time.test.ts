import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLIENT_BUILD_TIME_ENV, CLIENT_VARS_THAT_BREAK_A_FEATURE } from "./env-build-time";

/**
 * Invariants that keep the build-time snapshot honest. The values themselves
 * are frozen by the bundler and differ per build, so only the SHAPE is testable
 * here — the runtime-vs-build comparison lives in `env-requirements.test.ts`.
 */
describe("CLIENT_BUILD_TIME_ENV", () => {
  it("only holds NEXT_PUBLIC_ keys", () => {
    // A server secret listed here would be read straight into the client
    // bundle. That is the one mistake this file must never make.
    for (const key of Object.keys(CLIENT_BUILD_TIME_ENV)) {
      expect(key.startsWith("NEXT_PUBLIC_")).toBe(true);
    }
  });

  it("covers every var flagged as feature-breaking", () => {
    // A name in the flag list but absent from the snapshot would be compared
    // against `undefined` forever — a gate that can never go green.
    for (const name of CLIENT_VARS_THAT_BREAK_A_FEATURE) {
      expect(Object.keys(CLIENT_BUILD_TIME_ENV)).toContain(name);
    }
  });

  it("reads each var as a static literal, not through a computed key", () => {
    // `process.env[name]` is NOT inlined by the bundler; only
    // `process.env.NEXT_PUBLIC_X` is. A computed key would leave every value
    // undefined in the browser AND make this whole check meaningless, so the
    // source itself is the thing under test.
    const source = readFileSync(
      fileURLToPath(new URL("./env-build-time.ts", import.meta.url)),
      "utf8",
    );

    expect(source).not.toMatch(/process\.env\[/);
    for (const key of Object.keys(CLIENT_BUILD_TIME_ENV)) {
      expect(source).toContain(`process.env.${key}`);
    }
  });
});
