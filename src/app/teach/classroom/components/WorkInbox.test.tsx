import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import type { AttentionRow } from "./AttentionItemRow";
import type { QueueRow } from "./QueueItemRow";
import WorkInbox, { requiredWorkCount } from "./WorkInbox";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

const q = (over: Partial<QueueRow> = {}): QueueRow => ({
  submissionId: "s1",
  status: "SUBMITTED",
  submittedAt: "2026-10-01T00:00:00.000Z",
  student: { id: "u1", name: "Lan Anh", image: null },
  lessonId: "l1",
  lessonTitle: "Essay",
  courseId: "c1",
  courseTitle: "English",
  questionCount: 0,
  attachmentCount: 0,
  ...over,
});
const integrity: AttentionRow = {
  kind: "INTEGRITY",
  courseId: "c1",
  courseTitle: "English",
  lessonId: "l2",
  lessonTitle: "Midterm",
  count: 2,
  awayCount: 3,
  copyCount: 1,
};
const overdue: AttentionRow = {
  kind: "OVERDUE",
  courseId: "c2",
  courseTitle: "Math",
  lessonId: "l3",
  lessonTitle: "Lab",
  count: 5,
  totalStudents: 18,
  dueAt: "2020-01-01T00:00:00.000Z",
};
const empty = { rows: [], total: 0 };
const bob = q({
  submissionId: "r",
  status: "RETURNED",
  student: { id: "u9", name: "Bob", image: null },
});

/** Badge cạnh tiêu đề panel = phần tử ngay sau tiêu đề "To do". */
const badgeOf = () => screen.getByRole("heading", { name: "To do" }).nextElementSibling;

describe("requiredWorkCount", () => {
  it("counts to-grade plus integrity only", () => {
    expect(requiredWorkCount(4, 2)).toBe(6);
    expect(requiredWorkCount(0, 0)).toBe(0);
  });
});

describe("WorkInbox", () => {
  it("panel badge is to-grade + integrity; returned and overdue never inflate it", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={{ rows: [q()], total: 4 }}
        returned={{ rows: [bob], total: 9 }}
        attention={[integrity, overdue]}
      />,
      { locale: "en" },
    );
    // 4 to grade + 2 integrity = 6 (NOT 4+9+2+5)
    expect(badgeOf()).toHaveTextContent("6");
  });

  it("badge disappears (reaches zero) when only returned and overdue remain", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={empty}
        returned={{ rows: [{ ...bob }], total: 3 }}
        attention={[overdue]}
      />,
      { locale: "en" },
    );
    expect(badgeOf()).toBeNull();
  });

  it("opens on 'to grade' when it has work, and lists those rows", () => {
    renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 1 }} returned={empty} attention={[integrity]} />,
      { locale: "en" },
    );
    expect(screen.getByText(/Lan Anh — Essay/)).toBeInTheDocument();
    expect(screen.queryByText(/attempts look irregular/i)).not.toBeInTheDocument();
  });

  it("with nothing to grade, opens on integrity before returned/overdue", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={empty}
        returned={{ rows: [bob], total: 1 }}
        attention={[integrity, overdue]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/2 attempts look irregular/i)).toBeInTheDocument();
  });

  it("chips switch the list and report which one is active", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={{ rows: [q()], total: 1 }}
        returned={{ rows: [bob], total: 1 }}
        attention={[overdue]}
      />,
      { locale: "en" },
    );
    const overdueChip = screen.getByRole("button", { name: /Overdue, not submitted · 5/ });
    expect(overdueChip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(overdueChip);
    expect(overdueChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Lab — 5\/18 have not submitted/)).toBeInTheDocument();
    expect(screen.queryByText(/Lan Anh — Essay/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Awaiting resubmission · 1/ }));
    expect(screen.getByText(/Bob — Essay/)).toBeInTheDocument();
  });

  it("queue row opens the submission, integrity row the gradebook, overdue row the lesson", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={{ rows: [q()], total: 1 }}
        returned={empty}
        attention={[integrity, overdue]}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: "Grade" }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=s1");

    fireEvent.click(screen.getByRole("button", { name: /Integrity alerts · 2/ }));
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/gradebook");

    fireEvent.click(screen.getByRole("button", { name: /Overdue, not submitted · 5/ }));
    fireEvent.click(screen.getByRole("button", { name: /See who is missing/ }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c2/lessons/l3");
  });

  it("shows the 'showing N of M' note only when the list is longer than what was loaded", () => {
    const { unmount } = renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 7 }} returned={empty} attention={[]} />,
      { locale: "en" },
    );
    expect(screen.getByText(/Showing the 1 oldest of 7 items/)).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 1 }} returned={empty} attention={[]} />,
      { locale: "en" },
    );
    expect(screen.queryByText(/Showing the/)).not.toBeInTheDocument();
  });

  it("shows one calm empty state when there is nothing at all", () => {
    renderWithProviders(<WorkInbox toGrade={empty} returned={empty} attention={[]} />, {
      locale: "en",
    });
    expect(screen.getByText("Nothing to do right now.")).toBeInTheDocument();
  });
});
