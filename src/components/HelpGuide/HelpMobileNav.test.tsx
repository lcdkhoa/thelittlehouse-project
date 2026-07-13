import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
import { HELP_GUIDE } from "@/configs/help-guide";

const t = (key: string) => key;

describe("<HelpMobileNav />", () => {
  it("renders one link per group, pointing at the group's anchor id", () => {
    renderWithProviders(<HelpMobileNav groups={HELP_GUIDE} t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(HELP_GUIDE.length);
    expect(links[0]).toHaveAttribute("href", `#${HELP_GUIDE[0].id}`);
  });
});
