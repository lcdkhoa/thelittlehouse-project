import { describe, expect, it } from "vitest";
import { cssUrl } from "./css-url";

/**
 * D-460 H2: a stored cover/bg URL reached CSS as `url(${value})` unquoted, so a
 * value like `https://x.test/a.png);position:fixed;inset:0` closed the `url(`
 * and injected declarations into a public card. `cssUrl` must always return a
 * single quoted, http(s)-only url token — or null.
 */
describe("cssUrl", () => {
  it("wraps a plain https URL in a quoted url()", () => {
    expect(cssUrl("https://a.b/c.png")).toBe('url("https://a.b/c.png")');
  });

  it("escapes backslashes first, then double quotes", () => {
    expect(cssUrl('https://a.b/x"y\\z')).toBe('url("https://a.b/x\\"y\\\\z")');
  });

  it("keeps an injected declaration payload inside the quotes", () => {
    expect(cssUrl("https://a.b/a.png);position:fixed")).toBe(
      'url("https://a.b/a.png);position:fixed")',
    );
  });

  it.each(["\n", "\r", "\f"])("strips %j before validating", (ch) => {
    expect(cssUrl(`https://a.b/a${ch}.png`)).toBe('url("https://a.b/a.png")');
  });

  it.each(["javascript:x", "data:image/png;base64,AA", "/rel.png", "", null, undefined, 42])(
    "returns null for %j",
    (value) => {
      expect(cssUrl(value)).toBeNull();
    },
  );

  it("never returns an unquoted url(", () => {
    for (const value of ["https://a.b/c.png", 'https://a.b/x"y', "http://a.b/a.png?x=1&y=2"]) {
      const out = cssUrl(value);
      expect(out).not.toBeNull();
      expect(out?.startsWith('url("')).toBe(true);
    }
  });
});
