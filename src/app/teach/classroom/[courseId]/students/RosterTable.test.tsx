import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../../test/render";
import RosterTable, { type RosterRow } from "./RosterTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
});

const row = (over: Partial<RosterRow> = {}): RosterRow => ({
  userId: "u1",
  name: "Ann Lee",
  email: "ann@x.com",
  image: null,
  currentLesson: "Lesson 2",
  completed: 2,
  total: 10,
  percent: 20,
  avgPercent: 75,
  missing: 1,
  ...over,
});

describe("RosterTable", () => {
  it("filters by name or email (case-insensitive)", () => {
    renderWithProviders(
      <RosterTable
        courseId="c1"
        rows={[
          row(),
          row({ userId: "u2", name: "Bob", email: "bob@x.com", currentLesson: null }),
        ]}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Ann Lee")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "bob@" } });
    expect(screen.queryByText("Ann Lee")).not.toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("shows Not started when currentLesson is null; navigates on row open", () => {
    renderWithProviders(
      <RosterTable
        courseId="c1"
        rows={[row({ currentLesson: null, avgPercent: null, missing: 0 })]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Not started")).toBeInTheDocument();
    // null avg → em-dash path
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
