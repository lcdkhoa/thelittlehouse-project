import { beforeEach, describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import CoursesTable from "./CoursesTable";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const row = (over = {}) => ({
  id: "c1",
  slug: "toan-10",
  title: "Toán 10",
  visibility: "PUBLIC" as const,
  ownerEmail: "owner@x.com",
  updatedAt: "2026-11-12T10:00:00.000Z",
  ...over,
});

const renderT = (courses: ReturnType<typeof row>[], props: Record<string, unknown> = {}) =>
  render(
    <ThemeProvider theme={appTheme}>
      <CoursesTable
        courses={courses}
        page={1}
        total={courses.length}
        pageSize={20}
        q=""
        {...props}
      />
    </ThemeProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CoursesTable", () => {
  it("renders a row with title, owner and a public visibility chip", () => {
    renderT([row()]);
    expect(screen.getByText("Toán 10")).toBeInTheDocument();
    expect(screen.getByText("owner@x.com")).toBeInTheDocument();
    expect(screen.getByText("teach.visibility.public")).toBeInTheDocument();
  });

  it("labels PRIVATE courses as private", () => {
    renderT([row({ id: "c2", visibility: "PRIVATE", title: "Private one" })]);
    expect(screen.getByText("teach.visibility.private")).toBeInTheDocument();
  });

  it("labels DRAFT courses as draft (not private)", () => {
    renderT([row({ id: "c3", visibility: "DRAFT", title: "Draft one" })]);
    expect(screen.getByText("teach.visibility.draft")).toBeInTheDocument();
    expect(screen.queryByText("teach.visibility.private")).not.toBeInTheDocument();
  });

  it("renders eye view link to admin course detail and menu has open and edit actions", () => {
    renderT([row()]);
    const eyeLink = screen.getByRole("link", { name: /admin.courses.viewDetail|c1/i });
    expect(eyeLink).toHaveAttribute("href", "/admin/courses/c1");

    const moreBtn = screen.getByRole("button", { name: /admin.rowActions.more/i });
    fireEvent.click(moreBtn);

    const openItem = screen.getByRole("menuitem", { name: /admin.courses.open/i });
    expect(openItem).toHaveAttribute("href", "/courses/toan-10");

    const editItem = screen.getByRole("menuitem", { name: /admin.courses.edit/i });
    expect(editItem).toHaveAttribute("href", "/teach/courses/c1");
  });

  it("navigates to course slug URL on Open and teach URL on Edit from row menu", () => {
    renderT([row({ id: "c-spec-1", slug: "khoa-hoc-mau" })]);

    const moreBtn = screen.getByRole("button", { name: /admin.rowActions.more/i });
    fireEvent.click(moreBtn);

    const openItem = screen.getByRole("menuitem", { name: /admin.courses.open/i });
    expect(openItem).toHaveAttribute("href", "/courses/khoa-hoc-mau");

    const editItem = screen.getByRole("menuitem", { name: /admin.courses.edit/i });
    expect(editItem).toHaveAttribute("href", "/teach/courses/c-spec-1");
  });

  it("navigates to admin course detail when clicking the table row", () => {
    renderT([row()]);
    const rowEl = screen.getByText("Toán 10").closest("tr");
    expect(rowEl).toBeTruthy();
    fireEvent.click(rowEl!);
    expect(push).toHaveBeenCalledWith("/admin/courses/c1");
  });

  it("shows the empty message with no courses and clear filter button when filters exist", () => {
    renderT([], { q: "math" });
    expect(screen.getByText("admin.courses.empty")).toBeInTheDocument();
    const clearBtn = screen.getByRole("button", { name: /admin.empty.clearFilters/i });
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);
    expect(push).toHaveBeenCalledWith("/admin/courses");
  });
});
