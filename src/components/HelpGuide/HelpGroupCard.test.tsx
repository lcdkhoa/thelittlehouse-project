import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";

const readyGroup: HelpGroupMeta = {
  slug: "getStarted",
  title: { en: "Getting started", vi: "Bắt đầu" },
  description: { en: "Open your first course.", vi: "Mở khóa học đầu tiên." },
  status: "ready",
};

const stubGroup: HelpGroupMeta = {
  ...readyGroup,
  slug: "backup",
  status: "comingSoon",
};

describe("<HelpGroupCard />", () => {
  it("links to the group's route and shows its resolved title/description", () => {
    renderWithProviders(<HelpGroupCard group={readyGroup} />, { locale: "en" });
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/help/getStarted");
    expect(screen.getByText("Getting started")).toBeInTheDocument();
    expect(screen.getByText("Open your first course.")).toBeInTheDocument();
  });

  it("shows a coming-soon chip only for comingSoon groups", () => {
    renderWithProviders(<HelpGroupCard group={stubGroup} />, { locale: "en" });
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
  });

  it("does not show the coming-soon chip for ready groups", () => {
    renderWithProviders(<HelpGroupCard group={readyGroup} />, { locale: "en" });
    expect(screen.queryByText("Coming soon")).not.toBeInTheDocument();
  });
});
