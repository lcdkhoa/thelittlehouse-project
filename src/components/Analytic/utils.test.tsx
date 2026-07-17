import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GA4Event } from "./types";

/**
 * `utils.ts` reads NEXT_PUBLIC_GA_MEASUREMENT_ID and computes `analyticsEnabled`
 * at MODULE LOAD, and keeps `_initialized` in module scope. So every test loads a
 * fresh copy via `vi.resetModules()` + dynamic import with the env already stubbed —
 * a top-level static import would freeze one env for the whole file.
 */

const ga = vi.hoisted(() => ({
  initialize: vi.fn(),
  send: vi.fn(),
  event: vi.fn(),
}));

vi.mock("react-ga4", () => ({ default: ga }));

/** Load utils.ts fresh with the given measurement id (empty = analytics off). */
async function loadUtils(measurementId: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", measurementId);
  return import("./utils");
}

/** The common case: analytics configured AND initGA() already called. */
async function loadInitialized() {
  const utils = await loadUtils("G-TEST123");
  utils.initGA();
  ga.initialize.mockClear();
  return utils;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("analyticsEnabled / initGA", () => {
  it("is disabled and never initializes GA when no measurement id is set", async () => {
    const utils = await loadUtils("");
    expect(utils.analyticsEnabled).toBe(false);

    utils.initGA();

    expect(ga.initialize).not.toHaveBeenCalled();
  });

  it("is enabled and initializes GA in testMode outside production", async () => {
    const utils = await loadUtils("G-TEST123");
    expect(utils.analyticsEnabled).toBe(true);

    utils.initGA();

    // NODE_ENV is "test" under vitest → testMode true, so no real hit is sent.
    expect(ga.initialize).toHaveBeenCalledWith("G-TEST123", { testMode: true });
  });

  it("initializes only once even when initGA is called repeatedly", async () => {
    const utils = await loadUtils("G-TEST123");

    utils.initGA();
    utils.initGA();
    utils.initGA();

    expect(ga.initialize).toHaveBeenCalledTimes(1);
  });
});

describe("no-op guard while analytics is off", () => {
  it("swallows every call when there is no measurement id", async () => {
    const utils = await loadUtils("");

    utils.logPageView();
    utils.logEvent("cat", "act");
    utils.logGA4Event(GA4Event.SHARE, { method: "copy_link" });
    utils.trackLessonView({ content_id: "l1" });
    utils.trackQuizStart({ quiz_id: "q1" });

    expect(ga.send).not.toHaveBeenCalled();
    expect(ga.event).not.toHaveBeenCalled();
  });

  it("swallows calls when configured but initGA() was never called", async () => {
    // `isReady()` needs BOTH a measurement id and _initialized — a helper fired
    // before init must not throw or send.
    const utils = await loadUtils("G-TEST123");

    utils.logPageView();
    utils.trackLessonComplete({ content_id: "l1" });

    expect(ga.send).not.toHaveBeenCalled();
    expect(ga.event).not.toHaveBeenCalled();
  });
});

describe("logPageView / logEvent / logGA4Event", () => {
  it("sends a pageview hit for the current path", async () => {
    const utils = await loadInitialized();
    window.history.pushState({}, "", "/courses/toan-6");

    utils.logPageView();

    expect(ga.send).toHaveBeenCalledWith({ hitType: "pageview", page: "/courses/toan-6" });
  });

  it("sends a legacy UA-style event with its label", async () => {
    const utils = await loadInitialized();

    utils.logEvent("learning", "click", "toc");

    expect(ga.event).toHaveBeenCalledWith({ category: "learning", action: "click", label: "toc" });
  });

  it("sends a legacy event with an undefined label when none is given", async () => {
    const utils = await loadInitialized();

    utils.logEvent("learning", "click");

    expect(ga.event).toHaveBeenCalledWith({
      category: "learning",
      action: "click",
      label: undefined,
    });
  });

  it("sends a GA4-style event with its params", async () => {
    const utils = await loadInitialized();

    utils.logGA4Event(GA4Event.LANGUAGE_SWITCH, { from: "vi", to: "en" });

    expect(ga.event).toHaveBeenCalledWith("language_switch", { from: "vi", to: "en" });
  });

  it("sends a GA4-style event with no params at all", async () => {
    const utils = await loadInitialized();

    utils.logGA4Event(GA4Event.SESSION_START);

    expect(ga.event).toHaveBeenCalledWith("session_start", undefined);
  });
});

/**
 * Every `track*` helper is a typed wrapper that must map to its own GA4Event name.
 * A copy-paste slip (two helpers firing the same event) is exactly what this table
 * catches — the params are passed straight through.
 */
describe("typed track* helpers map to the right GA4 event name", () => {
  const lesson = { content_id: "/courses/toan-6/bai-1", title: "Bài 1" };
  const progress = { content_id: "/courses/toan-6/bai-1", percent: 50 };
  const quiz = { quiz_id: "q1" };
  const aid = { content_id: "/courses/toan-6/bai-1", anchor: "muc-2" };

  const cases: [
    name: string,
    call: (u: typeof import("./utils")) => void,
    event: GA4Event,
    params: object,
  ][] = [
    ["trackLessonView", (u) => u.trackLessonView(lesson), GA4Event.LESSON_VIEW, lesson],
    ["trackLessonStart", (u) => u.trackLessonStart(lesson), GA4Event.LESSON_START, lesson],
    ["trackLessonComplete", (u) => u.trackLessonComplete(lesson), GA4Event.LESSON_COMPLETE, lesson],
    [
      "trackLessonProgress",
      (u) => u.trackLessonProgress(progress),
      GA4Event.LESSON_PROGRESS,
      progress,
    ],
    [
      "trackReadingProgress",
      (u) => u.trackReadingProgress(progress),
      GA4Event.READING_PROGRESS,
      progress,
    ],
    ["trackQuizStart", (u) => u.trackQuizStart(quiz), GA4Event.QUIZ_START, quiz],
    [
      "trackQuizAnswer",
      (u) => u.trackQuizAnswer({ quiz_id: "q1", question_id: "x", is_correct: true }),
      GA4Event.QUIZ_ANSWER,
      { quiz_id: "q1", question_id: "x", is_correct: true },
    ],
    ["trackQuizSubmit", (u) => u.trackQuizSubmit(quiz), GA4Event.QUIZ_SUBMIT, quiz],
    [
      "trackQuizComplete",
      (u) => u.trackQuizComplete({ quiz_id: "q1", score: 8, total: 10 }),
      GA4Event.QUIZ_COMPLETE,
      { quiz_id: "q1", score: 8, total: 10 },
    ],
    ["trackQuizRetry", (u) => u.trackQuizRetry(quiz), GA4Event.QUIZ_RETRY, quiz],
    ["trackBookmarkAdd", (u) => u.trackBookmarkAdd(aid), GA4Event.BOOKMARK_ADD, aid],
    ["trackBookmarkRemove", (u) => u.trackBookmarkRemove(aid), GA4Event.BOOKMARK_REMOVE, aid],
    ["trackNoteCreate", (u) => u.trackNoteCreate(aid), GA4Event.NOTE_CREATE, aid],
    ["trackHighlightCreate", (u) => u.trackHighlightCreate(aid), GA4Event.HIGHLIGHT_CREATE, aid],
    ["trackGlossaryLookup", (u) => u.trackGlossaryLookup(aid), GA4Event.GLOSSARY_LOOKUP, aid],
    [
      "trackLearningSearch",
      (u) => u.trackLearningSearch({ search_term: "hình học", result_count: 3 }),
      GA4Event.LEARNING_SEARCH,
      { search_term: "hình học", result_count: 3 },
    ],
    [
      "trackContentShare",
      (u) => u.trackContentShare({ content_id: "c1", method: "copy_link" }),
      GA4Event.SHARE,
      { content_id: "c1", method: "copy_link" },
    ],
    [
      "trackCourseEnroll",
      (u) => u.trackCourseEnroll({ course_id: "c1" }),
      GA4Event.COURSE_ENROLL,
      { course_id: "c1" },
    ],
    [
      "trackPathStart",
      (u) => u.trackPathStart({ path_id: "p1" }),
      GA4Event.PATH_START,
      { path_id: "p1" },
    ],
    [
      "trackPathComplete",
      (u) => u.trackPathComplete({ path_id: "p1" }),
      GA4Event.PATH_COMPLETE,
      { path_id: "p1" },
    ],
    [
      "trackCertificateEarn",
      (u) => u.trackCertificateEarn({ course_id: "c1" }),
      GA4Event.CERTIFICATE_EARN,
      { course_id: "c1" },
    ],
  ];

  it.each(cases)("%s fires %s", async (_name, call, event, params) => {
    const utils = await loadInitialized();

    call(utils);

    expect(ga.event).toHaveBeenCalledTimes(1);
    expect(ga.event).toHaveBeenCalledWith(event, params);
  });

  it("gives every helper a distinct event name", () => {
    const names = cases.map(([, , event]) => event);
    // trackContentShare/trackLearningSearch aside, a duplicate here means two
    // helpers report as the same event and their data merges in GA.
    expect(new Set(names).size).toBe(names.length);
  });
});
