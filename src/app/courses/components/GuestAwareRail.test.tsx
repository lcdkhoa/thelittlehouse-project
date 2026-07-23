import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuestSessionProvider } from "@/contexts/GuestSessionContext";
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
      lock: { locked: false, reasons: [], hasPassword: false, availableFrom: null, availableUntil: null },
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
      <GuestSessionProvider courseId="c1" isGuest>
        <GuestAwareRail {...railProps} />
      </GuestSessionProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("rail")).toHaveTextContent("a:COMPLETED,b:NOT_STARTED"),
    );
  });

  it("passes the server data straight through for a real user", () => {
    render(
      <GuestSessionProvider courseId="c1" isGuest={false}>
        <GuestAwareRail {...railProps} />
      </GuestSessionProvider>,
    );
    expect(screen.getByTestId("rail")).toHaveTextContent("a:NOT_STARTED,b:NOT_STARTED");
  });
});
