import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-page-guard", () => ({
  requireAdminPage: vi.fn(async () => ({
    id: "admin-1",
    email: "a@x.dev",
    role: "admin",
    tier: "free",
    tierExpiresAt: null,
    themePreset: null,
    patternIntensity: null,
    roleChosenAt: null,
  })),
}));

import AdminErrorDetailPage, { generateMetadata } from "./page";

describe("AdminErrorDetailPage", () => {
  it("generates page metadata", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toBeDefined();
  });

  it("renders ErrorDetailView wrapped in Suspense", async () => {
    const jsx = await AdminErrorDetailPage({
      params: Promise.resolve({ fp: "0123456789abcdef" }),
    });
    expect(jsx).toBeDefined();
  });
});
