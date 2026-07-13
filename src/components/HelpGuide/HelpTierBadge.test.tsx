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
});
