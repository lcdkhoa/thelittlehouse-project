import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import CourseList from "./CourseList";
import type { SerializedEnrollment } from "../data";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// UnenrollDialog owns its own confirm + DELETE flow (covered by its own test);
// stub it to a marker so this list's menu wiring is what's under test.
vi.mock("@/components/UnenrollDialog", () => ({
  default: ({ open, courseTitle }: { open: boolean; courseTitle: string }) =>
    open ? <div data-testid="unenroll-dialog">{courseTitle}</div> : null,
}));

/** An enrollment with `lessons` required lessons, `done` of them completed. */
function enrollment(over: Partial<SerializedEnrollment> = {}): SerializedEnrollment {
  return {
    lastLessonId: null,
    canUnenroll: true,
    class: { title: "Kỳ 1", kind: "MANAGED", status: "ACTIVE" },
    course: {
      id: "c1",
      slug: "toan-6",
      title: "Toán 6",
      coverImage: null,
      owner: { name: "Cô Lan" },
      modules: [
        {
          id: "m1",
          lessons: [
            { id: "l1", optional: false },
            { id: "l2", optional: false },
          ],
        },
      ],
    },
    ...over,
  };
}

function renderList(over: Partial<React.ComponentProps<typeof CourseList>> = {}) {
  return renderWithProviders(
    <CourseList
      enrollments={[enrollment()]}
      completedLessonIds={[]}
      emptyText="Chưa có khoá nào"
      ctaLabel="Tiếp tục học"
      {...over}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CourseList — empty state", () => {
  it("shows the caller's empty text instead of a list", () => {
    renderList({ enrollments: [] });

    expect(screen.getByText("Chưa có khoá nào")).toBeInTheDocument();
    expect(screen.queryByText("Toán 6")).not.toBeInTheDocument();
  });
});

describe("CourseList — a course row", () => {
  it("shows the title and the owner's name", () => {
    renderList();

    expect(screen.getByText("Toán 6")).toBeInTheDocument();
    expect(screen.getByText("Cô Lan")).toBeInTheDocument();
  });

  it("falls back to a generic label when the course has no owner", () => {
    renderList({ enrollments: [enrollment({ course: { ...enrollment().course, owner: null } })] });

    expect(screen.getByText("Courses")).toBeInTheDocument();
  });

  it("links to the player, resuming at the last lesson when there is one", () => {
    renderList({ enrollments: [enrollment({ lastLessonId: "l2" })] });

    expect(screen.getByRole("link", { name: /Tiếp tục học/ })).toHaveAttribute(
      "href",
      "/courses/toan-6/learn?lesson=l2",
    );
  });

  it("links to the player without a lesson param for a course never opened", () => {
    renderList();

    expect(screen.getByRole("link", { name: /Tiếp tục học/ })).toHaveAttribute(
      "href",
      "/courses/toan-6/learn",
    );
  });
});

describe("CourseList — progress", () => {
  it("shows a partial progress bar and count", () => {
    renderList({ completedLessonIds: ["l1"] });

    expect(screen.getByText("1/2 learning items")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("shows 0% for a course not yet started", () => {
    renderList();

    expect(screen.getByText("0/2 learning items")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("swaps the bar for a completed marker at 100%", () => {
    renderList({ completedLessonIds: ["l1", "l2"] });

    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  // The card used to count EVERY lesson, optional included — unlike cert-service
  // and data.ts's canUnenroll, which are required-only (D-151). A learner who
  // finished every required lesson but skipped an optional one earned a
  // certificate and was blocked from unenrolling, yet this card still showed them
  // mid-progress and the course never left "In Progress". Owner chose
  // required-only as the one definition (D-203).
  it("excludes optional lessons from the progress total", () => {
    const e = enrollment();
    e.course.modules[0].lessons.push({ id: "opt", optional: true });

    renderList({ enrollments: [e], completedLessonIds: ["l1", "l2"] });

    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.queryByText("2/3 learning items")).not.toBeInTheDocument();
  });

  it("does not call an empty course complete", () => {
    // 0/0 is 100% by arithmetic but must not read as "Completed".
    const e = enrollment();
    e.course.modules = [{ id: "m1", lessons: [] }];

    renderList({ enrollments: [e] });

    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
  });
});

/** D-151: unenroll is offered only while the server says it is still allowed. */
describe("CourseList — unenroll affordance", () => {
  it("offers the menu while unenroll is allowed", () => {
    renderList();

    expect(screen.getByLabelText("Unenroll")).toBeInTheDocument();
  });

  it("hides the menu once the server marks the course ineligible", () => {
    renderList({ enrollments: [enrollment({ canUnenroll: false })] });

    expect(screen.queryByLabelText("Unenroll")).not.toBeInTheDocument();
  });

  it("opens the unenroll dialog for the course whose menu was used", async () => {
    const user = userEvent.setup();
    renderList({
      enrollments: [
        enrollment(),
        enrollment({ course: { ...enrollment().course, id: "c2", title: "Văn 6", slug: "van-6" } }),
      ],
    });

    await user.click(screen.getAllByLabelText("Unenroll")[1]);
    await user.click(screen.getByRole("menuitem", { name: "Unenroll" }));

    expect(screen.getByTestId("unenroll-dialog")).toHaveTextContent("Văn 6");
  });

  it("does not open the dialog from the menu alone", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByLabelText("Unenroll"));

    expect(screen.getByRole("menuitem", { name: "Unenroll" })).toBeInTheDocument();
    expect(screen.queryByTestId("unenroll-dialog")).not.toBeInTheDocument();
  });
});

describe("CourseList — class chips", () => {
  it("shows managed class title", () => {
    renderWithProviders(
      <CourseList
        enrollments={[enrollment()]}
        completedLessonIds={[]}
        emptyText="empty"
        ctaLabel="Go"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Kỳ 1")).toBeInTheDocument();
  });

  it("shows Self-paced for OPEN and Class ended when ENDED", () => {
    renderWithProviders(
      <CourseList
        enrollments={[
          enrollment({
            class: { title: "Open", kind: "OPEN", status: "ENDED" },
          }),
        ]}
        completedLessonIds={[]}
        emptyText="empty"
        ctaLabel="Go"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Self-paced")).toBeInTheDocument();
    expect(screen.getByText("Class ended")).toBeInTheDocument();
  });

  it("shows selfPacedNoCert caption when class.kind is OPEN", () => {
    renderWithProviders(
      <CourseList
        enrollments={[
          enrollment({
            class: { title: null, kind: "OPEN", status: "ACTIVE" },
          }),
        ]}
        completedLessonIds={[]}
        emptyText="empty"
        ctaLabel="Go"
      />,
      { locale: "en" },
    );
    expect(
      screen.getByText(/You're learning self-paced — no certificate is issued for self-study/),
    ).toBeInTheDocument();
  });

  it("does not show selfPacedNoCert when class.kind is MANAGED", () => {
    renderWithProviders(
      <CourseList
        enrollments={[enrollment()]}
        completedLessonIds={[]}
        emptyText="empty"
        ctaLabel="Go"
      />,
      { locale: "en" },
    );
    expect(
      screen.queryByText(/You're learning self-paced — no certificate is issued for self-study/),
    ).not.toBeInTheDocument();
  });
});
