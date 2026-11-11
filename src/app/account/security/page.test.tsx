import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AccountSecurityPage from "./page";

const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUser(),
}));

const count = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: { account: { count: (...args: unknown[]) => count(...args) } },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/lib/page-metadata", () => ({
  pageTitleFromKey: vi.fn(() => ({ title: "Security" })),
}));

vi.mock("@/components/Auth/ChangePasswordSection", () => ({
  default: ({ hasPassword }: { hasPassword?: boolean }) => (
    <div data-testid="pw" data-has={String(hasPassword)} />
  ),
}));

vi.mock("@/components/Auth/DevicesSection", () => ({
  default: () => <div data-testid="devices" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AccountSecurityPage", () => {
  it("passes hasPassword=true when the user has a credential account", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    count.mockResolvedValue(1);

    renderWithProviders(await AccountSecurityPage());

    expect(screen.getByTestId("pw")).toHaveAttribute("data-has", "true");
    expect(count).toHaveBeenCalledWith({
      where: { userId: "u1", providerId: "credential" },
    });
  });

  it("passes hasPassword=false for a Google-only account", async () => {
    getCurrentUser.mockResolvedValue({ id: "u2" });
    count.mockResolvedValue(0);

    renderWithProviders(await AccountSecurityPage());

    expect(screen.getByTestId("pw")).toHaveAttribute("data-has", "false");
  });
});
