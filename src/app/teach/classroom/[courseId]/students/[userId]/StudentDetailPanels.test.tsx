import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../../../test/render";
import StudentItemsTable, { type StudentItem } from "./StudentItemsTable";
import StudentJourney, { type JourneyRow } from "./StudentJourney";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
});

const item = (over: Partial<StudentItem> = {}): StudentItem => ({
  lessonId: "l1",
  title: "Essay",
  type: "ASSIGNMENT",
  max: 10,
  score: null,
  status: "LOCKED",
  ...over,
});

describe("StudentItemsTable", () => {
  it("renders distinct MISSING vs LOCKED labels (must never conflate the two)", () => {
    renderWithProviders(
      <StudentItemsTable
        courseId="c1"
        userId="u1"
        items={[
          item({ lessonId: "m", title: "Late HW", status: "MISSING" }),
          item({ lessonId: "k", title: "Future HW", status: "LOCKED" }),
        ]}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Not submitted")).toBeInTheDocument();
    expect(screen.getByText("Not started")).toBeInTheDocument();
    // The two labels must be different strings — regression guard for D-213-style UX lies.
    expect(screen.getByText("Not submitted").textContent).not.toBe(
      screen.getByText("Not started").textContent,
    );
  });

  it("QUIZ never gets a grade/view button; ASSIGNMENT SUBMITTED/RETURNED/GRADED do", () => {
    renderWithProviders(
      <StudentItemsTable
        courseId="c1"
        userId="u1"
        items={[
          item({ lessonId: "q", title: "Quiz", type: "QUIZ", status: "GRADED", score: 80 }),
          item({ lessonId: "s", title: "Sub", status: "SUBMITTED" }),
          item({ lessonId: "r", title: "Ret", status: "RETURNED" }),
          item({ lessonId: "g", title: "Done", status: "GRADED", score: 9 }),
          item({ lessonId: "x", title: "Locked", status: "LOCKED" }),
        ]}
      />,
      { locale: "en" },
    );

    const gradeBtns = screen.getAllByRole("button", { name: /grade|chấm/i });
    expect(gradeBtns).toHaveLength(2); // SUBMITTED + RETURNED
    fireEvent.click(gradeBtns[0]!);
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/s?student=u1");

    fireEvent.click(screen.getByRole("button", { name: /view|xem/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/g?student=u1");

    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});

describe("StudentJourney", () => {
  const mods: JourneyRow[] = [
    {
      moduleId: "m1",
      title: "Done mod",
      totalLessons: 2,
      completedLessons: 2,
      locked: false,
      state: "DONE",
    },
    {
      moduleId: "m2",
      title: "Password gate",
      totalLessons: 3,
      completedLessons: 0,
      locked: true,
      state: "CURRENT",
    },
    {
      moduleId: "m3",
      title: "Ahead",
      totalLessons: 1,
      completedLessons: 0,
      locked: false,
      state: "AHEAD",
    },
  ];

  it("empty modules → empty state", () => {
    renderWithProviders(<StudentJourney modules={[]} completed={0} total={0} />, {
      locale: "en",
    });
    expect(screen.getByText(/no module|chưa có/i)).toBeInTheDocument();
  });

  it("locked module shows lock chip instead of progress state (avoids 'lazy student' misread)", () => {
    renderWithProviders(<StudentJourney modules={mods} completed={2} total={6} />, {
      locale: "en",
    });
    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("2/6")).toBeInTheDocument();
    expect(screen.getByText("Not reached")).toBeInTheDocument();
  });
});
