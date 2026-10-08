import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../../test/render";
import LessonStatsTable, { type LessonStatRow } from "./LessonStatsTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
});

const base = (over: Partial<LessonStatRow> = {}): LessonStatRow => ({
  lessonId: "l1",
  title: "Essay",
  type: "ASSIGNMENT",
  moduleTitle: "Module 1",
  questionCount: 2,
  submitted: 3,
  totalStudents: 10,
  ungraded: 2,
  missing: null,
  avgPercent: 72,
  dueAt: null,
  highRisk: 0,
  ...over,
});

describe("LessonStatsTable", () => {
  it("QUIZ shows auto-graded chip instead of a lying '0' in the ungraded column", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        rows={[base({ lessonId: "lq", title: "Quiz", type: "QUIZ", ungraded: 0 })]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/auto|tự chấm/i)).toBeInTheDocument();
  });

  it("null missing renders an em-dash, not 0 (0 would imply everyone submitted)", () => {
    renderWithProviders(<LessonStatsTable courseId="c1" rows={[base({ missing: null })]} />, {
      locale: "en",
    });
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("overdue missing > 0 shows an error chip; Grade N navigates to the lesson", () => {
    renderWithProviders(
      <LessonStatsTable courseId="c1" rows={[base({ missing: 4, ungraded: 2 })]} />,
      { locale: "en" },
    );
    expect(screen.getByText("4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^(grade|chấm) \d+$/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1");
  });

  it("onlyPending filter keeps rows with ungraded, missing, or highRisk", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        rows={[
          base({ lessonId: "clean", title: "Clean", ungraded: 0, missing: null, highRisk: 0 }),
          base({ lessonId: "risk", title: "Risky quiz", type: "QUIZ", ungraded: 0, highRisk: 3 }),
          base({ lessonId: "miss", title: "Late", ungraded: 0, missing: 2 }),
        ]}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Clean")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/only items|pending|chỉ/i));
    expect(screen.queryByText("Clean")).not.toBeInTheDocument();
    expect(screen.getByText("Risky quiz")).toBeInTheDocument();
    expect(screen.getByText("Late")).toBeInTheDocument();
  });

  it("scoreColor thresholds: ≥70 success path renders avg percent", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        rows={[
          base({ lessonId: "a", title: "High", avgPercent: 90, ungraded: 0 }),
          base({ lessonId: "b", title: "Mid", avgPercent: 55, ungraded: 0 }),
          base({ lessonId: "c", title: "Low", avgPercent: 20, ungraded: 0 }),
          base({ lessonId: "d", title: "None", avgPercent: null, ungraded: 0 }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("90%")).toBeInTheDocument();
    expect(screen.getByText("55%")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
  });

  it("highRisk without ungraded shows alert chip (no Grade button)", () => {
    renderWithProviders(
      <LessonStatsTable courseId="c1" rows={[base({ ungraded: 0, highRisk: 2, type: "QUIZ" })]} />,
      { locale: "en" },
    );
    expect(screen.getByText("2 alerts")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(grade|chấm) \d+$/i })).not.toBeInTheDocument();
  });
});

describe("LessonStatsTable initial filter (deep link from the overview)", () => {
  it("needGrading opens with only items that have ungraded work, and its chip toggles off", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        initialFilter="needGrading"
        rows={[
          base({ lessonId: "g", title: "Needs grading", ungraded: 2 }),
          base({ lessonId: "r", title: "Risk only", type: "QUIZ", ungraded: 0, highRisk: 3 }),
          base({ lessonId: "m", title: "Missing only", ungraded: 0, missing: 4 }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Needs grading")).toBeInTheDocument();
    expect(screen.queryByText("Risk only")).not.toBeInTheDocument();
    expect(screen.queryByText("Missing only")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Waiting to be graded"));
    expect(screen.getByText("Risk only")).toBeInTheDocument();
    expect(screen.getByText("Missing only")).toBeInTheDocument();
  });

  it("shows every item by default (no hidden filter)", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        rows={[
          base({ lessonId: "a", title: "A", ungraded: 0 }),
          base({ lessonId: "b", title: "B", ungraded: 1 }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });
});
