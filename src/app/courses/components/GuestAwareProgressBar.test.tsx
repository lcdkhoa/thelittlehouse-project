import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuestSessionProvider } from "@/contexts/GuestSessionContext";
import { render, screen, waitFor } from "../../../../test/render";
import GuestAwareProgressBar from "./GuestAwareProgressBar";

vi.mock("./PlayerProgressBar", () => ({
  default: ({
    completed,
    total,
    byType,
  }: {
    completed: number;
    total: number;
    byType: { type: string; total: number; completed: number }[];
  }) => (
    <div data-testid="bar">
      {completed}/{total}|{byType.map((b) => `${b.type}:${b.completed}/${b.total}`).join(",")}
    </div>
  ),
}));

const lessonIndex = [
  { id: "r1", type: "READING" },
  { id: "r2", type: "READING" },
  { id: "q1", type: "QUIZ" },
];

const props = {
  completed: 0,
  total: 3,
  byType: [] as { type: string; total: number; completed: number }[],
  lessonIndex,
};

beforeEach(() => localStorage.clear());

describe("GuestAwareProgressBar (D-237)", () => {
  it("recomputes completed/total/by-type from the guest's localStorage set", async () => {
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["r1", "q1"], quizScores: {} }),
    );
    render(
      <GuestSessionProvider courseId="c1" isGuest>
        <GuestAwareProgressBar {...props} />
      </GuestSessionProvider>,
    );
    // 2 of 3 done; READING 1/2, QUIZ 1/1 — ordered READING → QUIZ (server order).
    await waitFor(() =>
      expect(screen.getByTestId("bar")).toHaveTextContent("2/3|READING:1/2,QUIZ:1/1"),
    );
  });

  it("passes the server aggregates straight through for a real user", () => {
    render(
      <GuestSessionProvider courseId="c1" isGuest={false}>
        <GuestAwareProgressBar {...props} />
      </GuestSessionProvider>,
    );
    expect(screen.getByTestId("bar")).toHaveTextContent("0/3|");
  });
});
