import { beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE } from "@/i18n/config";
import { getLocale, getRequestLocale, getRequestT, getT } from "@/i18n/server";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

describe("i18n/server", () => {
  beforeEach(() => {
    vi.mocked(cookies).mockReset();
  });

  it("getLocale reads a valid locale cookie", async () => {
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) => (name === LOCALE_COOKIE ? { value: "en" } : undefined),
    } as never);
    await expect(getLocale()).resolves.toBe("en");
  });

  it("getLocale falls back when the cookie is missing or invalid", async () => {
    vi.mocked(cookies).mockResolvedValue({ get: () => undefined } as never);
    await expect(getLocale()).resolves.toBe(DEFAULT_LOCALE);

    vi.mocked(cookies).mockResolvedValue({
      get: () => ({ value: "not-a-locale" }),
    } as never);
    await expect(getLocale()).resolves.toBe(DEFAULT_LOCALE);
  });

  it("getLocale returns DEFAULT_LOCALE when cookies() throws (no request context)", async () => {
    vi.mocked(cookies).mockRejectedValue(new Error("Dynamic server usage"));
    await expect(getLocale()).resolves.toBe(DEFAULT_LOCALE);
  });

  it("getT returns a translator for the resolved locale", async () => {
    vi.mocked(cookies).mockResolvedValue({
      get: () => ({ value: "en" }),
    } as never);
    const t = await getT();
    expect(typeof t).toBe("function");
    expect(t("teach.title")).toBeTruthy();
  });

  it("getRequestLocale reads the locale cookie from a NextRequest", () => {
    const req = new NextRequest("http://localhost/", {
      headers: { cookie: `${LOCALE_COOKIE}=en` },
    });
    expect(getRequestLocale(req)).toBe("en");
  });

  it("getRequestLocale falls back for missing or invalid request cookies", () => {
    const empty = new NextRequest("http://localhost/");
    expect(getRequestLocale(empty)).toBe(DEFAULT_LOCALE);

    const bad = new NextRequest("http://localhost/", {
      headers: { cookie: `${LOCALE_COOKIE}=xx` },
    });
    expect(getRequestLocale(bad)).toBe(DEFAULT_LOCALE);
  });

  it("getRequestT returns a translator for the request locale", () => {
    const req = new NextRequest("http://localhost/", {
      headers: { cookie: `${LOCALE_COOKIE}=vi` },
    });
    const t = getRequestT(req);
    expect(typeof t).toBe("function");
    expect(t("teach.title")).toBeTruthy();
  });
});
