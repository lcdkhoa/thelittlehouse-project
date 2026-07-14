import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpTierBadge from "./HelpTierBadge";

describe("<HelpTierBadge />", () => {
  it("renders the translated premium label", () => {
    renderWithProviders(<HelpTierBadge tier="premium" />, { locale: "en" });
    expect(screen.getByText("Premium+")).toBeInTheDocument();
  });

  it("renders the translated ultra label", () => {
    renderWithProviders(<HelpTierBadge tier="ultra" />, { locale: "en" });
    expect(screen.getByText("Ultra")).toBeInTheDocument();
  });

  // The badge is used inline inside MDX prose (e.g. "Autosave <TierBadge/> …"),
  // which the `p` component renders as a <p>. A <div> there is invalid HTML and
  // triggers a hydration error, so the badge's root must be phrasing content.
  it("renders as an inline <span>, valid inside a <p>", () => {
    const { container } = renderWithProviders(<HelpTierBadge tier="premium" />, { locale: "en" });
    const root = container.querySelector(".MuiChip-root");
    expect(root?.tagName).toBe("SPAN");
    expect(container.querySelector("div.MuiChip-root")).toBeNull();
  });
});
