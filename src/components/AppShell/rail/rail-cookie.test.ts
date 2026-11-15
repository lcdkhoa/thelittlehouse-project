import { describe, expect, it } from "vitest";
import { parseRailCookie, RAIL_COOKIE, serializeRailCookie } from "./rail-cookie";

describe("rail-cookie", () => {
  it("parses only 'collapsed' as collapsed, everything else as expanded", () => {
    expect(parseRailCookie("collapsed")).toBe("collapsed");
    expect(parseRailCookie("expanded")).toBe("expanded");
    expect(parseRailCookie(undefined)).toBe("expanded");
    expect(parseRailCookie("")).toBe("expanded");
    expect(parseRailCookie("COLLAPSED")).toBe("expanded");
    expect(parseRailCookie("x")).toBe("expanded");
  });

  it("serializes cookie with expected attributes", () => {
    const serialized = serializeRailCookie("collapsed");
    expect(serialized).toContain(`${RAIL_COOKIE}=collapsed`);
    expect(serialized).toContain("Path=/");
    expect(serialized).toContain("Max-Age=31536000");
    expect(serialized).toContain("SameSite=Lax");
  });
});
