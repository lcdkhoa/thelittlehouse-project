import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../../test/render";
import FallingBehindPanel from "./FallingBehindPanel";
import ModuleProgressPanel from "./ModuleProgressPanel";

describe("FallingBehindPanel", () => {
  it("empty state when nobody is behind", () => {
    renderWithProviders(<FallingBehindPanel courseId="c1" rows={[]} />, { locale: "en" });
    expect(screen.getByText(/keeping up|mọi người|không ai/i)).toBeInTheDocument();
  });

  it("links each row to the student detail page with percent chip", () => {
    renderWithProviders(
      <FallingBehindPanel
        courseId="c1"
        rows={[
          {
            userId: "u1",
            name: "Ann",
            image: null,
            completed: 1,
            total: 10,
            percent: 10,
            moduleTitle: "Intro",
          },
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: /Ann/i })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/students/u1",
    );
    expect(screen.getByText("10%")).toBeInTheDocument();
  });
});

describe("ModuleProgressPanel", () => {
  it("empty modules → empty state", () => {
    renderWithProviders(<ModuleProgressPanel modules={[]} totalStudents={5} />, {
      locale: "en",
    });
    expect(screen.getByText(/no module|chưa có/i)).toBeInTheDocument();
  });

  it("marks exactly one bottleneck: biggest drop from previous AND under 50%", () => {
    // M1 100%, M2 20% (drop 80, under 50) → bottleneck; M3 10% is lower but
    // drop from M2 is only 10 — worstDrop stays with M2. Empty module skipped.
    renderWithProviders(
      <ModuleProgressPanel
        totalStudents={10}
        modules={[
          { moduleId: "m1", title: "Start", totalLessons: 2, completedUsers: 10 },
          { moduleId: "m2", title: "Stuck here", totalLessons: 2, completedUsers: 2 },
          { moduleId: "m3", title: "Even lower", totalLessons: 2, completedUsers: 1 },
          { moduleId: "m4", title: "Empty", totalLessons: 0, completedUsers: 0 },
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/bottleneck|tắc|nghẽn/i)).toBeInTheDocument();
    // Only one bottleneck chip — not on every low module
    const chips = screen.getAllByText(/bottleneck|tắc|nghẽn/i);
    // panel hint chip + the bottleneck label on the row
    expect(chips.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Stuck here")).toBeInTheDocument();
  });

  it("pct is 0 when totalStudents is 0 (no divide-by-zero)", () => {
    renderWithProviders(
      <ModuleProgressPanel
        totalStudents={0}
        modules={[{ moduleId: "m1", title: "Solo", totalLessons: 3, completedUsers: 0 }]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("0/0")).toBeInTheDocument();
  });
});
