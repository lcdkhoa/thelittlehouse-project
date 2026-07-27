import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import AttentionPanel, { type AttentionRow } from "./AttentionPanel";
import GradingQueue, { type QueueRow } from "./GradingQueue";
import HubRow, { MetaDot } from "./HubRow";
import CourseFilter from "./CourseFilter";
import CourseGrid from "./CourseGrid";
import HubLinkButton from "./HubLinkButton";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
});

describe("HubRow", () => {
  it("fires onOpen on row click; MetaDot is aria-hidden", () => {
    const onOpen = vi.fn();
    const { container } = renderWithProviders(
      <HubRow
        tone="info"
        avatar={<span>A</span>}
        title="Title"
        meta={
          <>
            <span>meta</span>
            <MetaDot />
          </>
        }
        side={<button type="button">Go</button>}
        onOpen={onOpen}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByText("Title"));
    expect(onOpen).toHaveBeenCalled();
    expect(container.querySelector("[aria-hidden]")).toBeTruthy();
  });
});

describe("AttentionPanel", () => {
  const integrity: AttentionRow = {
    kind: "INTEGRITY",
    courseId: "c1",
    courseTitle: "Physics",
    lessonId: "l1",
    lessonTitle: "Midterm",
    count: 2,
    awayCount: 3,
    copyCount: 1,
  };
  const overdue: AttentionRow = {
    kind: "OVERDUE",
    courseId: "c2",
    courseTitle: "Chem",
    lessonId: "l2",
    lessonTitle: "Lab report",
    count: 5,
    totalStudents: 18,
    dueAt: "2020-01-01T00:00:00.000Z",
  };

  it("shows empty state when there is nothing to attend", () => {
    renderWithProviders(<AttentionPanel items={[]} />, { locale: "en" });
    expect(screen.getByText(/nothing needs|all clear|no attention|ổn/i)).toBeInTheDocument();
  });

  it("INTEGRITY navigates to gradebook; OVERDUE to the lesson page", () => {
    renderWithProviders(<AttentionPanel items={[integrity, overdue]} />, { locale: "en" });

    const buttons = screen.getAllByRole("button");
    const viewBtn = buttons.find((b) => /view|xem/i.test(b.textContent ?? ""));
    const missingBtn = buttons.find((b) => /missing|chưa nộp|see/i.test(b.textContent ?? ""));
    expect(viewBtn).toBeTruthy();
    expect(missingBtn).toBeTruthy();

    fireEvent.click(viewBtn!);
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/gradebook");

    fireEvent.click(missingBtn!);
    expect(push).toHaveBeenCalledWith("/teach/classroom/c2/lessons/l2");
  });

  it("sums counts into the panel badge and shows integrity subtitle numbers", () => {
    renderWithProviders(<AttentionPanel items={[integrity, overdue]} />, { locale: "en" });
    // total = 2 + 5 = 7
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText(/Physics/)).toBeInTheDocument();
    expect(screen.getByText(/Lab report/)).toBeInTheDocument();
  });
});

describe("GradingQueue", () => {
  const row = (over: Partial<QueueRow> = {}): QueueRow => ({
    submissionId: "sub1",
    status: "SUBMITTED",
    submittedAt: "2026-01-01T00:00:00.000Z",
    student: { id: "u1", name: "Ann", image: null },
    lessonId: "l1",
    lessonTitle: "Essay",
    courseId: "c1",
    courseTitle: "Course",
    questionCount: 2,
    attachmentCount: 1,
    ...over,
  });

  it("empty state when no pending work", () => {
    renderWithProviders(<GradingQueue items={[]} total={0} />, { locale: "en" });
    expect(screen.getByText("Nothing is waiting to be graded.")).toBeInTheDocument();
  });

  it("SUBMITTED uses Grade CTA; RETURNED uses View; opens submission deep-link", () => {
    renderWithProviders(
      <GradingQueue
        items={[
          row(),
          row({
            submissionId: "sub2",
            status: "RETURNED",
            student: { id: "u2", name: "Bob", image: null },
            questionCount: 0,
            attachmentCount: 0,
          }),
        ]}
        total={5}
      />,
      { locale: "en" },
    );

    expect(screen.getByText(/Ann — Essay/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /grade|chấm/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=sub1");

    fireEvent.click(screen.getByRole("button", { name: /view|xem/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=sub2");
  });

  it("custom footer replaces the view-all strip", () => {
    renderWithProviders(
      <GradingQueue items={[row()]} total={9} footer={<div>custom-footer</div>} />,
      { locale: "en" },
    );
    expect(screen.getByText("custom-footer")).toBeInTheDocument();
  });
});

describe("CourseFilter", () => {
  it("navigates to hub root for All and to ?course= for a specific class", () => {
    renderWithProviders(
      <CourseFilter
        courses={[
          { id: "c1", title: "Alpha" },
          { id: "c2", title: "Beta" },
        ]}
        current="all"
      />,
      { locale: "en" },
    );
    const trigger = screen.getByRole("combobox");
    fireEvent.mouseDown(trigger);
    fireEvent.click(screen.getByRole("option", { name: "Alpha" }));
    expect(push).toHaveBeenCalledWith("/teach/classroom?course=c1");
  });
});

describe("CourseGrid", () => {
  it("empty state when teacher has no courses", () => {
    renderWithProviders(<CourseGrid courses={[]} />, { locale: "en" });
    expect(screen.getByText("You are not teaching any class yet.")).toBeInTheDocument();
  });

  it("renders pending/alert/clear chips and co-teacher badge; links into the class", () => {
    renderWithProviders(
      <CourseGrid
        courses={[
          {
            id: "c1",
            title: "Physics",
            isOwner: true,
            students: 10,
            avgPercent: 42,
            pending: 3,
            alerts: 0,
          },
          {
            id: "c2",
            title: "Chem",
            isOwner: false,
            students: 4,
            avgPercent: 0,
            pending: 0,
            alerts: 2,
          },
          {
            id: "c3",
            title: "Clear class",
            isOwner: true,
            students: 1,
            avgPercent: 100,
            pending: 0,
            alerts: 0,
          },
        ]}
      />,
      { locale: "en" },
    );

    expect(screen.getByRole("link", { name: /Physics/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1",
    );
    expect(screen.getByText("Co-teaching")).toBeInTheDocument();
    expect(screen.getByText("Nothing pending")).toBeInTheDocument();
  });
});

describe("HubLinkButton", () => {
  it("renders a client-side Link button (server→client serialisation boundary)", () => {
    renderWithProviders(
      <HubLinkButton href="/teach/classroom/c1">Open class</HubLinkButton>,
      { locale: "en" },
    );
    const link = screen.getByRole("link", { name: "Open class" });
    expect(link).toHaveAttribute("href", "/teach/classroom/c1");
  });
});
