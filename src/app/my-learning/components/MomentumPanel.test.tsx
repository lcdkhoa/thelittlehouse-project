import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import MomentumPanel from "./MomentumPanel";
import type { MomentumInput } from "../utils/momentum";

/** ISO timestamps for the last `n` local calendar days, ending today. */
function lastNDays(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(12, 0, 0, 0);
    out.push(d.toISOString());
  }
  return out;
}

function input(over: Partial<MomentumInput> = {}): MomentumInput {
  return {
    completedAtISO: [],
    completedCount: 0,
    coursesCompletedCount: 0,
    certificateCount: 0,
    ...over,
  };
}

const render = (over: Partial<MomentumInput> = {}) =>
  renderWithProviders(<MomentumPanel input={input(over)} />);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MomentumPanel — XP and level", () => {
  it("renders with data-testid='momentum-panel'", () => {
    render();
    expect(screen.getByTestId("momentum-panel")).toBeInTheDocument();
  });

  it("starts a brand-new learner at level 1 with no XP", () => {
    render();

    expect(screen.getByText("Level 1")).toBeInTheDocument();
    expect(screen.getByText("0 / 100 XP")).toBeInTheDocument();
  });

  it("awards 10 XP per completed lesson", () => {
    render({ completedCount: 4 });

    expect(screen.getByText("40 / 100 XP")).toBeInTheDocument();
    expect(screen.getByText("Level 1")).toBeInTheDocument();
  });

  it("levels up every 100 XP and shows the remainder into the level", () => {
    // 12 lessons = 120 XP → level 2, 20 XP into it.
    render({ completedCount: 12 });

    expect(screen.getByText("Level 2")).toBeInTheDocument();
    expect(screen.getByText("20 / 100 XP")).toBeInTheDocument();
  });
});

describe("MomentumPanel — badges", () => {
  it("locks every badge for a learner with no progress", () => {
    render();

    // The tile shows earned/total; six badges, none earned. (A bare getByText("0")
    // would also match the streak tile's 0.)
    expect(screen.getByText("/ 6")).toBeInTheDocument();
    expect(screen.getByText("6 more to unlock")).toBeInTheDocument();
  });

  it("names every badge in the row, earned or not", () => {
    render();

    for (const name of [
      "First lesson",
      "5-day streak",
      "50 lessons done",
      "First course completed",
      "3 courses completed",
      "First certificate",
    ]) {
      expect(screen.getByLabelText(name)).toBeInTheDocument();
    }
  });

  it("earns the first-lesson badge on a single completion", () => {
    render({ completedCount: 1 });

    expect(screen.getByText("5 more to unlock")).toBeInTheDocument();
  });

  it("earns the lesson, course and certificate milestones together", () => {
    render({
      completedCount: 50,
      coursesCompletedCount: 3,
      certificateCount: 1,
    });

    // firstLesson + lessons50 + firstCourse + courses3 + firstCertificate = 5.
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("1 more to unlock")).toBeInTheDocument();
  });

  it("hides the locked-count line once every badge is earned", async () => {
    render({
      completedAtISO: lastNDays(5),
      completedCount: 50,
      coursesCompletedCount: 3,
      certificateCount: 1,
    });

    await waitFor(() => expect(screen.queryByText(/more to unlock/)).not.toBeInTheDocument());
    expect(screen.getByText("6")).toBeInTheDocument();
  });
});

/**
 * The streak uses the viewer's LOCAL calendar days, so it is computed after mount
 * to keep SSR and the first client render in agreement (no hydration mismatch).
 */
describe("MomentumPanel — streak", () => {
  it("shows no streak for a learner who has completed nothing", async () => {
    render();

    await waitFor(() => expect(screen.getByText("Record: 0 days")).toBeInTheDocument());
    expect(screen.getByText("Day streak")).toBeInTheDocument();
  });

  it("counts consecutive local days up to today", async () => {
    render({ completedAtISO: lastNDays(3), completedCount: 3 });

    await waitFor(() => expect(screen.getByText("Record: 3 days")).toBeInTheDocument());
  });

  it("earns the 5-day-streak badge once the streak reaches five", async () => {
    render({ completedAtISO: lastNDays(5), completedCount: 5 });

    // firstLesson + streak5 = 2 earned.
    await waitFor(() => expect(screen.getByText("4 more to unlock")).toBeInTheDocument());
  });

  it("does not earn the streak badge on four consecutive days", async () => {
    render({ completedAtISO: lastNDays(4), completedCount: 4 });

    await waitFor(() => expect(screen.getByText("Record: 4 days")).toBeInTheDocument());
    // Only firstLesson is earned.
    expect(screen.getByText("5 more to unlock")).toBeInTheDocument();
  });

  it("counts several completions on the same day as one streak day", async () => {
    const today = new Date();
    today.setHours(9, 0, 0, 0);
    const later = new Date();
    later.setHours(21, 0, 0, 0);

    render({ completedAtISO: [today.toISOString(), later.toISOString()], completedCount: 2 });

    await waitFor(() => expect(screen.getByText("Record: 1 days")).toBeInTheDocument());
  });
});

describe("MomentumPanel — chrome", () => {
  it("renders its heading", () => {
    render();

    expect(screen.getByText("Your momentum")).toBeInTheDocument();
    expect(screen.getByText("Momentum")).toBeInTheDocument();
  });
});
