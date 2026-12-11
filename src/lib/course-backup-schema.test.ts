import { describe, expect, it } from "vitest";
import { BACKUP_VERSION, courseBackupSchema } from "./course-backup-schema";

const ok = (v: unknown) => courseBackupSchema.safeParse(v).success;

// ─── Fixtures ───────────────────────────────────────────────────────────────
const validOption = { id: "o1", text: "A", isCorrect: true, sortOrder: 0 };

const validQuestion = {
  id: "qq1",
  prompt: "What?",
  type: "SINGLE_CHOICE",
  points: 1,
  sortOrder: 0,
  data: null,
  options: [validOption],
};

const validQuiz = {
  id: "q1",
  passingScore: 70,
  required: true,
  timeLimitSeconds: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  poolSize: null,
  questions: [validQuestion],
};

const validLesson = {
  id: "l1",
  sectionId: null,
  title: "Lesson",
  type: "READING",
  sortOrder: 0,
  optional: false,
  estimatedMinutes: null,
  videoUrl: null,
  completionRule: "MANUAL",
  completionThreshold: null,
  completionEnforced: false,
};

const validModule = {
  id: "m1",
  title: "Module",
  summary: null,
  sortOrder: 0,
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  sections: [],
  lessons: [validLesson],
};

const validBackup = {
  version: BACKUP_VERSION,
  courseId: "c1",
  courseTitle: "Course",
  exportedAt: "2026-07-06T00:00:00.000Z",
  modules: [validModule],
};

// deep clone so mutations in one case don't leak
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("courseBackupSchema — top level", () => {
  it("BACKUP_VERSION is 1", () => {
    expect(BACKUP_VERSION).toBe(1);
  });

  it("accepts a minimal valid backup", () => {
    expect(ok(validBackup)).toBe(true);
  });

  it("rejects a wrong version literal", () => {
    expect(ok({ ...clone(validBackup), version: 2 })).toBe(false);
  });

  it("rejects a missing courseId", () => {
    const b = clone(validBackup) as Record<string, unknown>;
    delete b.courseId;
    expect(ok(b)).toBe(false);
  });

  it("rejects an empty courseId", () => {
    expect(ok({ ...clone(validBackup), courseId: "" })).toBe(false);
  });

  it("rejects unknown top-level keys (strict)", () => {
    expect(ok({ ...clone(validBackup), extra: 1 })).toBe(false);
  });

  it("rejects more than 100 modules", () => {
    const modules = Array.from({ length: 101 }, (_, i) => ({
      ...clone(validModule),
      id: `m${i}`,
    }));
    expect(ok({ ...clone(validBackup), modules })).toBe(false);
  });
});

describe("courseBackupSchema — module", () => {
  it("rejects an empty module title", () => {
    const b = clone(validBackup);
    b.modules[0].title = "";
    expect(ok(b)).toBe(false);
  });

  it("coerces ISO date strings for availableFrom/Until", () => {
    const b = clone(validBackup) as Record<string, unknown> & typeof validBackup;
    b.modules[0].availableFrom = "2026-07-01T00:00:00.000Z" as unknown as null;
    const parsed = courseBackupSchema.parse(b);
    expect(parsed.modules[0].availableFrom).toBeInstanceOf(Date);
  });

  it("rejects an unknown key on a module (strict)", () => {
    const b = clone(validBackup) as unknown as {
      modules: Record<string, unknown>[];
    } & typeof validBackup;
    (b.modules[0] as Record<string, unknown>).nope = true;
    expect(ok(b)).toBe(false);
  });

  it("rejects more than 50 sections in a module", () => {
    const b = clone(validBackup);
    b.modules[0].sections = Array.from({ length: 51 }, (_, i) => ({
      id: `s${i}`,
      title: "S",
      sortOrder: i,
    }));
    expect(ok(b)).toBe(false);
  });
});

describe("courseBackupSchema — lesson", () => {
  it("accepts each valid lesson type", () => {
    for (const type of ["READING", "VIDEO", "QUIZ", "DISCUSSION", "ASSIGNMENT"]) {
      const b = clone(validBackup);
      b.modules[0].lessons[0].type = type;
      expect(ok(b)).toBe(true);
    }
  });

  it("rejects an invalid lesson type", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0].type = "FOO";
    expect(ok(b)).toBe(false);
  });

  it("rejects a non-positive estimatedMinutes", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0].estimatedMinutes = 0 as unknown as null;
    expect(ok(b)).toBe(false);
  });

  it("rejects an invalid completionRule", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0].completionRule = "NOPE";
    expect(ok(b)).toBe(false);
  });

  it("accepts a null sectionId but rejects an empty-string sectionId", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0].sectionId = "" as unknown as null;
    expect(ok(b)).toBe(false);
  });

  it("accepts opaque content of any shape", () => {
    const b = clone(validBackup) as typeof validBackup;
    (b.modules[0].lessons[0] as Record<string, unknown>).content = { type: "doc", content: [] };
    expect(ok(b)).toBe(true);
  });

  it("rejects a javascript: videoUrl (D-460 H3)", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).videoUrl = "javascript:alert(1)";
    expect(ok(b)).toBe(false);
  });

  it("accepts an https videoUrl and a null videoUrl", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).videoUrl =
      "https://www.youtube.com/watch?v=x";
    expect(ok(b)).toBe(true);
    (b.modules[0].lessons[0] as Record<string, unknown>).videoUrl = null;
    expect(ok(b)).toBe(true);
  });

  it("rejects a data: audioUrl (D-460 H3)", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).audioUrl = "data:audio/mp3;base64,AA";
    expect(ok(b)).toBe(false);
  });

  it("still accepts the existing round-trip fixture", () => {
    expect(ok(clone(validBackup))).toBe(true);
  });
});

describe("courseBackupSchema — quiz + questions + options", () => {
  it("accepts a lesson carrying a valid quiz", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = clone(validQuiz);
    expect(ok(b)).toBe(true);
  });

  it("rejects a passingScore over 100", () => {
    const b = clone(validBackup);
    const quiz = clone(validQuiz);
    quiz.passingScore = 101;
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = quiz;
    expect(ok(b)).toBe(false);
  });

  it("rejects a poolSize below 1", () => {
    const b = clone(validBackup);
    const quiz = clone(validQuiz);
    quiz.poolSize = 0 as unknown as null;
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = quiz;
    expect(ok(b)).toBe(false);
  });

  it("rejects a non-positive question points", () => {
    const b = clone(validBackup);
    const quiz = clone(validQuiz);
    quiz.questions[0].points = 0;
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = quiz;
    expect(ok(b)).toBe(false);
  });

  it("rejects an empty option text", () => {
    const b = clone(validBackup);
    const quiz = clone(validQuiz);
    quiz.questions[0].options[0].text = "";
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = quiz;
    expect(ok(b)).toBe(false);
  });

  it("rejects more than 20 options on a question", () => {
    const b = clone(validBackup);
    const quiz = clone(validQuiz);
    quiz.questions[0].options = Array.from({ length: 21 }, (_, i) => ({
      id: `o${i}`,
      text: "x",
      isCorrect: false,
      sortOrder: i,
    }));
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = quiz;
    expect(ok(b)).toBe(false);
  });

  it("allows a null quiz", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).quiz = null;
    expect(ok(b)).toBe(true);
  });
});

describe("courseBackupSchema — tệp đính kèm (D-329)", () => {
  const validAttachment = {
    id: "a1",
    name: "Syllabus",
    fileName: "syllabus.pdf",
    r2Key: "courses/c1/attachments/abc.pdf",
    mime: "application/pdf",
    sizeBytes: 1024,
    sortOrder: 0,
  };

  it("chấp nhận tệp đính kèm ở cấp bài học", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).attachments = [clone(validAttachment)];
    expect(ok(b)).toBe(true);
  });

  it("chấp nhận tệp cấp khoá học ở gốc file", () => {
    const b = clone(validBackup) as Record<string, unknown> & typeof validBackup;
    b.courseAttachments = [clone(validAttachment)];
    expect(ok(b)).toBe(true);
  });

  it("file backup cũ (không có khoá attachments/courseAttachments) vẫn parse được", () => {
    expect(ok(clone(validBackup))).toBe(true);
  });

  it("từ chối khoá lạ trên attachment (strict)", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).attachments = [
      { ...clone(validAttachment), nope: true },
    ];
    expect(ok(b)).toBe(false);
  });
});

describe("courseBackupSchema — assignment", () => {
  it("accepts a lesson carrying a valid assignment", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).assignment = {
      id: "a1",
      submissionTypes: ["TEXT"],
    };
    expect(ok(b)).toBe(true);
  });

  it("rejects an assignment with no submission type", () => {
    const b = clone(validBackup);
    (b.modules[0].lessons[0] as Record<string, unknown>).assignment = {
      id: "a1",
      submissionTypes: [],
    };
    expect(ok(b)).toBe(false);
  });

  it("T-10: a CHOICE question survives the backup schema with its config intact", () => {
    const b = clone(validBackup);
    const question = {
      id: "q1",
      prompt: "Chọn",
      inputKind: "CHOICE",
      maxPoints: 100,
      choice: {
        multiple: true,
        options: [
          { id: "o1", text: "A" },
          { id: "o2", text: "B" },
        ],
        allowOther: false,
      },
    };
    (b.modules[0].lessons[0] as Record<string, unknown>).assignment = {
      id: "a1",
      maxPoints: 100,
      submissionTypes: ["TEXT"],
      questions: [question],
    };
    const parsed = courseBackupSchema.parse(b);
    const lesson = parsed.modules[0].lessons[0] as { assignment?: { questions?: unknown[] } };
    expect(lesson.assignment?.questions?.[0]).toEqual(question);
  });
});

describe("courseBackupSchema — khoá nhóm / bài (D-410)", () => {
  const lockCols = {
    passwordHash: "salt:hash",
    availableFrom: "2026-10-10T00:00:00.000Z",
    availableUntil: null,
  };

  it("nhận ba cột khoá ở NHÓM và ở BÀI", () => {
    const b = clone(validBackup);
    b.modules[0].sections = [{ id: "s1", title: "S", sortOrder: 0, ...lockCols }] as never;
    b.modules[0].lessons[0] = { ...b.modules[0].lessons[0], ...lockCols } as never;
    expect(ok(b)).toBe(true);
  });

  it("file backup CŨ (không có cột khoá ở nhóm/bài) vẫn hợp lệ", () => {
    const b = clone(validBackup);
    b.modules[0].sections = [{ id: "s1", title: "S", sortOrder: 0 }] as never;
    expect(ok(b)).toBe(true);
  });

  it("vẫn từ chối khoá lạ ở nhóm (strict)", () => {
    const b = clone(validBackup);
    b.modules[0].sections = [{ id: "s1", title: "S", sortOrder: 0, bogus: 1 }] as never;
    expect(ok(b)).toBe(false);
  });

  it("từ chối availableFrom không phải ngày ở bài", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0] = {
      ...b.modules[0].lessons[0],
      availableFrom: "không phải ngày",
    } as never;
    expect(ok(b)).toBe(false);
  });
});

describe("courseBackupSchema — discussionFields", () => {
  it("accepts a backup without discussionFields (older backup)", () => {
    expect(ok(clone(validBackup))).toBe(true);
  });

  it("accepts valid discussionFields and null", () => {
    const b1 = clone(validBackup);
    b1.modules[0].lessons[0] = {
      ...b1.modules[0].lessons[0],
      discussionFields: [{ id: "topic", label: "Topic", kind: "TEXT" }],
    } as never;
    expect(ok(b1)).toBe(true);

    const b2 = clone(validBackup);
    b2.modules[0].lessons[0] = { ...b2.modules[0].lessons[0], discussionFields: null } as never;
    expect(ok(b2)).toBe(true);
  });

  it("rejects an invalid discussionFields shape", () => {
    const b = clone(validBackup);
    b.modules[0].lessons[0] = {
      ...b.modules[0].lessons[0],
      discussionFields: [{ key: "BAD KEY!", label: "", kind: "invalid" }],
    } as never;
    expect(ok(b)).toBe(false);
  });
});
