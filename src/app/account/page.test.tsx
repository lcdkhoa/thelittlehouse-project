import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountProfilePage from "./page";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirect(url),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "u1" })),
}));

vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ flags: { billing: true } })),
}));

vi.mock("@/lib/account-ticket", () => ({
  getAccountTicketData: vi.fn(async () => ({
    role: "teacher",
    billing: true,
    planKey: "premium",
  })),
}));

vi.mock("./components/ProfileTicket", () => ({
  default: () => <div data-testid="profile-ticket" />,
}));

vi.mock("./components/ProfileDetails", () => ({
  default: () => <div data-testid="profile-details" />,
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/lib/page-metadata", () => ({
  pageTitleFromKey: vi.fn(() => ({ title: "Account" })),
}));

import { getCurrentUser } from "@/lib/auth";

beforeEach(() => {
  redirect.mockClear();
  vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1" } as unknown as Awaited<
    ReturnType<typeof getCurrentUser>
  >);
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

  it("redirects unauthenticated visitor to /login", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
    await expect(renderPage()).rejects.toThrow("REDIRECT:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("renders ProfileTicket and ProfileDetails when authenticated", async () => {
    const page = await renderPage();
    expect(page).toBeTruthy();
  });
});
