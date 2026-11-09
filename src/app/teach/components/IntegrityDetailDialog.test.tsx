import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { GradebookCell } from "@/lib/gradebook";
import IntegrityDetailDialog, { fmtDuration } from "./IntegrityDetailDialog";

const apiFetch = vi.fn();
vi.mock("@/lib/api-fetch", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
const snackbar = { error: vi.fn() };
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: () => snackbar }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

const cellWith = (over: Partial<Record<string, unknown>> = {}): GradebookCell =>
  ({
    integrity: {
      risk: "high",
      awayCount: 2,
      awayTotalMs: 80_000,
      pledgeCount: 1,
      copyCount: 3,
      awayEvents: [
        { at: new Date("2026-07-05T10:00:00Z").toISOString(), ms: 5000 },
        { at: new Date("2026-07-05T10:01:00Z").toISOString(), ms: 45000 },
      ],
    },
    questionTimes: { q1: 12000, q2: 3000 },
    integrityAttemptIds: ["att-1"],
    ...over,
  }) as unknown as GradebookCell;

describe("fmtDuration", () => {
  it("formats sub-minute durations as seconds", () => {
    expect(fmtDuration(45_000)).toBe("45s");
    expect(fmtDuration(400)).toBe("0s");
  });
  it("formats minute+second durations", () => {
    expect(fmtDuration(80_000)).toBe("1p 20s");
  });
});

describe("IntegrityDetailDialog", () => {
  const baseProps = {
    open: true,
    onClose: () => {},
    studentName: "An",
    quizTitle: "Kiểm tra 1",
  };

  beforeEach(() => {
    apiFetch.mockReset();
    snackbar.error.mockReset();
    refresh.mockReset();
    // The audio timeline fetch is unrelated to reviewing; keep it quiet.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: { questions: [] } }),
      }),
    );
  });

  it("renders nothing when there is no cell", () => {
    const { container } = renderT(<IntegrityDetailDialog {...baseProps} cell={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the cell has no integrity report", () => {
    const { container } = renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={{ questionTimes: {} } as unknown as GradebookCell}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the risk level, counts, timeline and disclaimer", () => {
    renderT(<IntegrityDetailDialog {...baseProps} cell={cellWith()} />);
    expect(screen.getByText("teach.gradebook.integrity.high")).toBeInTheDocument();
    expect(screen.getByText("teach.gradebook.integrity.away")).toBeInTheDocument();
    expect(screen.getByText("teach.gradebook.integrity.pledges")).toBeInTheDocument();
    expect(screen.getByText("teach.gradebook.integrity.copies")).toBeInTheDocument();
    // two away events -> two durations in the timeline
    expect(screen.getByText("5s")).toBeInTheDocument();
    expect(screen.getByText("45s")).toBeInTheDocument();
    expect(screen.getByText("teach.gradebook.integrity.disclaimer")).toBeInTheDocument();
  });

  it("renders the per-question timing section when present", () => {
    renderT(<IntegrityDetailDialog {...baseProps} cell={cellWith()} />);
    expect(screen.getByText("teach.gradebook.integrity.perQuestion")).toBeInTheDocument();
    expect(screen.getByText("12s")).toBeInTheDocument();
    expect(screen.getByText("3s")).toBeInTheDocument();
  });

  it("shows the no-events placeholder and omits per-question when empty", () => {
    renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={cellWith({
          integrity: {
            risk: "low",
            awayCount: 0,
            awayTotalMs: 0,
            pledgeCount: 0,
            copyCount: 0,
            awayEvents: [],
          },
          questionTimes: {},
        })}
      />,
    );
    expect(screen.getByText("teach.gradebook.integrity.noEvents")).toBeInTheDocument();
    expect(screen.queryByText("teach.gradebook.integrity.perQuestion")).not.toBeInTheDocument();
  });

  it("marks an unreviewed high-risk cell as reviewed", async () => {
    apiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { reviewed: 1 } }),
    });
    renderT(<IntegrityDetailDialog {...baseProps} cell={cellWith()} userId="u1" lessonId="l1" />);
    fireEvent.click(screen.getByRole("button", { name: "teach.gradebook.integrity.markReviewed" }));
    // t() returns the key in this suite, so the caption is found by its key.
    await waitFor(() =>
      expect(screen.getByText("teach.gradebook.integrity.reviewedAt")).toBeInTheDocument(),
    );
    expect(apiFetch).toHaveBeenCalledWith("/api/lessons/l1/integrity-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: expect.any(String),
    });
    const [, init] = (apiFetch.mock.calls as unknown as [string, { body: string }][])[0];
    // Gửi lại đúng danh sách id mà server đã dựng cho ô này.
    expect(JSON.parse(init.body)).toEqual({ attemptIds: ["att-1"] });
    expect(refresh).toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).not.toBeInTheDocument();
  });

  it("shows the reviewed timestamp instead of the button when already reviewed", () => {
    renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={cellWith({
          integrityAttemptIds: [],
          integrityReviewedAt: new Date("2026-11-09T03:00:00Z"),
        })}
        userId="u1"
        lessonId="l1"
      />,
    );
    expect(screen.getByText("teach.gradebook.integrity.reviewedAt")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("hiện số lượt chờ duyệt trên nút khi ô gom nhiều lượt", () => {
    renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={cellWith({ integrityAttemptIds: ["a1", "a2", "a3"] })}
        userId="u1"
        lessonId="l1"
      />,
    );
    expect(
      screen.getByRole("button", { name: "teach.gradebook.integrity.markReviewedCount" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).not.toBeInTheDocument();
  });

  it("không hiện nút đánh dấu khi ô không còn lượt nào chờ duyệt", () => {
    renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={cellWith({ integrityAttemptIds: [], integrityReviewedAt: null })}
        userId="u1"
        lessonId="l1"
      />,
    );
    expect(
      screen.queryByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("teach.gradebook.integrity.reviewedAt")).not.toBeInTheDocument();
  });

  it("người khác đã duyệt trước (reviewed = 0) thì không tự đóng dấu đã xem", async () => {
    apiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { reviewed: 0 } }),
    });
    renderT(<IntegrityDetailDialog {...baseProps} cell={cellWith()} userId="u1" lessonId="l1" />);
    fireEvent.click(screen.getByRole("button", { name: "teach.gradebook.integrity.markReviewed" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByText("teach.gradebook.integrity.reviewedAt")).not.toBeInTheDocument();
  });

  it("shows an inline forbidden alert and keeps the button when the POST is refused", async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ success: false, error: "errors.forbidden" }),
    });
    renderT(<IntegrityDetailDialog {...baseProps} cell={cellWith()} userId="u1" lessonId="l1" />);
    fireEvent.click(screen.getByRole("button", { name: "teach.gradebook.integrity.markReviewed" }));
    const forbidden = await screen.findByText("errors.forbidden");
    expect(forbidden.closest('[role="alert"]')).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("offers no review button on an audio-only cell", () => {
    renderT(
      <IntegrityDetailDialog
        {...baseProps}
        cell={{ audio: { limited: 2, exhausted: 0, exceeded: false } } as unknown as GradebookCell}
        courseId="c1"
        userId="u1"
        lessonId="l1"
      />,
    );
    expect(screen.getByText("Kiểm tra 1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "teach.gradebook.integrity.markReviewed" }),
    ).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
