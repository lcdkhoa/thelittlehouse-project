import { describe, expect, it } from "vitest";
import type { PlayerLesson, PlayerModule } from "./get-course-player";
import { redactForTrial, trialEnrollHref } from "./trial-redact";

const baseLesson = (id: string, over: Partial<PlayerLesson> = {}): PlayerLesson => ({
  id,
  title: `Lesson ${id}`,
  type: "VIDEO",
  sortOrder: 0,
  sectionId: null,
  optional: false,
  estimatedMinutes: 5,
  videoUrl: `https://video.example.com/${id}`,
  bunnyVideoId: `bunny-${id}`,
  audioUrl: `https://audio.example.com/${id}`,
  audioTranscript: `Transcript of ${id}`,
  completionRule: "VIEW",
  completionThreshold: null,
  completionEnforced: false,
  status: "LOCKED",
  attachments: [
    {
      id: `att-${id}`,
      name: `File ${id}`,
      fileName: `file-${id}.pdf`,
      mime: "application/pdf",
      sizeBytes: 1024,
    },
  ],
  lock: {
    locked: false,
    scope: "lesson",
    targetId: id,
    availableFrom: null,
    availableUntil: null,
    passwordRequired: false,
  },
  ...over,
});

describe("redactForTrial", () => {
  it("bài học thử giữ nguyên, bài khác bị xoá trường ở cả groups.lessons và lessons", () => {
    const lTrial = baseLesson("l-trial");
    const lOther1 = baseLesson("l-other1");
    const lOther2 = baseLesson("l-other2");

    const modules: PlayerModule[] = [
      {
        id: "m1",
        title: "Module 1",
        summary: null,
        sortOrder: 0,
        lock: { locked: false, availableFrom: null, availableUntil: null, passwordRequired: false },
        groups: [
          {
            id: null,
            title: null,
            lock: null,
            lessons: [lTrial, lOther1],
          },
          {
            id: "sec1",
            title: "Section 1",
            lock: null,
            lessons: [lOther2],
          },
        ],
        lessons: [lTrial, lOther1, lOther2],
      },
    ];

    const redacted = redactForTrial(modules, "l-trial");

    // Module 1 lessons
    const redLessons = redacted[0].lessons;
    expect(redLessons[0]).toEqual(lTrial);

    expect(redLessons[1].id).toBe("l-other1");
    expect(redLessons[1].videoUrl).toBeNull();
    expect(redLessons[1].bunnyVideoId).toBeNull();
    expect(redLessons[1].audioUrl).toBeNull();
    expect(redLessons[1].audioTranscript).toBeNull();
    expect(redLessons[1].attachments).toEqual([]);

    expect(redLessons[2].id).toBe("l-other2");
    expect(redLessons[2].videoUrl).toBeNull();
    expect(redLessons[2].bunnyVideoId).toBeNull();
    expect(redLessons[2].audioUrl).toBeNull();
    expect(redLessons[2].audioTranscript).toBeNull();
    expect(redLessons[2].attachments).toEqual([]);

    // Groups lessons also redacted
    const redGroups = redacted[0].groups;
    expect(redGroups[0].lessons[0]).toEqual(lTrial);
    expect(redGroups[0].lessons[1].videoUrl).toBeNull();
    expect(redGroups[0].lessons[1].attachments).toEqual([]);
    expect(redGroups[1].lessons[0].videoUrl).toBeNull();
    expect(redGroups[1].lessons[0].attachments).toEqual([]);
  });
});

describe("trialEnrollHref", () => {
  it("trỏ về /login?next=<encoded>", () => {
    expect(trialEnrollHref("toan-10")).toBe("/login?next=%2Fcourses%2Ftoan-10");
  });
});
