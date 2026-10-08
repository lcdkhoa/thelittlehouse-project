import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import QueueItemRow, { type QueueRow } from "./QueueItemRow";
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

describe("QueueItemRow", () => {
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

  it("SUBMITTED uses Grade CTA; RETURNED uses View; both open the submission deep-link", () => {
    const { unmount } = renderWithProviders(<QueueItemRow row={row()} />, { locale: "en" });
    expect(screen.getByText(/Ann — Essay/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /grade|chấm/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=sub1");
    unmount();

    renderWithProviders(
      <QueueItemRow
        row={row({
          submissionId: "sub2",
          status: "RETURNED",
          student: { id: "u2", name: "Bob", image: null },
          questionCount: 0,
          attachmentCount: 0,
        })}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: /view|xem/i }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=sub2");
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
