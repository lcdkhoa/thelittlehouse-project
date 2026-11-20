import { describe, expect, it } from "vitest";
import { isHttpUrl } from "./http-url";

describe("isHttpUrl", () => {
  it("accepts http and https, whatever the case", () => {
    expect(isHttpUrl("https://a.b")).toBe(true);
    expect(isHttpUrl("http://a.b")).toBe(true);
    expect(isHttpUrl("HTTPS://A.B")).toBe(true);
  });

  it("rejects every other scheme and text that is not a URL", () => {
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("data:text/html,x")).toBe(false);
    expect(isHttpUrl("/relative")).toBe(false);
    expect(isHttpUrl("not a url")).toBe(false);
  });
});
