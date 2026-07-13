import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
import { HELP_GUIDE } from "@/configs/help-guide";

const t = (key: string) => key;

describe("<HelpSidebarNav />", () => {
  it("renders one link per group, pointing at the group's anchor id", () => {
    renderWithProviders(<HelpSidebarNav groups={HELP_GUIDE} t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(HELP_GUIDE.length);
    expect(links[0]).toHaveAttribute("href", `#${HELP_GUIDE[0].id}`);
  });

  it("labels each link with the group's translated title", () => {
    renderWithProviders(<HelpSidebarNav groups={HELP_GUIDE} t={t} />);
    expect(screen.getByRole("link", { name: new RegExp(HELP_GUIDE[0].titleKey) })).toBeInTheDocument();
  });
});
