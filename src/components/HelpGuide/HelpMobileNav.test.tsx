import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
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

describe("<HelpMobileNav />", () => {
  it("keeps the nav closed until the trigger is pressed", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpMobileNav teacherCategories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    expect(screen.queryByRole("link", { name: "Getting started" })).not.toBeInTheDocument();
  });

  it("opens the drawer with the full nav list", async () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpMobileNav teacherCategories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    await userEvent.click(screen.getByRole("button", { name: "Guide sections", hidden: true }));

    expect(screen.getByRole("link", { name: "Getting started" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
    expect(screen.getByText("Start here")).toBeInTheDocument();
  });

  it("gives the drawer an accessible name", async () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpMobileNav teacherCategories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    await userEvent.click(screen.getByRole("button", { name: "Guide sections", hidden: true }));

    expect(screen.getByRole("dialog", { name: "Guide sections" })).toBeInTheDocument();
  });
});
