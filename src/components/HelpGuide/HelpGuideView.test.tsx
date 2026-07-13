import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGuideView from "./HelpGuideView";
import { HELP_GUIDE } from "@/configs/help-guide";

describe("<HelpGuideView />", () => {
  it("renders a section per group and a nav link per group", () => {
    const { container } = renderWithProviders(<HelpGuideView />, { locale: "vi" });
    expect(container.querySelectorAll("section")).toHaveLength(HELP_GUIDE.length);
    expect(screen.getAllByRole("link").length).toBeGreaterThanOrEqual(HELP_GUIDE.length);
  });

  it("renders real translated copy for the first group's title in vi", () => {
    renderWithProviders(<HelpGuideView />, { locale: "vi" });
    expect(screen.getAllByText("Bắt đầu").length).toBeGreaterThan(0);
  });

  it("renders real translated copy for the first group's title in en", () => {
    renderWithProviders(<HelpGuideView />, { locale: "en" });
    expect(screen.getAllByText("Getting started").length).toBeGreaterThan(0);
  });
});
