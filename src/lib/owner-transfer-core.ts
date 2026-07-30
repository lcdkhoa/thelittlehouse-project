/**
 * Pure decision core for course ownership transfer (D-263). Given a snapshot of
 * facts about the course and the recipient, decide what blocks the transfer,
 * what merely degrades, and what the transaction will change.
 *
 * Kept free of prisma/server imports so the rule set can be reasoned about (and
 * later tested) without a database. The Prisma-facing collector lives in
 * `src/lib/owner-transfer.ts`.
 */

/** Invite lifetime (spec §6). */
export const TRANSFER_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Minimum gap between two settled transfers of the same course (spec §6). */
export const TRANSFER_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export type TransferBlockerCode = "PRIVATE_QUOTA" | "STORAGE_QUOTA" | "CERT_ENABLED_WITH_STUDENTS";

export type TransferWarningCode =
  | "CERT_DISABLED"
  | "STUDENT_CAP_BELOW_CURRENT"
  | "ACCOUNT_SEAT_CAP_EXCEEDED"
  | "COTEACHER_OVER_LIMIT"
  | "QUIZ_ADVANCED_READONLY"
  | "MODULE_LOCK_READONLY"
  | "APPEARANCE_CHANGE"
  | "IMAGES_STAY_WITH_OLD_OWNER";

export type TransferEffectCode =
  | "MEDIA_MOVED"
  | "SERIES_DETACHED"
  | "SETTINGS_COPIED"
  | "CERT_ISSUER_CLEARED"
  | "COTEACHER_ROW_REMOVED"
  | "OLD_OWNER_STAYS"
  | "SHARE_DISABLED"
  | "STUDENTS_NOTIFIED";

export interface TransferBlocker {
  code: TransferBlockerCode;
  limit: number;
  current: number;
}

export interface TransferWarning {
  code: TransferWarningCode;
  limit?: number;
  current?: number;
}

export interface TransferEvaluation {
  blockers: TransferBlocker[];
  warnings: TransferWarning[];
  effects: TransferEffectCode[];
}

/**
 * Question types gated by FEATURES.INTERACTIVE_CLASSIFICATION.
 * ORDERING reuses that key (D-254) — transfer must warn on it the same way as
 * CLASSIFICATION, or a free recipient inherits editable-looking content they
 * cannot save (C-10b / D-265).
 */
export const INTERACTIVE_CLASSIFICATION_TYPES = ["CLASSIFICATION", "ORDERING"] as const;

/** Which advanced authoring capabilities a course's saved content already uses. */
export interface CourseAdvancedContent {
  quizMedia: boolean;
  interactiveChart: boolean;
  /** True when the course has CLASSIFICATION and/or ORDERING questions. */
  interactiveClassification: boolean;
  questionGroups: boolean;
  quizRandomPool: boolean;
}

export interface TransferFacts {
  course: {
    visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
    /** Still used for cert blockers (any enrolled learner, OPEN or MANAGED). */
    enrollmentCount: number;
    /**
     * Seat counts of MANAGED ACTIVE classes only — free-learner OPEN seats are
     * 0-cost and must not trip the recipient's caps (§6 / Task 14).
     */
    classSeats: number[];
    /** PENDING + ACCEPTED co-teachers, EXCLUDING the recipient's own row. */
    coTeacherCount: number;
    /** Sum of MediaAsset.sizeBytes for assets that would change hands. */
    mediaBytes: number;
    inSeries: boolean;
    hasShareToken: boolean;
    certEnabled: boolean;
    certHasIssuer: boolean;
    hasModuleLock: boolean;
    advanced: CourseAdvancedContent;
    /** The old owner's CourseSetting row exists (it IS the course default look). */
    ownerHasSettings: boolean;
    /** bgType of that row; "none" when there is no row. */
    ownerBgType: "none" | "color" | "image";
    ownerThemePreset: string | null;
  };
  recipient: {
    privateCourseCount: number;
    usedBytes: number;
    themePreset: string | null;
    isCoTeacher: boolean;
    /** Seats the recipient already holds across their own MANAGED classes. */
    currentSeats: number;
    limits: {
      maxPrivateCourses: number;
      storageMaxMb: number;
      maxStudentsPerCourse: number;
      maxActiveStudents: number;
      coTeachersPerCourse: number;
    };
    flags: {
      courseCertificate: boolean;
      customizeAppearance: boolean;
      moduleAccessLock: boolean;
      quizMedia: boolean;
      interactiveChart: boolean;
      interactiveClassification: boolean;
      questionGroups: boolean;
      quizRandomPool: boolean;
    };
  };
  keepAsCoTeacher: boolean;
}

const MB = 1024 * 1024;

/**
 * Blockers protect the RECIPIENT's account from an invalid state, so they apply
 * to every initiator — including an admin acting on an owner's behalf. Admin
 * bypass exists for the actor's own privileges, not for someone else's quota.
 */
export function evaluateTransfer(facts: TransferFacts): TransferEvaluation {
  const { course, recipient, keepAsCoTeacher } = facts;
  const blockers: TransferBlocker[] = [];
  const warnings: TransferWarning[] = [];
  const effects: TransferEffectCode[] = [];

  // ── Blockers (spec §5.1): account-level quota, or a promise already made ──
  if (
    course.visibility === "PRIVATE" &&
    recipient.privateCourseCount >= recipient.limits.maxPrivateCourses
  ) {
    blockers.push({
      code: "PRIVATE_QUOTA",
      limit: recipient.limits.maxPrivateCourses,
      current: recipient.privateCourseCount,
    });
  }

  const capBytes = recipient.limits.storageMaxMb * MB;
  if (recipient.usedBytes + course.mediaBytes > capBytes) {
    blockers.push({
      code: "STORAGE_QUOTA",
      limit: recipient.limits.storageMaxMb,
      current: Math.round((recipient.usedBytes + course.mediaBytes) / MB),
    });
  }

  if (course.certEnabled && !recipient.flags.courseCertificate && course.enrollmentCount > 0) {
    blockers.push({
      code: "CERT_ENABLED_WITH_STUDENTS",
      limit: 0,
      current: course.enrollmentCount,
    });
  }

  // ── Warnings (spec §5.2 / Task 14): recipient seat caps — per-class AND account ──
  // Two different checks: a class that fits per-class can still blow the account
  // cap once added to the recipient's existing seats. OPEN learners cost 0 seats
  // and are excluded from `classSeats` (collector filters MANAGED ACTIVE only).
  if (course.certEnabled && !recipient.flags.courseCertificate && course.enrollmentCount === 0) {
    warnings.push({ code: "CERT_DISABLED" });
  }

  const overPerClass = course.classSeats.filter((n) => n > recipient.limits.maxStudentsPerCourse);
  if (overPerClass.length > 0) {
    warnings.push({
      code: "STUDENT_CAP_BELOW_CURRENT",
      limit: recipient.limits.maxStudentsPerCourse,
      current: Math.max(...overPerClass),
    });
  }

  const transferred = course.classSeats.reduce((a, b) => a + b, 0);
  const seatsAfter = recipient.currentSeats + transferred;
  if (seatsAfter > recipient.limits.maxActiveStudents) {
    warnings.push({
      code: "ACCOUNT_SEAT_CAP_EXCEEDED",
      limit: recipient.limits.maxActiveStudents,
      current: seatsAfter,
    });
  }

  const coTeachersAfter = course.coTeacherCount + (keepAsCoTeacher ? 1 : 0);
  if (coTeachersAfter > recipient.limits.coTeachersPerCourse) {
    warnings.push({
      code: "COTEACHER_OVER_LIMIT",
      limit: recipient.limits.coTeachersPerCourse,
      current: coTeachersAfter,
    });
  }

  const advancedLocked =
    (course.advanced.quizMedia && !recipient.flags.quizMedia) ||
    (course.advanced.interactiveChart && !recipient.flags.interactiveChart) ||
    (course.advanced.interactiveClassification && !recipient.flags.interactiveClassification) ||
    (course.advanced.questionGroups && !recipient.flags.questionGroups) ||
    (course.advanced.quizRandomPool && !recipient.flags.quizRandomPool);
  if (advancedLocked) warnings.push({ code: "QUIZ_ADVANCED_READONLY" });

  if (course.hasModuleLock && !recipient.flags.moduleAccessLock) {
    warnings.push({ code: "MODULE_LOCK_READONLY" });
  }

  const skinChanges = course.ownerThemePreset !== recipient.themePreset;
  const bgLost = course.ownerBgType !== "none" && !recipient.flags.customizeAppearance;
  if (skinChanges || bgLost) warnings.push({ code: "APPEARANCE_CHANGE" });

  // Images can never be attributed to a course (spec §7.1), so this is
  // unconditional rather than detected — pretending to detect it would lie.
  warnings.push({ code: "IMAGES_STAY_WITH_OLD_OWNER" });

  // ── Effects (spec §7): what the transaction will actually change ──
  if (course.mediaBytes > 0) effects.push("MEDIA_MOVED");
  if (course.inSeries) effects.push("SERIES_DETACHED");
  if (course.ownerHasSettings) effects.push("SETTINGS_COPIED");
  if (course.certHasIssuer) effects.push("CERT_ISSUER_CLEARED");
  if (recipient.isCoTeacher) effects.push("COTEACHER_ROW_REMOVED");
  if (keepAsCoTeacher) effects.push("OLD_OWNER_STAYS");
  if (course.hasShareToken && !keepAsCoTeacher) effects.push("SHARE_DISABLED");
  if (course.visibility !== "DRAFT" && course.enrollmentCount > 0) {
    effects.push("STUDENTS_NOTIFIED");
  }

  return { blockers, warnings, effects };
}
