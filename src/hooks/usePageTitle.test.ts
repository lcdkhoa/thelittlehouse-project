import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePageTitle } from "./usePageTitle";
import { SITE_TITLE } from "@/configs/constants";

/**
 * usePageTitle — sets document.title to SITE_TITLE on the "shell" routes. The
 * global next/navigation mock (test/setup.ts) makes usePathname() return "/",
 * which is HOME, so the effect fires.
 */

describe("usePageTitle", () => {
  it("sets the document title to SITE_TITLE on the home route", () => {
    document.title = "stale";
    renderHook(() => usePageTitle());
    expect(document.title).toBe(SITE_TITLE);
  });
});
