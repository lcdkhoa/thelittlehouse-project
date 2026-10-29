import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../../../../test/render";
import ClassroomTabs from "./ClassroomTabs";

const mockedPath = vi.mocked(usePathname);

const searchRef = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    usePathname: vi.fn(() => "/"),
    useSearchParams: () => searchRef.current,
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      refresh: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

beforeEach(() => {
  mockedPath.mockReturnValue("/teach/classroom/c1");
  searchRef.current = new URLSearchParams();
});

describe("ClassroomTabs", () => {
  it("highlights the longest matching prefix so overview does not stay active on child tabs", () => {
    mockedPath.mockReturnValue("/teach/classroom/c1/lessons/l9");
    renderWithProviders(<ClassroomTabs courseId="c1" pendingCount={4} />, { locale: "en" });

    expect(screen.getByRole("link", { name: /Lessons/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/lessons",
    );
    expect(screen.getByRole("link", { name: /Overview/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1",
    );
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("hides the pending badge when count is 0", () => {
    mockedPath.mockReturnValue("/teach/classroom/c1");
    renderWithProviders(<ClassroomTabs courseId="c1" pendingCount={0} />, { locale: "en" });
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("links students and gradebook tabs", () => {
    mockedPath.mockReturnValue("/teach/classroom/c1/gradebook");
    renderWithProviders(<ClassroomTabs courseId="c1" pendingCount={0} />, { locale: "en" });
    expect(screen.getByRole("link", { name: /Students/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/students",
    );
    expect(screen.getByRole("link", { name: /Gradebook/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/gradebook",
    );
  });

  it("preserves ?class= on every tab link", () => {
    mockedPath.mockReturnValue("/teach/classroom/c1/students");
    searchRef.current = new URLSearchParams("class=cls-m");
    renderWithProviders(<ClassroomTabs courseId="c1" pendingCount={0} />, { locale: "en" });
    expect(screen.getByRole("link", { name: /Overview/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1?class=cls-m",
    );
    expect(screen.getByRole("link", { name: /Gradebook/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/gradebook?class=cls-m",
    );
  });

  it("links the class schedule tab and keeps ?class=", () => {
    mockedPath.mockReturnValue("/teach/classroom/c1/schedule");
    searchRef.current = new URLSearchParams("class=clsA");
    renderWithProviders(<ClassroomTabs courseId="c1" pendingCount={0} />, { locale: "en" });
    expect(screen.getByRole("link", { name: "Class schedule" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/schedule?class=clsA",
    );
  });
});
