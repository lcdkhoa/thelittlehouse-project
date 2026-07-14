import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpPager from "./HelpPager";
import type { HelpGroupMeta } from "@/lib/help-content";

const authoring: HelpGroupMeta = {
  slug: "authoring",
  title: { en: "Authoring", vi: "Soạn bài" },
  description: { en: "d", vi: "d" },
  status: "ready",
};
const grading: HelpGroupMeta = {
  slug: "grading",
  title: { en: "Grading", vi: "Chấm điểm" },
  description: { en: "d", vi: "d" },
  status: "ready",
};

describe("<HelpPager />", () => {
  it("links both neighbours when they exist", () => {
    renderWithProviders(<HelpPager previous={authoring} next={grading} />, { locale: "en" });

    expect(screen.getByRole("link", { name: /Authoring/ })).toHaveAttribute(
      "href",
      "/help/authoring",
    );
    expect(screen.getByRole("link", { name: /Grading/ })).toHaveAttribute("href", "/help/grading");
  });

  it("omits the previous link on the first group", () => {
    renderWithProviders(<HelpPager next={grading} />, { locale: "en" });

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Previous")).not.toBeInTheDocument();
  });

  it("renders nothing when the group has no neighbours", () => {
    const { container } = renderWithProviders(<HelpPager />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("resolves neighbour titles for the active locale", () => {
    renderWithProviders(<HelpPager previous={authoring} />, { locale: "vi" });
    expect(screen.getByRole("link", { name: /Soạn bài/ })).toBeInTheDocument();
  });
});
