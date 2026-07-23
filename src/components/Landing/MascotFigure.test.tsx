import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "../../../test/render";
import MascotFigure from "./MascotFigure";

beforeAll(() => {
  // jsdom implements neither play() nor pause(); MascotVideo calls both.
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
});

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

describe("MascotFigure", () => {
  it("plays the given clip under the given accessible label", () => {
    render(<MascotFigure src="/clips/custom.webm" label="Cô giáo" />);
    const video = screen.getByLabelText("Cô giáo");
    expect(video.tagName).toBe("VIDEO");
    // objectFit: contain — she is framed, never cropped.
    expect(video).toHaveStyle({ objectFit: "contain" });
  });

  it("falls back to the default clip + label when none are given", () => {
    render(<MascotFigure />);
    expect(screen.getByLabelText("Mascot")).toBeInTheDocument();
  });
});
