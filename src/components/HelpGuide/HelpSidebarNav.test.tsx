import { describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  { slug: "getStarted", title: { en: "Getting started", vi: "Bắt đầu" }, description: { en: "d", vi: "d" }, status: "ready" },
  { slug: "quiz", title: { en: "Quizzes", vi: "Quiz" }, description: { en: "d", vi: "d" }, status: "ready" },
];

const t = (key: string) => key;

describe("<HelpSidebarNav />", () => {
  it("renders one link per group, pointing at its route", () => {
    renderWithProviders(<HelpSidebarNav groups={groups} locale="en" t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/help/getStarted");
    expect(links[1]).toHaveAttribute("href", "/help/quiz");
  });

  it("labels each link with the group's resolved title", () => {
    renderWithProviders(<HelpSidebarNav groups={groups} locale="vi" t={t} />);
    expect(screen.getByRole("link", { name: "Bắt đầu" })).toBeInTheDocument();
  });

  it("marks the current route's link as active via aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpSidebarNav groups={groups} locale="en" t={t} />);
    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Getting started" })).not.toHaveAttribute("aria-current");
  });
});
