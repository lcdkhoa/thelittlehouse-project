import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { siteBaseUrl } from "./site-url";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV };
  delete process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.VERCEL_URL;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("siteBaseUrl", () => {
  it("prefers NEXT_PUBLIC_APP_URL when set", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://app.ngoinhanho.com.vn";
    process.env.VERCEL_URL = "vercel.preview.app";

    expect(siteBaseUrl()).toBe("https://app.ngoinhanho.com.vn");
  });

  it("falls back to VERCEL_URL with https:// when NEXT_PUBLIC_APP_URL is unset", () => {
    process.env.VERCEL_URL = "preview.ngoinhanho.com.vn";

    expect(siteBaseUrl()).toBe("https://preview.ngoinhanho.com.vn");
  });

  it("falls back to default http://thelittlehouse.lcdkhoa.com when both are unset", () => {
    expect(siteBaseUrl()).toBe("http://thelittlehouse.lcdkhoa.com");
  });
});
