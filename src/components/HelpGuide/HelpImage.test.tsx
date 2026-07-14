import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpImage from "./HelpImage";

vi.mock("./imageExists.generated", () => ({
  IMAGE_EXISTS: new Set(["vi/quiz/quiz-lesson-editor", "vi/quiz/question-type-picker"]),
}));

vi.mock("./imageSpots.generated", () => ({
  IMAGE_SPOTS: {
    "vi/quiz/question-type-picker": [{ x: 0.4, y: 0.2, w: 0.2, h: 0.1 }],
  },
}));

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;
let observerCallbacks: ObserverCallback[] = [];

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

function stubIntersectionObserver() {
  observerCallbacks = [];
  class FakeIntersectionObserver {
    constructor(callback: ObserverCallback) {
      observerCallbacks.push(callback);
    }
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
}

function intersect(isIntersecting: boolean) {
  act(() => {
    observerCallbacks.forEach((cb) => cb([{ isIntersecting } as IntersectionObserverEntry]));
  });
}

describe("<HelpImage />", () => {
  beforeEach(() => {
    stubMatchMedia(false);
    stubIntersectionObserver();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("renders the screenshot from /images/help with its alt text", () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />, {
      locale: "vi",
    });

    const image = screen.getByRole("img", { name: "Quiz lesson editor" });
    expect(image.getAttribute("src")).toContain("vi%2Fquiz%2Fquiz-lesson-editor");
  });

  it("falls back to the Vietnamese screenshot when the current locale has none", () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />, {
      locale: "en",
    });

    const image = screen.getByRole("img", { name: "Quiz lesson editor" });
    expect(image.getAttribute("src")).toContain("vi%2Fquiz%2Fquiz-lesson-editor");
  });

  it("enlarges the screenshot in a dialog when clicked", async () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("announces the zoomed dialog's name as an image preview, not the close label", async () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog", { name: "Image preview" })).toBeInTheDocument();
  });

  it("renders no spotlight when the resolved image has no spot entry", () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />, {
      locale: "vi",
    });

    expect(screen.queryByTestId("help-image-spotlight")).not.toBeInTheDocument();
  });

  it("reveals the spotlight only after the image scrolls into view", () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />, {
      locale: "vi",
    });

    const spotlight = screen.getByTestId("help-image-spotlight");
    expect(spotlight).toHaveStyle({ opacity: "0" });

    intersect(true);

    expect(spotlight).toHaveStyle({ opacity: "1" });
  });

  it("shows the spotlight immediately when the user prefers reduced motion", () => {
    stubMatchMedia(true);

    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />, {
      locale: "vi",
    });

    expect(screen.getByTestId("help-image-spotlight")).toHaveStyle({ opacity: "1" });
  });
});
