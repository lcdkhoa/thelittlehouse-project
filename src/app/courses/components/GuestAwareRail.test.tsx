import { beforeEach, describe, expect, it, vi } from "vitest";
import { SimulationSessionProvider } from "@/contexts/SimulationSessionContext";
import type { PlayerModule } from "@/utils/get-course-player";
import { render, screen, waitFor } from "../../../../test/render";
import GuestAwareRail from "./GuestAwareRail";

// Capture the module statuses PlayerRail receives so we can assert the overlay.
vi.mock("./PlayerRail", () => ({
  default: ({ modules }: { modules: PlayerModule[] }) => (
    <div data-testid="rail">
      {modules.flatMap((m) => m.lessons.map((l) => `${l.id}:${l.status}`)).join(",")}
    </div>
  ),
}));

function makeModules(): PlayerModule[] {
  const lessons = [
    { id: "a", status: "NOT_STARTED" },
    { id: "b", status: "NOT_STARTED" },
  ] as PlayerModule["lessons"];
  return [
    {
      id: "m1",
      title: "M1",
      summary: null,
      sortOrder: 0,
      lock: {
        locked: false,
        reasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
      },
      groups: [{ id: null, title: null, lessons }],
      lessons,
    },
  ];
}

const railProps = {
  modules: makeModules(),
  currentLessonId: null,
  courseSlug: "s",
  courseTitle: "C",
};

beforeEach(() => localStorage.clear());

describe("GuestAwareRail (D-237)", () => {
  it("overlays the guest's localStorage completion onto the rail", async () => {
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["a"], quizScores: {} }),
    );
    render(
      <SimulationSessionProvider courseId="c1" mode="guest">
        <GuestAwareRail {...railProps} />
      </SimulationSessionProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("rail")).toHaveTextContent("a:COMPLETED,b:NOT_STARTED"),
    );
  });

  it("passes the server data straight through for a real user", () => {
    render(
      <SimulationSessionProvider courseId="c1" mode={null}>
        <GuestAwareRail {...railProps} />
      </SimulationSessionProvider>,
    );
    expect(screen.getByTestId("rail")).toHaveTextContent("a:NOT_STARTED,b:NOT_STARTED");
  });

  // ── Mô phỏng học sinh chặt (D-349) ─────────────────────────────────────────
  it("dùng tiến độ của phiên mô phỏng, đọc từ namespace sim-*", async () => {
    localStorage.setItem(
      "sim-progress:c1",
      JSON.stringify({ completedLessonIds: ["b"], quizScores: {} }),
    );
    render(
      <SimulationSessionProvider courseId="c1" mode="simulate">
        <GuestAwareRail {...railProps} />
      </SimulationSessionProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("rail")).toHaveTextContent("a:NOT_STARTED,b:COMPLETED"),
    );
  });

  it("THAY THẾ chứ không phủ chồng: dấu ✓ cũ từ server bị phiên mô phỏng rỗng xoá đi", async () => {
    // Giáo viên có thể có LessonProgress cũ trên chính khóa của mình. Nếu adapter
    // chỉ phủ chồng thì "Bắt đầu lại" không bao giờ xoá được dấu ✓ đó.
    const withServerProgress = makeModules();
    withServerProgress[0].lessons[0].status = "COMPLETED";
    withServerProgress[0].groups[0].lessons[0].status = "COMPLETED";

    render(
      <SimulationSessionProvider courseId="c1" mode="simulate">
        <GuestAwareRail {...railProps} modules={withServerProgress} />
      </SimulationSessionProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("rail")).toHaveTextContent("a:NOT_STARTED,b:NOT_STARTED"),
    );
  });
});
