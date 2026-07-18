import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import StudentsTable, { type StudentRow } from "./StudentsTable";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (k: string, vars?: Record<string, unknown>) =>
      vars ? `${k}:${JSON.stringify(vars)}` : k,
    locale: "en",
  }),
}));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const row = (over: Partial<StudentRow> = {}): StudentRow => ({
  id: "e1",
  userId: "u1",
  courseId: "c1",
  name: "An Nguyen",
  email: "an@x.com",
  courseTitle: "Toán 10",
  currentLesson: "Lesson 3",
  completed: 3,
  total: 10,
  ...over,
});

const renderT = (rows: StudentRow[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <StudentsTable rows={rows} page={1} total={rows.length} pageSize={20} params={{}} />
    </ThemeProvider>,
  );

describe("StudentsTable", () => {
  it("renders a student row with name, email, course and progress", () => {
    renderT([row()]);
    expect(screen.getByText("An Nguyen")).toBeInTheDocument();
    expect(screen.getByText("an@x.com")).toBeInTheDocument();
    expect(screen.getByText("Toán 10")).toBeInTheDocument();
    expect(screen.getByText("Lesson 3")).toBeInTheDocument();
    expect(screen.getByText("3/10")).toBeInTheDocument();
  });

  it("shows the not-started label when there is no current lesson", () => {
    renderT([row({ currentLesson: null, completed: 0 })]);
    expect(screen.getByText("teach.students.notStarted")).toBeInTheDocument();
    expect(screen.getByText("0/10")).toBeInTheDocument();
  });

  it("handles a zero-lesson course without dividing by zero", () => {
    renderT([row({ completed: 0, total: 0 })]);
    expect(screen.getByText("0/0")).toBeInTheDocument();
  });

  it("shows the empty message when there are no students", () => {
    renderT([]);
    expect(screen.getByText("teach.students.empty")).toBeInTheDocument();
  });
});
