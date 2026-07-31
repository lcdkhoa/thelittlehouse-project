import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import CoursesTable from "./CoursesTable";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const row = (over = {}) => ({
  id: "c1",
  slug: "toan-10",
  title: "Toán 10",
  visibility: "PUBLIC" as const,
  ownerEmail: "owner@x.com",
  ...over,
});

const renderT = (courses: ReturnType<typeof row>[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <CoursesTable courses={courses} page={1} total={courses.length} pageSize={20} q="" />
    </ThemeProvider>,
  );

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

  it("links each action to the open/progress/edit routes", () => {
    renderT([row()]);
    const links = screen.getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/courses/toan-10");
    expect(hrefs).toContain("/admin/courses/c1");
    expect(hrefs).toContain("/teach/courses/c1");
  });

  it("shows the empty message with no courses", () => {
    renderT([]);
    expect(screen.getByText("admin.courses.empty")).toBeInTheDocument();
  });
});
