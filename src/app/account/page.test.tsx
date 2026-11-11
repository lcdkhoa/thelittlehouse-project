import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountProfilePage from "./page";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirect(url),
}));

vi.mock("@/components/Auth/ProfileSection", () => ({
  default: () => <div data-testid="profile" />,
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/lib/page-metadata", () => ({
  pageTitleFromKey: vi.fn(() => ({ title: "Account" })),
}));

beforeEach(() => {
  redirect.mockClear();
});

const renderPage = (tab?: string) =>
  AccountProfilePage({ searchParams: Promise.resolve(tab ? { tab } : {}) });

describe("AccountProfilePage — legacy ?tab= redirects", () => {
  it("redirects ?tab=security to /account/security", async () => {
    await expect(renderPage("security")).rejects.toThrow("REDIRECT:/account/security");
    expect(redirect).toHaveBeenCalledWith("/account/security");
  });

  it("still redirects ?tab=payment to /account/subscription", async () => {
    await expect(renderPage("payment")).rejects.toThrow("REDIRECT:/account/subscription");
    expect(redirect).toHaveBeenCalledWith("/account/subscription");
  });
});
