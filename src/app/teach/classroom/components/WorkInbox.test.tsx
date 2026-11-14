import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import type { AttentionRow } from "./AttentionItemRow";
import type { QueueRow } from "./QueueItemRow";
import type { InboxFilter } from "@/lib/classroom-pagination";
import WorkInbox, { requiredWorkCount } from "./WorkInbox";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({
    show: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
}));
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
const bob = q({
  submissionId: "r",
  status: "RETURNED",
  student: { id: "u9", name: "Bob", image: null },
});

/** Badge cạnh tiêu đề panel = phần tử ngay sau tiêu đề "To do". */
const badgeOf = () => screen.getByRole("heading", { name: "To do" }).nextElementSibling;

const zero: Record<InboxFilter, number> = { toGrade: 0, returned: 0, overdue: 0, integrity: 0 };
const base = {
  page: 1,
  pageSize: 8,
  rowTotal: 1,
  basePath: "/teach/classroom",
  baseParams: {},
};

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
        {...base}
        filter="toGrade"
        counts={{ toGrade: 4, returned: 9, overdue: 5, integrity: 2 }}
        queueRows={[q()]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    expect(badgeOf()).toHaveTextContent("6");
  });

  it("badge disappears (reaches zero) when only returned and overdue remain", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        filter="returned"
        counts={{ ...zero, returned: 3, overdue: 5 }}
        queueRows={[bob]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    expect(badgeOf()).toBeNull();
  });

  it("each chip is a real link carrying ?inbox= and the current scope, and marks the active one", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        baseParams={{ course: "c1", coursePage: "2" }}
        filter="overdue"
        counts={{ toGrade: 1, returned: 1, overdue: 5, integrity: 2 }}
        queueRows={[]}
        attentionRows={[overdue]}
      />,
      { locale: "en" },
    );
    const toGrade = screen.getByRole("link", { name: /Waiting to be graded · 1/ });
    expect(toGrade).toHaveAttribute(
      "href",
      "/teach/classroom?course=c1&coursePage=2&inbox=toGrade",
    );
    expect(toGrade).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: /Overdue, not submitted · 5/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    // Chuyển loại việc thì KHÔNG mang theo số trang của loại cũ.
    expect(toGrade.getAttribute("href")).not.toContain("inboxPage");
  });

  it("renders only the rows the server sent for this page", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        filter="toGrade"
        counts={{ ...zero, toGrade: 20 }}
        rowTotal={20}
        queueRows={[q({ submissionId: "a", student: { id: "u", name: "Page Two", image: null } })]}
        attentionRows={[]}
        page={3}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/Page Two — Essay/)).toBeInTheDocument();
    // 20 rows / 8 per page = 3 pages; the pager shows the real range of page 3.
    expect(
      screen.getByText((_, el) => el?.tagName === "P" && el?.textContent === "Showing 17–20 of 20"),
    ).toBeInTheDocument();
  });

  it("pager links keep scope, the other table's page and the chosen inbox", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        baseParams={{ course: "c1", coursePage: "2" }}
        filter="toGrade"
        counts={{ ...zero, toGrade: 20 }}
        rowTotal={20}
        queueRows={[q()]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    const next = screen.getByRole("link", { name: /page 2/i });
    const href = next.getAttribute("href") ?? "";
    expect(href).toContain("course=c1");
    expect(href).toContain("coursePage=2");
    expect(href).toContain("inbox=toGrade");
    expect(href).toContain("inboxPage=2");
  });

  it("overdue pages by ROW, not by the student count the chip shows", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        filter="overdue"
        counts={{ ...zero, overdue: 40 }}
        rowTotal={1}
        queueRows={[]}
        attentionRows={[overdue]}
      />,
      { locale: "en" },
    );
    // 40 students are late on ONE lesson => one row, so no second page.
    expect(screen.queryByRole("link", { name: /page 2/i })).not.toBeInTheDocument();
  });

  it("no pager when everything fits on one page", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        filter="toGrade"
        counts={{ ...zero, toGrade: 1 }}
        queueRows={[q()]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    expect(screen.queryByRole("navigation", { name: /pagination/i })).not.toBeInTheDocument();
  });

  it("queue row opens the submission, integrity row the gradebook, overdue row the lesson", () => {
    const { unmount } = renderWithProviders(
      <WorkInbox
        {...base}
        filter="toGrade"
        counts={{ ...zero, toGrade: 1 }}
        queueRows={[q()]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: "Grade" }));
    expect(push).toHaveBeenCalledWith("/teach/grading/l1?submission=s1");
    unmount();

    const second = renderWithProviders(
      <WorkInbox
        {...base}
        filter="integrity"
        counts={{ ...zero, integrity: 2 }}
        queueRows={[]}
        attentionRows={[integrity]}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/gradebook");
    second.unmount();

    renderWithProviders(
      <WorkInbox
        {...base}
        filter="overdue"
        counts={{ ...zero, overdue: 5 }}
        queueRows={[]}
        attentionRows={[overdue]}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: /See who is missing/ }));
    expect(push).toHaveBeenCalledWith("/teach/grading/l3");
  });

  it("shows one calm empty state when there is nothing at all", () => {
    renderWithProviders(
      <WorkInbox {...base} filter="toGrade" counts={zero} queueRows={[]} attentionRows={[]} />,
      { locale: "en" },
    );
    expect(screen.getByText("Nothing to do right now.")).toBeInTheDocument();
  });

  it("shows a filtered empty state when this group is empty but another is not", () => {
    renderWithProviders(
      <WorkInbox
        {...base}
        filter="returned"
        counts={{ ...zero, toGrade: 2 }}
        queueRows={[]}
        attentionRows={[]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Nothing in this list.")).toBeInTheDocument();
  });

  it("flags overdue as not required, only while there is something to show", () => {
    const { unmount } = renderWithProviders(
      <WorkInbox
        {...base}
        filter="overdue"
        counts={{ ...zero, overdue: 5 }}
        queueRows={[]}
        attentionRows={[overdue]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Not required work")).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <WorkInbox {...base} filter="overdue" counts={zero} queueRows={[]} attentionRows={[]} />,
      { locale: "en" },
    );
    expect(screen.queryByText("Not required work")).not.toBeInTheDocument();
  });
});
