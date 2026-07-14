import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpNavList from "./HelpNavList";
import type { HelpNavCategory } from "@/lib/help-content";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

const categories: HelpNavCategory[] = [
  {
    id: "start",
    groups: [
      {
        slug: "getStarted",
        title: { en: "Getting started", vi: "Bắt đầu" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: { en: [{ id: "first-course", text: "Your first course" }], vi: [] },
      },
    ],
  },
  {
    id: "teach",
    groups: [
      {
        slug: "quiz",
        title: { en: "Quizzes", vi: "Quiz" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: {
          en: [
            { id: "add-questions", text: "Add questions" },
            { id: "question-bank", text: "Shared question bank" },
          ],
          vi: [],
        },
      },
    ],
  },
];

describe("<HelpNavList />", () => {
  it("labels each category from i18n", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByText("Start here")).toBeInTheDocument();
    expect(screen.getByText("Teaching")).toBeInTheDocument();
  });

  it("expands the active group's sections and collapses the others", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByRole("link", { name: "Add questions" })).toHaveAttribute(
      "href",
      "/help/quiz#add-questions",
    );
    expect(screen.queryByRole("link", { name: "Your first course" })).not.toBeInTheDocument();
  });

  it("marks the active group's link with aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Getting started" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("lets the reader expand a non-active group by hand", async () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    await userEvent.click(screen.getByRole("button", { name: "Getting started" }));

    expect(screen.getByRole("link", { name: "Your first course" })).toBeInTheDocument();
  });

  it("resolves group titles for the active locale", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "vi" });

    expect(screen.getByRole("link", { name: "Bắt đầu" })).toBeInTheDocument();
  });
});
