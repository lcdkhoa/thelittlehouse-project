import { describe, expect, it } from "vitest";
import { z } from "zod";

// Import the instrumentation-client module to trigger its side-effect (z.config({ jitless: true }))
import "./instrumentation-client";

/**
 * Importing this module must set zod to jitless mode before any schema is constructed.
 * The test verifies the config sticks and normal parsing still works.
 */
describe("instrumentation-client (D-457 Z1)", () => {
  it("sets zod jitless to true", () => {
    // The module side-effect runs on import; config is global.
    expect(z.config().jitless).toBe(true);
  });

  it("still parses schemas correctly", () => {
    const schema = z.object({ a: z.string() });
    const result = schema.safeParse({ a: "x" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.a).toBe("x");
  });
});
