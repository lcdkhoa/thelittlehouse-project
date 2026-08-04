import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MascotVideo from "./MascotVideo";

/** The landing mascot clip: source-type detection, fallback chain, reduced motion. */

beforeAll(() => {
  // jsdom implements neither play() nor pause(); the component calls both.
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

const source = () => document.querySelector("source") as HTMLSourceElement;

describe("MascotVideo", () => {
  it("renders an mp4 source by default and plays", () => {
    render(<MascotVideo src="https://cdn/clip.mp4" />);
    expect(source().getAttribute("type")).toBe("video/mp4");
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it("detects a webm source type (with a query string)", () => {
    render(<MascotVideo src="https://cdn/clip.webm?v=2" />);
    expect(source().getAttribute("type")).toBe("video/webm");
  });

  it("falls back to fallbackSrc when the primary source errors", () => {
    render(<MascotVideo src="https://cdn/primary.mp4" fallbackSrc="https://cdn/fallback.webm" />);
    fireEvent.error(document.querySelector("video")!);
    expect(source().getAttribute("src")).toBe("https://cdn/fallback.webm");
    expect(source().getAttribute("type")).toBe("video/webm");
  });

  it("renders nothing and calls onUnavailable when the fallback also errors", () => {
    const onUnavailable = vi.fn();
    render(
      <MascotVideo src="https://cdn/only.mp4" fallbackSrc={null} onUnavailable={onUnavailable} />,
    );
    fireEvent.error(document.querySelector("video")!);
    expect(document.querySelector("video")).toBeNull();
    expect(onUnavailable).toHaveBeenCalled();
  });

  // `HTMLMediaElement.play()` only became promise-returning later in the spec —
  // jsdom (and old Safari) still return undefined. Chaining `.catch` on that
  // throws and takes the whole page down, which is exactly what happened when
  // the auth split-panel started mounting this clip on every auth route.
  it("survives a play() that returns undefined instead of a promise", () => {
    window.HTMLMediaElement.prototype.play = vi.fn(
      () => undefined,
    ) as unknown as () => Promise<void>;
    expect(() => render(<MascotVideo src="https://cdn/clip.mp4" />)).not.toThrow();
    expect(screen.getByLabelText("Mascot")).toBeInTheDocument();
    window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  });

  it("holds the first frame (pause) when the visitor prefers reduced motion", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
    render(<MascotVideo src="https://cdn/clip.mp4" />);
    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(screen.getByLabelText("Mascot")).toBeInTheDocument();
  });
});
