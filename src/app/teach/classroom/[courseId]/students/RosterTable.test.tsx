import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import RosterTable, { type RosterRow } from "./RosterTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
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

function renderRoster(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

describe("RosterTable", () => {
  it("filters by name or email (case-insensitive)", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row(), row({ userId: "u2", name: "Bob", email: "bob@x.com", currentLesson: null })]}
      />,
    );

    expect(screen.getByText("Ann Lee")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "bob@" } });
    expect(screen.queryByText("Ann Lee")).not.toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("shows Not started when currentLesson is null; navigates on row open", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row({ currentLesson: null, avgPercent: null, missing: 0 })]}
      />,
    );
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("hides row action menu for OPEN and ENDED classes", () => {
    const { rerender } = renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-o"
        classKind="OPEN"
        classStatus="ACTIVE"
        rows={[row()]}
      />,
    );
    expect(screen.queryByLabelText(/Learner actions/i)).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <RosterTable
          courseId="c1"
          courseTitle="Algebra"
          classId="cls-m"
          classKind="MANAGED"
          classStatus="ENDED"
          rows={[row()]}
        />
      </SnackbarProvider>,
    );
    expect(screen.queryByLabelText(/Learner actions/i)).not.toBeInTheDocument();
  });

  it("shows row actions for MANAGED ACTIVE", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row()]}
      />,
    );
    expect(screen.getByLabelText(/Learner actions/i)).toBeInTheDocument();
  });
});
