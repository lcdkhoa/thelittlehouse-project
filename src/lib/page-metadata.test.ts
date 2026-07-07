import { describe, expect, it, vi } from "vitest";

// Stub the server i18n translator so title-from-key resolution is deterministic
// and doesn't depend on the cookie/message tables. (`server-only` is aliased.)
vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => `T:${key}`,
}));

import { pageTitleFromKey, pageTitleFromLabel } from "./page-metadata";
import { SITE_TITLE } from "@/configs/constants";

describe("pageTitleFromKey", () => {
  it("returns the translated title for the key", async () => {
    await expect(pageTitleFromKey("nav.courses")).resolves.toEqual({ title: "T:nav.courses" });
  });
});

describe("pageTitleFromLabel", () => {
  it("uses a non-empty (trimmed) label verbatim", async () => {
    await expect(pageTitleFromLabel("  My Course  ")).resolves.toEqual({ title: "My Course" });
  });

  it("falls back to the translated key when the label is blank", async () => {
    await expect(pageTitleFromLabel("   ", "nav.fallback")).resolves.toEqual({
      title: "T:nav.fallback",
    });
  });

  it("falls back to SITE_TITLE when blank and no fallback key is given", async () => {
    await expect(pageTitleFromLabel("")).resolves.toEqual({ title: SITE_TITLE });
    await expect(pageTitleFromLabel("   ")).resolves.toEqual({ title: SITE_TITLE });
  });
});
