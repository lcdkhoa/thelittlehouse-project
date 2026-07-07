import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Analytic/utils — GA4 wrappers that no-op unless a measurement ID is configured.
 * In tests NEXT_PUBLIC_GA_MEASUREMENT_ID is unset, so every helper is a safe
 * no-op and never touches ReactGA. We mock react-ga4 to assert that.
 */

vi.mock("react-ga4", () => ({
  default: { initialize: vi.fn(), send: vi.fn(), event: vi.fn() },
}));

import ReactGA from "react-ga4";
import {
  analyticsEnabled,
  initGA,
  logEvent,
  logGA4Event,
  logPageView,
  trackLessonComplete,
  trackQuizSubmit,
} from "./utils";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Analytic/utils (analytics disabled)", () => {
  it("reports analytics disabled with no measurement ID", () => {
    expect(analyticsEnabled).toBe(false);
  });

  it("initGA does not initialize ReactGA when disabled", () => {
    initGA();
    expect(ReactGA.initialize).not.toHaveBeenCalled();
  });

  it("logPageView / logEvent / logGA4Event are no-ops", () => {
    logPageView();
    logEvent("cat", "act", "lbl");
    logGA4Event("some_event", { a: 1 } as never);
    expect(ReactGA.send).not.toHaveBeenCalled();
    expect(ReactGA.event).not.toHaveBeenCalled();
  });

  it("typed education helpers are safe no-ops", () => {
    expect(() => {
      trackLessonComplete({ lessonId: "l1" } as never);
      trackQuizSubmit({ quizId: "q1" } as never);
    }).not.toThrow();
    expect(ReactGA.event).not.toHaveBeenCalled();
  });
});
