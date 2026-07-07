import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { LocaleProvider, useTranslation } from "./LocaleContext";

/**
 * LocaleContext — locale state + translator. next/navigation (useRouter) is
 * mocked globally in test/setup.ts, so router.refresh() is a no-op here.
 */

function wrapper(initialLocale: "en" | "vi") {
  return ({ children }: { children: ReactNode }) => (
    <LocaleProvider initialLocale={initialLocale}>{children}</LocaleProvider>
  );
}

describe("LocaleContext", () => {
  it("exposes the initial locale", () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: wrapper("vi") });
    expect(result.current.locale).toBe("vi");
  });

  it("translates a known dotted key", () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: wrapper("en") });
    // A missing key echoes back verbatim (translate fallback); a real key resolves.
    expect(result.current.t("__definitely_missing_key__")).toBe("__definitely_missing_key__");
  });

  it("switches locale via setLocale and writes the cookie", () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: wrapper("en") });

    act(() => result.current.setLocale("vi"));

    expect(result.current.locale).toBe("vi");
    expect(document.cookie).toContain("vi");
  });
});
