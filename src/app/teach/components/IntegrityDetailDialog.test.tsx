import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { GradebookCell } from "@/lib/gradebook";
import IntegrityDetailDialog, { fmtDuration } from "./IntegrityDetailDialog";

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
});
