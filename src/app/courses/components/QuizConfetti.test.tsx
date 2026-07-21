import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import QuizConfetti from "./QuizConfetti";

afterEach(() => {
  vi.restoreAllMocks();
  // Clear any matchMedia stub between cases.
  // @ts-expect-error — deleting the test stub is fine.
  delete window.matchMedia;
});

describe("QuizConfetti", () => {
  it("renders a burst of pieces when active and motion is allowed", async () => {
    renderWithProviders(<QuizConfetti active pieces={10} />);
    const overlay = await screen.findByTestId("quiz-confetti");
    // One child per requested piece.
    expect(overlay.childElementCount).toBe(10);
  });

  it("renders nothing when inactive", () => {
    renderWithProviders(<QuizConfetti active={false} />);
    expect(screen.queryByTestId("quiz-confetti")).toBeNull();
  });

  it("renders nothing and calls onDone when the viewer prefers reduced motion", async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof matchMedia;
    const onDone = vi.fn();
    renderWithProviders(<QuizConfetti active onDone={onDone} />);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.queryByTestId("quiz-confetti")).toBeNull();
  });
});
