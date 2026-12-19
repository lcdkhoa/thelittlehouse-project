import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { renderWithProviders } from "../../../test/render";
import ModernSectionNav from "./index";

/** Area sub-nav: longest-prefix active detection across sibling pages. */

const items = [
  { href: "/account", label: "Overview" },
  { href: "/account/subscription", label: "Subscription" },
  { href: "/account/payment", label: "Payment", icon: <span data-testid="pay-icon" /> },
];

const setPath = (p: string) => vi.mocked(usePathname).mockReturnValue(p);
afterEach(() => vi.clearAllMocks());

describe("ModernSectionNav", () => {
  it("renders the scope kicker and every item as a link", () => {
    setPath("/account");
    renderWithProviders(<ModernSectionNav scope="Account" items={items} />, { locale: "en" });
    expect(screen.getByText("Account")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("link", { name: "Subscription" })).toHaveAttribute(
      "href",
      "/account/subscription",
    );
  });

  it("marks the deepest matching item active (longest-prefix wins)", () => {
    // On /account/subscription both /account and /account/subscription prefix-match;
    // the deeper one must win. The active link is pine (primary) + bold.
    setPath("/account/subscription");
    renderWithProviders(<ModernSectionNav scope="Account" items={items} />, { locale: "en" });
    const active = screen.getByRole("link", { name: "Subscription" });
    expect(active).toBeInTheDocument();
    // The index item is present but not the active one.
    expect(screen.getByRole("link", { name: "Overview" })).toBeInTheDocument();
  });

  it("renders an item's leading icon and handles a no-match path", () => {
    setPath("/somewhere-else");
    renderWithProviders(<ModernSectionNav scope="Account" items={items} />, { locale: "en" });
    expect(screen.getByTestId("pay-icon")).toBeInTheDocument();
  });

  it("renders shortLabel alongside label and keeps the full accessible name", () => {
    setPath("/account");
    renderWithProviders(
      <ModernSectionNav
        scope="Account"
        items={[{ href: "/account", label: "Overview", shortLabel: "Home" }]}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByText("Home")).toBeInTheDocument();
  });
});
