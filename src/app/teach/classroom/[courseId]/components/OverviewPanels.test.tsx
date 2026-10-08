import { describe, expect, it } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../../test/render";
import ClassStatsStrip from "./ClassStatsStrip";
import ClassWorkPanel, { type BehindRow, type GradeRow, type UpcomingRow } from "./ClassWorkPanel";
import ModuleRoutePanel, {
  ROUTE_WINDOW,
  findBottleneck,
  routeWindow,
  type ModuleRow,
} from "./ModuleRoutePanel";

const gradeRow = (over: Partial<GradeRow> = {}): GradeRow => ({
  submissionId: "s1",
  studentName: "Lan",
  studentImage: null,
  lessonId: "l1",
  lessonTitle: "Essay 3",
  submittedAt: "2026-10-01T00:00:00.000Z",
  ...over,
});
const behindRow = (over: Partial<BehindRow> = {}): BehindRow => ({
  userId: "u1",
  name: "Ann",
  image: null,
  completed: 1,
  total: 10,
  percent: 10,
  moduleTitle: "Intro",
  ...over,
});
const upcomingRow = (over: Partial<UpcomingRow> = {}): UpcomingRow => ({
  lessonId: "l9",
  title: "Quiz 3",
  dueAt: "2030-01-05T00:00:00.000Z",
  submitted: 20,
  totalStudents: 28,
  ...over,
});

const panel = (over: Partial<Parameters<typeof ClassWorkPanel>[0]> = {}) => (
  <ClassWorkPanel
    courseId="c1"
    grade={{ rows: [gradeRow()], total: 1 }}
    behind={{ rows: [behindRow()], total: 1 }}
    upcoming={[]}
    gradeHref="/g?filter=need-grading"
    behindHref="/s?filter=behind"
    gradebookHref="/gb"
    {...over}
  />
);

describe("ClassWorkPanel", () => {
  it("opens on 'to grade' when there is something to grade, and each row opens its submission", () => {
    renderWithProviders(panel(), { locale: "en" });
    expect(screen.getByText("Lan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Grade" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/lessons/l1?submission=s1",
    );
    expect(screen.queryByText("Ann")).not.toBeInTheDocument();
  });

  it("opens on 'falling behind' when nothing is waiting to be graded", () => {
    renderWithProviders(panel({ grade: { rows: [], total: 0 } }), { locale: "en" });
    expect(screen.getByRole("link", { name: /Ann/ })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/students/u1",
    );
    expect(screen.getByText("10%")).toBeInTheDocument();
  });

  it("chips show both totals; switching swaps the list and the footer link", () => {
    renderWithProviders(
      panel({
        grade: { rows: [gradeRow()], total: 7 },
        behind: { rows: [behindRow()], total: 4 },
      }),
      { locale: "en" },
    );
    const grade = screen.getByRole("button", { name: /To grade · 7/ });
    const behind = screen.getByRole("button", { name: /Falling behind · 4/ });
    expect(grade).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "See all 7 to grade" })).toHaveAttribute(
      "href",
      "/g?filter=need-grading",
    );

    fireEvent.click(behind);
    expect(behind).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Lan")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all 4 falling behind" })).toHaveAttribute(
      "href",
      "/s?filter=behind",
    );
  });

  it("a tab with no rows says so instead of rendering a blank body", () => {
    renderWithProviders(panel({ behind: { rows: [], total: 0 } }), { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: /Falling behind · 0/ }));
    expect(screen.getByText("Everyone is keeping up.")).toBeInTheDocument();
  });

  it("calm class: no chips, a calm message, the upcoming deadlines and a gradebook link", () => {
    renderWithProviders(
      panel({
        grade: { rows: [], total: 0 },
        behind: { rows: [], total: 0 },
        upcoming: [upcomingRow()],
      }),
      { locale: "en" },
    );
    expect(screen.getByText("This class is on track")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /To grade/ })).not.toBeInTheDocument();
    expect(screen.getByText("Quiz 3")).toBeInTheDocument();
    expect(screen.getByText("20/28 submitted")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open gradebook" })).toHaveAttribute("href", "/gb");
  });

  it("shows the deadline day in Vietnam time, not the host's (a UTC server shifts it a day)", () => {
    // 00:30 ngày 05/01 giờ VN = 17:30 UTC ngày 04/01 — container production chạy UTC.
    renderWithProviders(
      panel({
        grade: { rows: [], total: 0 },
        behind: { rows: [], total: 0 },
        upcoming: [upcomingRow({ dueAt: "2030-01-04T17:30:00.000Z" })],
      }),
      { locale: "en" },
    );
    expect(screen.getByText("Due 01/05/2030")).toBeInTheDocument();
  });

  it("calm class with no upcoming deadlines hides the 'Coming up' block entirely", () => {
    renderWithProviders(panel({ grade: { rows: [], total: 0 }, behind: { rows: [], total: 0 } }), {
      locale: "en",
    });
    expect(screen.getByText("This class is on track")).toBeInTheDocument();
    expect(screen.queryByText("Coming up")).not.toBeInTheDocument();
  });

  it("a class with work is NOT shown the calm state even when the lists are short", () => {
    renderWithProviders(panel(), { locale: "en" });
    expect(screen.queryByText("This class is on track")).not.toBeInTheDocument();
  });
});

const mods = (completed: number[], lessons = 2): ModuleRow[] =>
  completed.map((c, i) => ({
    moduleId: `m${i + 1}`,
    title: `Module ${i + 1}`,
    totalLessons: lessons,
    completedUsers: c,
  }));

describe("findBottleneck", () => {
  it("picks the biggest drop that also lands under 50%", () => {
    // 100%, 20% (drop 80), 10% (drop 10) → index 1
    expect(findBottleneck(mods([10, 2, 1]), 10)).toBe(1);
  });
  it("is -1 when nothing drops under 50%", () => {
    expect(findBottleneck(mods([10, 9, 8]), 10)).toBe(-1);
  });
  it("skips empty modules and never flags the first one", () => {
    expect(findBottleneck([{ ...mods([1])[0], totalLessons: 2 }], 10)).toBe(-1);
    const withEmpty = [...mods([10]), { ...mods([0])[0], moduleId: "e", totalLessons: 0 }];
    expect(findBottleneck(withEmpty, 10)).toBe(-1);
  });
  it("is -1 with no students (no divide-by-zero)", () => {
    expect(findBottleneck(mods([0, 0, 0]), 0)).toBe(-1);
  });
});

describe("routeWindow", () => {
  it("shows everything when it already fits", () => {
    expect(routeWindow(4, -1)).toEqual({ start: 0, end: 4 });
  });
  it("starts at the top when there is no bottleneck", () => {
    expect(routeWindow(20, -1)).toEqual({ start: 0, end: ROUTE_WINDOW });
  });
  it("wraps the bottleneck, starting one module before it", () => {
    expect(routeWindow(20, 11)).toEqual({ start: 10, end: 15 });
  });
  it("never runs past the end when the bottleneck is the last module", () => {
    expect(routeWindow(20, 19)).toEqual({ start: 15, end: 20 });
  });
  it("never starts before 0 when the bottleneck is module 2", () => {
    expect(routeWindow(20, 1)).toEqual({ start: 0, end: 5 });
  });
});

describe("ModuleRoutePanel", () => {
  it("empty modules → empty state, no toggle", () => {
    renderWithProviders(<ModuleRoutePanel modules={[]} totalStudents={5} />, { locale: "en" });
    expect(screen.getByText("This course has no modules yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("marks exactly one bottleneck and explains it", () => {
    renderWithProviders(<ModuleRoutePanel modules={mods([10, 2, 1])} totalStudents={10} />, {
      locale: "en",
    });
    expect(screen.getAllByText("Bottleneck")).toHaveLength(1);
    expect(screen.getByText(/The class slows down here: 2\/10/)).toBeInTheDocument();
    expect(screen.queryByText("No bottleneck")).not.toBeInTheDocument();
  });

  it("says 'No bottleneck' for a healthy class", () => {
    renderWithProviders(<ModuleRoutePanel modules={mods([10, 9, 9])} totalStudents={10} />, {
      locale: "en",
    });
    expect(screen.getByText("No bottleneck")).toBeInTheDocument();
    expect(screen.queryByText(/The class slows down here/)).not.toBeInTheDocument();
  });

  it("numbers modules by their real position", () => {
    renderWithProviders(<ModuleRoutePanel modules={mods([10, 9, 9])} totalStudents={10} />, {
      locale: "en",
    });
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[2]).toHaveTextContent("3");
    expect(items[2]).toHaveTextContent("Module 3");
  });

  it("collapses to 5, expands to all, collapses again", () => {
    renderWithProviders(
      <ModuleRoutePanel modules={mods(Array(12).fill(10))} totalStudents={10} />,
      { locale: "en" },
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    const toggle = screen.getByRole("button", { name: "Show all 12 modules" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("a bottleneck deep in a long course is visible without expanding", () => {
    // 100% for the first 11 modules, then a cliff at module 12.
    const completed = [...Array(11).fill(10), 1, 1, 1, 1, 1, 1];
    renderWithProviders(<ModuleRoutePanel modules={mods(completed)} totalStudents={10} />, {
      locale: "en",
    });
    expect(screen.getByText("Module 12")).toBeInTheDocument();
    expect(screen.getByText(/The class slows down here/)).toBeInTheDocument();
  });

  it("no toggle when everything already fits", () => {
    renderWithProviders(<ModuleRoutePanel modules={mods([10, 9, 9, 9, 9])} totalStudents={10} />, {
      locale: "en",
    });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows 0/0 with no students instead of dividing by zero", () => {
    renderWithProviders(<ModuleRoutePanel modules={mods([0])} totalStudents={0} />, {
      locale: "en",
    });
    expect(screen.getByText("0/0 done")).toBeInTheDocument();
  });
});

describe("ClassStatsStrip", () => {
  it("shows progress, score and learner count", () => {
    renderWithProviders(<ClassStatsStrip avgProgress={58} avgScore={74} students={28} />, {
      locale: "en",
    });
    expect(screen.getByText("58%")).toBeInTheDocument();
    expect(screen.getByText("74%")).toBeInTheDocument();
    expect(screen.getByText("28")).toBeInTheDocument();
  });
  it("shows a dash, not 0%, when nobody has a score yet", () => {
    renderWithProviders(<ClassStatsStrip avgProgress={0} avgScore={null} students={0} />, {
      locale: "en",
    });
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
