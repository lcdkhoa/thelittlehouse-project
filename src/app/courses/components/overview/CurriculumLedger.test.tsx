import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { OverviewModule } from "./types";
import CurriculumLedger from "./CurriculumLedger";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (k: string, vars?: Record<string, unknown>) => (vars ? `${k}:${JSON.stringify(vars)}` : k),
    locale: "en",
  }),
}));

const renderT = (modules: OverviewModule[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <CurriculumLedger modules={modules} />
    </ThemeProvider>,
  );

describe("CurriculumLedger", () => {
  it("shows an empty message when there are no modules", () => {
    renderT([]);
    expect(screen.getByText("courses.overview.contentEmpty")).toBeInTheDocument();
  });

  it("renders chapter margins, module titles, and meta", () => {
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
            title: "Bonus Quiz",
            type: "QUIZ",
            estimatedMinutes: null,
            optional: true,
            sectionId: null,
          },
        ],
      },
    ]);
    expect(screen.getByText('courses.overview.chapterNo:{"n":1}')).toBeInTheDocument();
    expect(screen.getByText("Module One")).toBeInTheDocument();
    expect(screen.getByText("A summary")).toBeInTheDocument();
    expect(screen.getByText("courses.overview.hasQuizBadge")).toBeInTheDocument();
  });

  it("renders assignment badge when module carries assignment", () => {
    renderT([
      {
        id: "m1",
        title: "Module With Assignment",
        summary: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Essay",
            type: "ASSIGNMENT",
            estimatedMinutes: 30,
            optional: false,
            sectionId: null,
          },
        ],
      },
    ]);
    expect(screen.getByText("courses.overview.hasAssignmentBadge")).toBeInTheDocument();
  });
});
