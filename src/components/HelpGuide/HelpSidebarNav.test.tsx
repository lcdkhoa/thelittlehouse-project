import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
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
        sections: { en: [], vi: [] },
      },
    ],
  },
];

describe("<HelpSidebarNav />", () => {
  it("renders the nav list inside a labelled landmark", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpSidebarNav teacherCategories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    expect(screen.getByRole("navigation", { name: "Guide sections" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Getting started" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
  });
});
