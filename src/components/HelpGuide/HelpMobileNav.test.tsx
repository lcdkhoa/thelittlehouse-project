import { describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  { slug: "getStarted", title: { en: "Getting started", vi: "Bắt đầu" }, description: { en: "d", vi: "d" }, status: "ready" },
  { slug: "quiz", title: { en: "Quizzes", vi: "Quiz" }, description: { en: "d", vi: "d" }, status: "ready" },
];

describe("<HelpMobileNav />", () => {
  it("renders one link per group, pointing at its route", () => {
    renderWithProviders(<HelpMobileNav groups={groups} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/help/getStarted");
  });

  it("marks the current route's chip as active via aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpMobileNav groups={groups} />, { locale: "en" });
    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
  });
});
