import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import StudentSearch from "./StudentSearch";
import StudentResults, { type StudentResultRow } from "./StudentResults";

/**
 * The cross-class student lookup that replaced `/teach/students` (D-283). Both
 * halves are URL-driven, and the behaviour that matters is what lands in the URL:
 * a search that silently drops the active `?course=` filter would widen a
 * teacher's view from one class to all of them without them asking.
 */

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  push.mockClear();
});

const row = (over: Partial<StudentResultRow> = {}): StudentResultRow => ({
  userId: "u1",
  name: "Hoa Nguyen",
  email: "hoa@x.com",
  image: null,
  courseId: "c1",
  courseTitle: "Khóa A",
  currentLesson: "Bài 3",
  completed: 4,
  totalLessons: 10,
  ...over,
});

describe("StudentSearch", () => {
  it("searches on Enter and does not fire a request per keystroke", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="" />, { locale: "en" });
    const box = screen.getByRole("textbox", { name: /find a student/i });

    await u.type(box, "hoa");
    expect(push).not.toHaveBeenCalled(); // every search costs a progress round trip

    await u.type(box, "{Enter}");
    expect(push).toHaveBeenCalledWith("/teach/classroom?q=hoa");
  });

  it("keeps the active class filter so the search stays inside that class", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="" courseId="c1" />, { locale: "en" });
    await u.type(screen.getByRole("textbox", { name: /find a student/i }), "hoa{Enter}");
    expect(push).toHaveBeenCalledWith("/teach/classroom?course=c1&q=hoa");
  });

  it("trims the needle before it reaches the URL", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="" />, { locale: "en" });
    await u.type(screen.getByRole("textbox", { name: /find a student/i }), "   hoa   {Enter}");
    expect(push).toHaveBeenCalledWith("/teach/classroom?q=hoa");
  });

  it("Enter on an empty box goes back to the plain hub, dropping only the query", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="" courseId="c1" />, { locale: "en" });
    await u.type(screen.getByRole("textbox", { name: /find a student/i }), "{Enter}");
    expect(push).toHaveBeenCalledWith("/teach/classroom?course=c1");
  });

  it("clearing the box and leaving it cancels an active search without needing Enter", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="hoa" />, { locale: "en" });
    const box = screen.getByRole("textbox", { name: /find a student/i });
    await u.clear(box);
    fireEvent.blur(box);
    expect(push).toHaveBeenCalledWith("/teach/classroom");
  });

  it("does not navigate on blur when there was no active search to cancel", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="" />, { locale: "en" });
    const box = screen.getByRole("textbox", { name: /find a student/i });
    await u.click(box);
    fireEvent.blur(box);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not cancel on blur when the box still holds text", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentSearch initialQuery="hoa" />, { locale: "en" });
    const box = screen.getByRole("textbox", { name: /find a student/i });
    await u.type(box, "n");
    fireEvent.blur(box);
    expect(push).not.toHaveBeenCalled();
  });

  it("re-syncs the box when the URL changes under it (back/forward, no remount)", () => {
    const { rerender } = renderWithProviders(<StudentSearch initialQuery="hoa" />, {
      locale: "en",
    });
    expect(screen.getByRole("textbox", { name: /find a student/i })).toHaveValue("hoa");
    rerender(<StudentSearch initialQuery="minh" />);
    expect(screen.getByRole("textbox", { name: /find a student/i })).toHaveValue("minh");
  });
});

describe("StudentResults", () => {
  it("names the query in the empty state so a no-match reads as a result, not a bug", () => {
    renderWithProviders(<StudentResults rows={[]} query="zzz" />, { locale: "en" });
    expect(
      screen.getByText('No student matches "zzz" in the classes you teach.'),
    ).toBeInTheDocument();
  });

  it("shows email, class, current lesson and progress for a hit", () => {
    renderWithProviders(<StudentResults rows={[row()]} query="hoa" />, { locale: "en" });
    expect(screen.getByText('Students matching "hoa"')).toBeInTheDocument();
    expect(screen.getByText("hoa@x.com")).toBeInTheDocument();
    expect(screen.getByText("Khóa A")).toBeInTheDocument();
    expect(screen.getByText("On: Bài 3")).toBeInTheDocument();
    expect(screen.getByText("4/10 lessons")).toBeInTheDocument();
  });

  it("omits the current-lesson chip for a student who has not opened a lesson", () => {
    renderWithProviders(<StudentResults rows={[row({ currentLesson: null })]} query="hoa" />, {
      locale: "en",
    });
    expect(screen.queryByText(/^On: /)).not.toBeInTheDocument();
  });

  it("opens the student inside the class the row belongs to, from row or button", async () => {
    const u = userEvent.setup();
    renderWithProviders(<StudentResults rows={[row()]} query="hoa" />, { locale: "en" });

    await u.click(screen.getByRole("button", { name: "View" }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/students/u1");
    // The button stops propagation, so one click must not navigate twice.
    expect(push).toHaveBeenCalledTimes(1);

    push.mockClear();
    await u.click(screen.getByText("hoa@x.com"));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/students/u1");
  });

  it("lists the same student once per class, each row scoped to its own class", () => {
    renderWithProviders(
      <StudentResults
        rows={[
          row(),
          row({ courseId: "c2", courseTitle: "Khóa B", completed: 1, totalLessons: 5 }),
        ]}
        query="hoa"
      />,
      { locale: "en" },
    );
    // Two rows for one person is deliberate: progress only means something per class.
    expect(screen.getAllByText("Hoa Nguyen")).toHaveLength(2);
    expect(screen.getByText("4/10 lessons")).toBeInTheDocument();
    expect(screen.getByText("1/5 lessons")).toBeInTheDocument();
  });
});
