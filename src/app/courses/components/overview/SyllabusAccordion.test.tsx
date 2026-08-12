import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { OverviewModule } from "./types";
import SyllabusAccordion from "./SyllabusAccordion";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (k: string, vars?: Record<string, unknown>) => (vars ? `${k}:${JSON.stringify(vars)}` : k),
    locale: "en",
  }),
}));

const renderT = (modules: OverviewModule[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <SyllabusAccordion modules={modules} />
    </ThemeProvider>,
  );

describe("SyllabusAccordion", () => {
  it("shows an empty message when there are no modules", () => {
    renderT([]);
    expect(screen.getByText("courses.overview.contentEmpty")).toBeInTheDocument();
  });

  it("renders module titles and ungrouped lesson rows", () => {
    renderT([
      {
        id: "m1",
        title: "Module One",
        summary: "A summary",
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Intro",
            type: "READING",
            estimatedMinutes: 10,
            optional: false,
            sectionId: null,
          },
          {
            id: "l2",
            title: "Bonus",
            type: "VIDEO",
            estimatedMinutes: null,
            optional: true,
            sectionId: null,
          },
        ],
      },
    ]);
    expect(screen.getByText("Module One")).toBeInTheDocument();
    expect(screen.getByText("A summary")).toBeInTheDocument();
    expect(screen.getByText("Intro")).toBeInTheDocument();
    expect(screen.getByText("Bonus")).toBeInTheDocument();
    // optional lesson shows the optional badge
    expect(screen.getByText("courses.overview.optionalBadge")).toBeInTheDocument();
  });

  it("groups lessons under their section headings", () => {
    renderT([
      {
        id: "m1",
        title: "Grouped",
        summary: null,
        sections: [
          { id: "s1", title: "Section A" },
          { id: "s2", title: "Empty Section" },
        ],
        lessons: [
          {
            id: "l1",
            title: "Grouped Lesson",
            type: "QUIZ",
            estimatedMinutes: 5,
            optional: false,
            sectionId: "s1",
          },
        ],
      },
    ]);
    expect(screen.getByText("Section A")).toBeInTheDocument();
    expect(screen.getByText("Grouped Lesson")).toBeInTheDocument();
    // section with no lessons is not rendered
    expect(screen.queryByText("Empty Section")).not.toBeInTheDocument();
  });

  it("falls back to READING for an unknown lesson type", () => {
    renderT([
      {
        id: "m1",
        title: "M",
        summary: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Odd",
            type: "MYSTERY",
            estimatedMinutes: null,
            optional: false,
            sectionId: null,
          },
        ],
      },
    ]);
    expect(screen.getByText("Odd")).toBeInTheDocument();
  });
});
