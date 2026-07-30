import { describe, expect, it } from "vitest";
import {
  evaluateTransfer,
  INTERACTIVE_CLASSIFICATION_TYPES,
  type CourseAdvancedContent,
  type TransferFacts,
} from "./owner-transfer-core";

const noAdvanced: CourseAdvancedContent = {
  quizMedia: false,
  interactiveChart: false,
  interactiveClassification: false,
  questionGroups: false,
  quizRandomPool: false,
};

const generousLimits = {
  maxPrivateCourses: 30,
  storageMaxMb: 5000,
  maxStudentsPerCourse: 100,
  maxActiveStudents: 200,
  coTeachersPerCourse: 5,
};

const allFlagsOn = {
  courseCertificate: true,
  customizeAppearance: true,
  moduleAccessLock: true,
  quizMedia: true,
  interactiveChart: true,
  interactiveClassification: true,
  questionGroups: true,
  quizRandomPool: true,
};

function facts(over: {
  course?: Partial<TransferFacts["course"]>;
  recipient?: Partial<TransferFacts["recipient"]>;
  keepAsCoTeacher?: boolean;
}): TransferFacts {
  return {
    course: {
      visibility: "PUBLIC",
      enrollmentCount: 0,
      classSeats: [],
      coTeacherCount: 0,
      mediaBytes: 0,
      inSeries: false,
      hasShareToken: false,
      certEnabled: false,
      certHasIssuer: false,
      hasModuleLock: false,
      advanced: { ...noAdvanced },
      ownerHasSettings: false,
      ownerBgType: "none",
      ownerThemePreset: null,
      ...over.course,
    },
    recipient: {
      privateCourseCount: 0,
      usedBytes: 0,
      themePreset: null,
      isCoTeacher: false,
      currentSeats: 0,
      limits: { ...generousLimits },
      flags: { ...allFlagsOn },
      ...over.recipient,
      limits: { ...generousLimits, ...over.recipient?.limits },
      flags: { ...allFlagsOn, ...over.recipient?.flags },
    },
    keepAsCoTeacher: over.keepAsCoTeacher ?? true,
  };
}

function codes(ev: ReturnType<typeof evaluateTransfer>) {
  return {
    blockers: ev.blockers.map((b) => b.code),
    warnings: ev.warnings.map((w) => w.code),
    effects: ev.effects,
  };
}

describe("INTERACTIVE_CLASSIFICATION_TYPES (C-10b)", () => {
  it("includes ORDERING alongside CLASSIFICATION (same feature gate as QuizEditor)", () => {
    expect([...INTERACTIVE_CLASSIFICATION_TYPES]).toEqual(["CLASSIFICATION", "ORDERING"]);
  });
});

describe("evaluateTransfer blockers", () => {
  it("C-01: PRIVATE_QUOTA when private course count is at the recipient limit", () => {
    const ev = evaluateTransfer(
      facts({
        course: { visibility: "PRIVATE" },
        recipient: {
          privateCourseCount: 0,
          limits: { maxPrivateCourses: 0 },
        },
      }),
    );
    expect(codes(ev).blockers).toContain("PRIVATE_QUOTA");
    expect(ev.blockers.find((b) => b.code === "PRIVATE_QUOTA")).toMatchObject({
      limit: 0,
      current: 0,
    });
  });

  it("C-02: no PRIVATE_QUOTA for PUBLIC/DRAFT even when recipient is at private cap", () => {
    for (const visibility of ["PUBLIC", "DRAFT"] as const) {
      const ev = evaluateTransfer(
        facts({
          course: { visibility },
          recipient: { privateCourseCount: 5, limits: { maxPrivateCourses: 5 } },
        }),
      );
      expect(codes(ev).blockers).not.toContain("PRIVATE_QUOTA");
    }
  });

  it("C-03: STORAGE_QUOTA when used + course media exceeds cap", () => {
    const MB = 1024 * 1024;
    const ev = evaluateTransfer(
      facts({
        course: { mediaBytes: 2 * MB },
        recipient: { usedBytes: 4 * MB, limits: { storageMaxMb: 5 } },
      }),
    );
    expect(codes(ev).blockers).toContain("STORAGE_QUOTA");
    expect(ev.blockers.find((b) => b.code === "STORAGE_QUOTA")).toMatchObject({
      limit: 5,
      current: 6,
    });
  });

  it("C-04: no STORAGE_QUOTA when used + media equals the cap exactly", () => {
    const MB = 1024 * 1024;
    const ev = evaluateTransfer(
      facts({
        course: { mediaBytes: 2 * MB },
        recipient: { usedBytes: 3 * MB, limits: { storageMaxMb: 5 } },
      }),
    );
    expect(codes(ev).blockers).not.toContain("STORAGE_QUOTA");
  });

  it("C-05: CERT_ENABLED_WITH_STUDENTS when cert on, students present, recipient lacks flag", () => {
    const ev = evaluateTransfer(
      facts({
        course: { certEnabled: true, enrollmentCount: 3 },
        recipient: { flags: { courseCertificate: false } },
      }),
    );
    expect(codes(ev).blockers).toContain("CERT_ENABLED_WITH_STUDENTS");
    expect(codes(ev).warnings).not.toContain("CERT_DISABLED");
  });

  it("C-06: CERT_DISABLED warning (not blocker) when cert on, zero students, recipient lacks flag", () => {
    const ev = evaluateTransfer(
      facts({
        course: { certEnabled: true, enrollmentCount: 0 },
        recipient: { flags: { courseCertificate: false } },
      }),
    );
    expect(codes(ev).blockers).not.toContain("CERT_ENABLED_WITH_STUDENTS");
    expect(codes(ev).warnings).toContain("CERT_DISABLED");
  });
});

describe("evaluateTransfer warnings", () => {
  it("mỗi lớp vượt trần-mỗi-lớp của người nhận ⇒ STUDENT_CAP_BELOW_CURRENT", () => {
    const ev = evaluateTransfer(
      facts({
        course: { classSeats: [80] },
        recipient: { limits: { maxStudentsPerCourse: 60 } },
      }),
    );
    expect(codes(ev).warnings).toContain("STUDENT_CAP_BELOW_CURRENT");
    expect(ev.warnings.find((w) => w.code === "STUDENT_CAP_BELOW_CURRENT")).toMatchObject({
      limit: 60,
      current: 80,
    });
  });

  it("tổng ghế SAU CHUYỂN vượt trần tài khoản người nhận ⇒ ACCOUNT_SEAT_CAP_EXCEEDED", () => {
    const ev = evaluateTransfer(
      facts({
        course: { classSeats: [30, 20] },
        recipient: { currentSeats: 180, limits: { maxActiveStudents: 200 } },
      }),
    );
    expect(codes(ev).warnings).toContain("ACCOUNT_SEAT_CAP_EXCEEDED");
    expect(ev.warnings.find((w) => w.code === "ACCOUNT_SEAT_CAP_EXCEEDED")).toMatchObject({
      limit: 200,
      current: 230,
    });
  });

  it("từng lớp đều vừa nhưng TỔNG không vừa ⇒ vẫn cảnh báo ACCOUNT_SEAT_CAP_EXCEEDED", () => {
    const ev = evaluateTransfer(
      facts({
        course: { classSeats: [50, 50] },
        recipient: {
          currentSeats: 0,
          limits: { maxStudentsPerCourse: 60, maxActiveStudents: 80 },
        },
      }),
    );
    expect(codes(ev).warnings).not.toContain("STUDENT_CAP_BELOW_CURRENT");
    expect(codes(ev).warnings).toContain("ACCOUNT_SEAT_CAP_EXCEEDED");
    expect(ev.warnings.find((w) => w.code === "ACCOUNT_SEAT_CAP_EXCEEDED")).toMatchObject({
      limit: 80,
      current: 100,
    });
  });

  it("không lớp MANAGED nào ⇒ không warning ghế", () => {
    const ev = evaluateTransfer(
      facts({
        course: { classSeats: [], enrollmentCount: 40 },
        recipient: { limits: { maxStudentsPerCourse: 20, maxActiveStudents: 20 } },
      }),
    );
    expect(codes(ev).warnings).not.toContain("STUDENT_CAP_BELOW_CURRENT");
    expect(codes(ev).warnings).not.toContain("ACCOUNT_SEAT_CAP_EXCEEDED");
  });

  it("C-08/C-09: COTEACHER_OVER_LIMIT depends on keepAsCoTeacher", () => {
    const base = {
      course: { coTeacherCount: 1 },
      recipient: { limits: { coTeachersPerCourse: 1 } },
    };
    const withKeep = evaluateTransfer(facts({ ...base, keepAsCoTeacher: true }));
    expect(codes(withKeep).warnings).toContain("COTEACHER_OVER_LIMIT");
    expect(withKeep.warnings.find((w) => w.code === "COTEACHER_OVER_LIMIT")).toMatchObject({
      current: 2,
      limit: 1,
    });

    const withoutKeep = evaluateTransfer(facts({ ...base, keepAsCoTeacher: false }));
    expect(codes(withoutKeep).warnings).not.toContain("COTEACHER_OVER_LIMIT");
  });

  it("C-10: QUIZ_ADVANCED_READONLY when any advanced content lacks the matching flag", () => {
    const cases: (keyof CourseAdvancedContent)[] = [
      "quizMedia",
      "interactiveChart",
      "interactiveClassification",
      "questionGroups",
      "quizRandomPool",
    ];
    const flagByAdvanced: Record<keyof CourseAdvancedContent, keyof typeof allFlagsOn> = {
      quizMedia: "quizMedia",
      interactiveChart: "interactiveChart",
      interactiveClassification: "interactiveClassification",
      questionGroups: "questionGroups",
      quizRandomPool: "quizRandomPool",
    };
    for (const key of cases) {
      const advanced = { ...noAdvanced, [key]: true };
      const flags = { ...allFlagsOn, [flagByAdvanced[key]]: false };
      const ev = evaluateTransfer(facts({ course: { advanced }, recipient: { flags } }));
      expect(codes(ev).warnings, key).toContain("QUIZ_ADVANCED_READONLY");
    }
  });

  it("C-10b: ORDERING (via interactiveClassification) warns when recipient lacks the gate", () => {
    // Collector maps ORDERING → interactiveClassification; core only sees the flag.
    const ev = evaluateTransfer(
      facts({
        course: { advanced: { ...noAdvanced, interactiveClassification: true } },
        recipient: { flags: { interactiveClassification: false } },
      }),
    );
    expect(codes(ev).warnings).toContain("QUIZ_ADVANCED_READONLY");
  });

  it("C-11: MODULE_LOCK_READONLY when course has locks and recipient lacks the feature", () => {
    const ev = evaluateTransfer(
      facts({
        course: { hasModuleLock: true },
        recipient: { flags: { moduleAccessLock: false } },
      }),
    );
    expect(codes(ev).warnings).toContain("MODULE_LOCK_READONLY");
  });

  it("C-12: APPEARANCE_CHANGE when skin differs or bg would be lost", () => {
    const skin = evaluateTransfer(
      facts({
        course: { ownerThemePreset: "pine" },
        recipient: { themePreset: "linen" },
      }),
    );
    expect(codes(skin).warnings).toContain("APPEARANCE_CHANGE");

    const bg = evaluateTransfer(
      facts({
        course: { ownerBgType: "color", ownerThemePreset: null },
        recipient: { themePreset: null, flags: { customizeAppearance: false } },
      }),
    );
    expect(codes(bg).warnings).toContain("APPEARANCE_CHANGE");
  });

  it("C-13: IMAGES_STAY_WITH_OLD_OWNER is always present", () => {
    const ev = evaluateTransfer(facts({}));
    expect(codes(ev).warnings).toContain("IMAGES_STAY_WITH_OLD_OWNER");
  });
});

describe("evaluateTransfer effects", () => {
  it("C-14: emits the expected effect codes from course/recipient flags", () => {
    const empty = evaluateTransfer(facts({ keepAsCoTeacher: false }));
    expect(codes(empty).effects).toEqual([]);

    const full = evaluateTransfer(
      facts({
        course: {
          mediaBytes: 10,
          inSeries: true,
          ownerHasSettings: true,
          certHasIssuer: true,
          hasShareToken: true,
          visibility: "PUBLIC",
          enrollmentCount: 2,
        },
        recipient: { isCoTeacher: true },
        keepAsCoTeacher: true,
      }),
    );
    expect(codes(full).effects).toEqual([
      "MEDIA_MOVED",
      "SERIES_DETACHED",
      "SETTINGS_COPIED",
      "CERT_ISSUER_CLEARED",
      "COTEACHER_ROW_REMOVED",
      "OLD_OWNER_STAYS",
      "STUDENTS_NOTIFIED",
    ]);
  });

  it("SHARE_DISABLED only when share token exists and old owner does not stay", () => {
    const stay = evaluateTransfer(
      facts({ course: { hasShareToken: true }, keepAsCoTeacher: true }),
    );
    expect(codes(stay).effects).not.toContain("SHARE_DISABLED");

    const leave = evaluateTransfer(
      facts({ course: { hasShareToken: true }, keepAsCoTeacher: false }),
    );
    expect(codes(leave).effects).toContain("SHARE_DISABLED");
  });

  it("STUDENTS_NOTIFIED skips DRAFT even with enrollments", () => {
    const ev = evaluateTransfer(facts({ course: { visibility: "DRAFT", enrollmentCount: 5 } }));
    expect(codes(ev).effects).not.toContain("STUDENTS_NOTIFIED");
  });
});
