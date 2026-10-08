import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import GradingQueue, { type QueueRow } from "./GradingQueue";
import HubRow, { MetaDot } from "./HubRow";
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

describe("HubLinkButton", () => {
  it("renders a client-side Link button (server→client serialisation boundary)", () => {
    renderWithProviders(<HubLinkButton href="/teach/classroom/c1">Open class</HubLinkButton>, {
      locale: "en",
    });
    const link = screen.getByRole("link", { name: "Open class" });
    expect(link).toHaveAttribute("href", "/teach/classroom/c1");
  });
});
