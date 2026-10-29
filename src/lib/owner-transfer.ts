import "server-only";
import type { Prisma } from "@prisma/client";
import { FEATURES } from "@/configs/features";
import {
  courseDefaultsFromOwner,
  normalizeCourseBackground,
  normalizeCourseSettings,
} from "@/lib/course-settings";
import { getLimitForTier, hasFeatureForTier } from "@/lib/entitlements";
import { countOwnerSeats } from "@/lib/class-seats";
import { usedBytesForOwner } from "@/lib/media-storage";
import {
  evaluateTransfer,
  INTERACTIVE_CLASSIFICATION_TYPES,
  TRANSFER_COOLDOWN_MS,
  type CourseAdvancedContent,
  type TransferEvaluation,
  type TransferFacts,
} from "@/lib/owner-transfer-core";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Prisma-facing half of course ownership transfer (D-263): gather the facts the
 * pure core needs, and apply an accepted handover atomically.
 */

/**
 * Either the global client or a transaction client. PrismaClient structurally
 * satisfies TransactionClient (which is the client minus $transaction & co), so
 * one parameter type covers both callers.
 */
type Db = Prisma.TransactionClient;

export interface TransferRecipient {
  id: string;
  tier: string | null;
  tierExpiresAt: Date | null;
  themePreset: string | null;
}

/**
 * Resolve the invitee by email. Admins are deliberately NOT eligible: an admin
 * bypasses every ownership check (D-196), so making one the owner would make
 * ownership meaningless.
 */
/** Hàng có cấu hình khoá truy cập (mật khẩu hoặc lịch) — dùng chung chương / nhóm / bài. */
const LOCK_OR = [
  { passwordHash: { not: null } },
  { availableFrom: { not: null } },
  { availableUntil: { not: null } },
];

export async function resolveRecipient(email: string): Promise<
  | {
      ok: true;
      user: {
        id: string;
        email: string;
        name: string;
        tier: string | null;
        tierExpiresAt: Date | null;
        themePreset: string | null;
        brandId: string | null;
      };
    }
  | { ok: false; code: "NOT_TEACHER" }
> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      banned: true,
      emailVerified: true,
      tier: true,
      tierExpiresAt: true,
      themePreset: true,
      brandId: true,
    },
  });
  if (!user || user.role !== "teacher" || user.banned || !user.emailVerified) {
    return { ok: false, code: "NOT_TEACHER" };
  }
  const { role: _role, banned: _banned, emailVerified: _emailVerified, ...rest } = user;
  return { ok: true, user: rest };
}

/** Cooldown state for a course (spec §6). */
export async function getCooldown(
  courseId: string,
): Promise<{ blocked: boolean; availableAt: Date | null; lastFromUserId: string | null }> {
  const last = await prisma.courseOwnerTransfer.findFirst({
    where: { courseId, status: "ACCEPTED" },
    orderBy: { respondedAt: "desc" },
    select: { respondedAt: true, fromUserId: true },
  });
  if (!last?.respondedAt) return { blocked: false, availableAt: null, lastFromUserId: null };
  const availableAt = new Date(last.respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  return {
    blocked: availableAt.getTime() > Date.now(),
    availableAt,
    lastFromUserId: last.fromUserId,
  };
}

/**
 * Gather everything `evaluateTransfer` needs. Accepts a transaction client so
 * the accept path re-evaluates with the SAME rules inside its transaction —
 * never a snapshot taken when the invite was sent (spec §8.4 step 4).
 */
export async function collectFacts(
  db: Db,
  courseId: string,
  recipient: TransferRecipient,
  keepAsCoTeacher: boolean,
): Promise<TransferFacts | null> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      visibility: true,
      seriesId: true,
      shareToken: true,
      ownerId: true,
      bgType: true,
      owner: { select: { themePreset: true } },
      certConfig: {
        select: {
          enabled: true,
          issuerName: true,
          issuerTitle: true,
          signatureKey: true,
          logoKey: true,
        },
      },
    },
  });
  if (!course) return null;

  const [
    enrollmentCount,
    managedActiveClasses,
    coTeacherCount,
    mediaAgg,
    attachAgg,
    moduleLockCount,
    advanced,
    ownerSettingRow,
    recipientPrivateCount,
    recipientUsedBytes,
    recipientCoTeacherRow,
    recipientCurrentSeats,
  ] = await Promise.all([
    db.enrollment.count({ where: { courseId } }),
    db.class.findMany({
      where: { courseId, kind: "MANAGED", status: "ACTIVE" },
      select: { _count: { select: { enrollments: true } } },
    }),
    db.courseTeacher.count({
      where: { courseId, status: { in: ["PENDING", "ACCEPTED"] }, userId: { not: recipient.id } },
    }),
    // Rác của chủ cũ KHÔNG đi theo khoá học (xem `acceptOwnerTransfer`), nên
    // cũng không được tính vào preflight của người nhận.
    db.mediaAsset.aggregate({
      where: { courseId, status: { not: "FAILED" }, deletedAt: null },
      _sum: { sizeBytes: true },
    }),
    // `LessonAttachment` là bảng riêng (D-329) và cũng đổi chủ theo khoá học.
    db.lessonAttachment.aggregate({ where: { courseId }, _sum: { sizeBytes: true } }),
    // Khoá ở MỌI tầng (D-410) + khoá đặt riêng theo lớp (pha 3): người nhận thiếu gói
    // phải được cảnh báo kể cả khi chỉ một lớp tự đặt lịch hoặc mật khẩu.
    Promise.all([
      db.module.count({ where: { courseId, OR: LOCK_OR } }),
      db.section.count({ where: { module: { courseId }, OR: LOCK_OR } }),
      db.lesson.count({ where: { module: { courseId }, OR: LOCK_OR } }),
      db.classScheduleOverride.count({
        where: {
          class: { courseId },
          OR: [
            {
              windowSet: true,
              OR: [{ availableFrom: { not: null } }, { availableUntil: { not: null } }],
            },
            { passwordSet: true, passwordHash: { not: null } },
          ],
        },
      }),
    ]).then(
      ([modules, sections, lessons, classOverrides]) =>
        modules + sections + lessons + classOverrides,
    ),
    collectAdvancedContent(db, courseId),
    course.ownerId
      ? db.courseSetting.findUnique({
          where: { userId_courseId: { userId: course.ownerId, courseId } },
        })
      : Promise.resolve(null),
    db.course.count({ where: { ownerId: recipient.id, visibility: "PRIVATE" } }),
    // MỘT nguồn sự thật với cổng chặn upload (`assertStorageWithin`): tự
    // aggregate ở đây thì bỏ sót `LessonAttachment` và preflight nói một số
    // trong khi cổng chặn nói số khác. Cố ý đọc ngoài transaction — lượt đọc
    // này chạy TRƯỚC mọi lệnh ghi của accept nên không có gì để thấy dở dang.
    usedBytesForOwner(recipient.id),
    db.courseTeacher.findUnique({
      where: { courseId_userId: { courseId, userId: recipient.id } },
      select: { id: true },
    }),
    countOwnerSeats(recipient.id, db),
  ]);

  const classSeats = managedActiveClasses.map((c) => c._count.enrollments);

  const tier = effectiveTier(recipient.tier, recipient.tierExpiresAt, new Date());
  const [
    maxPrivateCourses,
    storageMaxMb,
    maxStudentsPerCourse,
    maxActiveStudents,
    coTeachersPerCourse,
    courseCertificate,
    customizeAppearance,
    moduleAccessLock,
    quizMedia,
    interactiveChart,
    interactiveClassification,
    questionGroups,
    quizRandomPool,
  ] = await Promise.all([
    getLimitForTier(tier, FEATURES.MAX_PRIVATE_COURSES),
    getLimitForTier(tier, FEATURES.STORAGE_MAX_MB),
    getLimitForTier(tier, FEATURES.MAX_STUDENTS_PER_COURSE),
    getLimitForTier(tier, FEATURES.MAX_ACTIVE_STUDENTS),
    getLimitForTier(tier, FEATURES.CO_TEACHERS_PER_COURSE),
    hasFeatureForTier(tier, FEATURES.COURSE_CERTIFICATE),
    hasFeatureForTier(tier, FEATURES.CUSTOMIZE_APPEARANCE),
    hasFeatureForTier(tier, FEATURES.MODULE_ACCESS_LOCK),
    hasFeatureForTier(tier, FEATURES.QUIZ_MEDIA),
    hasFeatureForTier(tier, FEATURES.INTERACTIVE_CHART),
    hasFeatureForTier(tier, FEATURES.INTERACTIVE_CLASSIFICATION),
    hasFeatureForTier(tier, FEATURES.QUESTION_GROUPS),
    hasFeatureForTier(tier, FEATURES.QUIZ_RANDOM_POOL),
  ]);

  return {
    course: {
      visibility: course.visibility,
      enrollmentCount,
      classSeats,
      coTeacherCount,
      // Tệp đính kèm đi theo khoá học (accept đổi luôn ownerId của chúng), nên
      // preflight phải cộng — bỏ quên thì người nhận vượt quota ngay sau khi nhận.
      mediaBytes: (mediaAgg._sum.sizeBytes ?? 0) + (attachAgg._sum.sizeBytes ?? 0),
      inSeries: course.seriesId != null,
      hasShareToken: course.shareToken != null,
      certEnabled: course.certConfig?.enabled ?? false,
      certHasIssuer: !!(
        course.certConfig?.issuerName ||
        course.certConfig?.issuerTitle ||
        course.certConfig?.signatureKey ||
        course.certConfig?.logoKey
      ),
      hasModuleLock: moduleLockCount > 0,
      advanced,
      ownerHasSettings: ownerSettingRow != null,
      // The background lives on the course itself since 2026-07-28 — no longer
      // read off the outgoing owner's settings row.
      ownerBgType: normalizeCourseBackground(course).bgType,
      ownerThemePreset: course.owner?.themePreset ?? null,
    },
    recipient: {
      privateCourseCount: recipientPrivateCount,
      usedBytes: recipientUsedBytes,
      themePreset: recipient.themePreset,
      isCoTeacher: recipientCoTeacherRow != null,
      currentSeats: recipientCurrentSeats,
      limits: {
        maxPrivateCourses,
        storageMaxMb,
        maxStudentsPerCourse,
        maxActiveStudents,
        coTeachersPerCourse,
      },
      flags: {
        courseCertificate,
        customizeAppearance,
        moduleAccessLock,
        quizMedia,
        interactiveChart,
        interactiveClassification,
        questionGroups,
        quizRandomPool,
      },
    },
    keepAsCoTeacher,
  };
}

/** Which paid authoring capabilities the course's saved quiz content relies on. */
async function collectAdvancedContent(db: Db, courseId: string): Promise<CourseAdvancedContent> {
  const questionWhere = { quiz: { lesson: { module: { courseId } } } } as const;
  const [media, chart, classification, group, randomPool] = await Promise.all([
    db.question.count({
      where: {
        ...questionWhere,
        OR: [{ mediaUrl: { not: null } }, { options: { some: { mediaUrl: { not: null } } } }],
      },
    }),
    db.question.count({ where: { ...questionWhere, type: "CHART" } }),
    // ORDERING shares FEATURES.INTERACTIVE_CLASSIFICATION with CLASSIFICATION (D-254 / D-265).
    db.question.count({
      where: { ...questionWhere, type: { in: [...INTERACTIVE_CLASSIFICATION_TYPES] } },
    }),
    db.question.count({ where: { ...questionWhere, type: "GROUP" } }),
    db.quiz.count({
      where: {
        lesson: { module: { courseId } },
        OR: [{ poolSize: { not: null } }, { shuffleQuestions: true }, { shuffleOptions: true }],
      },
    }),
  ]);
  return {
    quizMedia: media > 0,
    interactiveChart: chart > 0,
    interactiveClassification: classification > 0,
    questionGroups: group > 0,
    quizRandomPool: randomPool > 0,
  };
}

/** Convenience wrapper for the preview/detail routes (outside a transaction). */
export async function evaluateForCourse(
  courseId: string,
  recipient: TransferRecipient,
  keepAsCoTeacher: boolean,
): Promise<TransferEvaluation | null> {
  const facts = await collectFacts(prisma, courseId, recipient, keepAsCoTeacher);
  return facts ? evaluateTransfer(facts) : null;
}

export type AcceptResult =
  | {
      ok: true;
      courseId: string;
      courseTitle: string;
      fromUserId: string;
      toUserId: string;
      keepAsCoTeacher: boolean;
      evaluation: TransferEvaluation;
      visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
      enrollmentCount: number;
    }
  | { ok: false; status: number; code: string; blockers?: TransferEvaluation["blockers"] };

/**
 * Apply an accepted transfer atomically (spec §8.4). Returns a result object
 * instead of throwing so the route maps codes to HTTP without a new error class
 * in the shared api-helpers plumbing.
 *
 * Expiry is handled by the CALLER before this function — flipping a row to
 * EXPIRED inside a transaction that then aborts would roll the flip back, and
 * the stale PENDING row would block every future invite via the partial unique
 * index.
 */
export async function acceptOwnerTransfer(
  transferId: string,
  actor: { id: string; email: string },
): Promise<AcceptResult> {
  return prisma.$transaction(async (tx): Promise<AcceptResult> => {
    const row = await tx.courseOwnerTransfer.findUnique({
      where: { id: transferId },
      select: {
        id: true,
        courseId: true,
        fromUserId: true,
        toUserId: true,
        status: true,
        keepAsCoTeacher: true,
        course: { select: { title: true, ownerId: true, visibility: true } },
      },
    });
    if (!row) return { ok: false, status: 404, code: "NOT_FOUND" };
    if (row.toUserId !== actor.id) return { ok: false, status: 403, code: "NOT_INVITEE" };
    if (row.status !== "PENDING") return { ok: false, status: 400, code: "ALREADY_RESPONDED" };
    // A second transfer already landed while this invite was pending.
    if (row.course.ownerId !== row.fromUserId) {
      return { ok: false, status: 409, code: "OWNER_CHANGED" };
    }

    const recipient = await tx.user.findUnique({
      where: { id: row.toUserId },
      select: {
        id: true,
        role: true,
        banned: true,
        tier: true,
        tierExpiresAt: true,
        themePreset: true,
      },
    });
    if (!recipient || recipient.role !== "teacher" || recipient.banned) {
      return { ok: false, status: 409, code: "RECIPIENT_UNAVAILABLE" };
    }

    const facts = await collectFacts(tx, row.courseId, recipient, row.keepAsCoTeacher);
    if (!facts) return { ok: false, status: 404, code: "NOT_FOUND" };
    const evaluation = evaluateTransfer(facts);
    if (evaluation.blockers.length > 0) {
      return { ok: false, status: 409, code: "TRANSFER_BLOCKED", blockers: evaluation.blockers };
    }

    await tx.course.update({
      where: { id: row.courseId },
      data: {
        ownerId: row.toUserId,
        // The series shelf belongs to the old owner personally (spec §7).
        seriesId: null,
        ...(row.keepAsCoTeacher ? {} : { shareToken: null }),
      },
    });

    // Ý định xoá của chủ cũ không được phép purge mất nội dung của khoá học giờ
    // đã thuộc người khác: tệp đang ở thùng rác mà khoá học VẪN dùng thì khôi
    // phục trước, rồi mới đổi chủ (nếu không, bộ lọc `deletedAt: null` bên dưới
    // sẽ bỏ chúng lại cho chủ cũ và cron purge sẽ xoá thật sau 7 ngày).
    const lessons = await tx.lesson.findMany({
      where: { module: { courseId: row.courseId } },
      select: { bunnyVideoId: true, audioUrl: true },
    });
    const usedVideoIds = lessons.map((l) => l.bunnyVideoId).filter((v): v is string => !!v);
    const usedAudioUrls = lessons.map((l) => l.audioUrl).filter((v): v is string => !!v);
    if (usedVideoIds.length || usedAudioUrls.length) {
      await tx.mediaAsset.updateMany({
        where: {
          courseId: row.courseId,
          deletedAt: { not: null },
          OR: [{ bunnyVideoId: { in: usedVideoIds } }, { url: { in: usedAudioUrls } }],
        },
        data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
      });
    }

    // Only assets the DB can attribute to the course move. Images always carry
    // courseId: null, so they stay with the old owner (spec §7.1). Rác còn lại ở
    // lại với chủ cũ — nó là ý định xoá của họ, và preflight cũng không đếm nó.
    await tx.mediaAsset.updateMany({
      where: { courseId: row.courseId, deletedAt: null },
      data: { ownerId: row.toUserId },
    });

    // Tệp đính kèm ăn quota của CHỦ KHOÁ HỌC (`usedBytesForOwner` cộng cả hai
    // bảng), nên chúng phải đổi chủ cùng khoá học — nếu không, chủ cũ vĩnh viễn
    // gánh dung lượng của một khoá học không còn là của mình.
    await tx.lessonAttachment.updateMany({
      where: { courseId: row.courseId },
      data: { ownerId: row.toUserId },
    });

    // The owner's row IS the course default reading look, so those fields must
    // follow the ownership or every learner who never customized sees the course
    // reset. focusMode/hideWidgets stay personal and are not copied. The content
    // background is NOT here since 2026-07-28 — it lives on `Course`, so it
    // follows the course by itself.
    const ownerSettings = await tx.courseSetting.findUnique({
      where: { userId_courseId: { userId: row.fromUserId, courseId: row.courseId } },
    });
    if (ownerSettings) {
      const look = courseDefaultsFromOwner(normalizeCourseSettings(ownerSettings));
      const appearance = {
        fontScale: look.fontScale,
        contentWidth: look.contentWidth,
      };
      await tx.courseSetting.upsert({
        where: { userId_courseId: { userId: row.toUserId, courseId: row.courseId } },
        create: { userId: row.toUserId, courseId: row.courseId, ...appearance },
        update: appearance,
      });
    }

    // A certificate may not be signed with a name/signature of someone who no
    // longer teaches the course. `enabled` only survives if the new owner's plan
    // allows it — and a course WITH students never reaches here (blocker above).
    if (facts.course.certEnabled || facts.course.certHasIssuer) {
      await tx.courseCertConfig.updateMany({
        where: { courseId: row.courseId },
        data: {
          issuerName: null,
          issuerTitle: null,
          signatureKey: null,
          logoKey: null,
          ...(facts.recipient.flags.courseCertificate ? {} : { enabled: false }),
        },
      });
    }

    // The new owner must not appear in their own co-teacher list.
    await tx.courseTeacher.deleteMany({ where: { courseId: row.courseId, userId: row.toUserId } });

    if (row.keepAsCoTeacher) {
      // Deliberately NOT quota-checked: exactly one row, exactly one person (the
      // outgoing owner), exactly once. It cannot be replaced if removed, and the
      // invite route's own quota check keeps the total from growing (spec §5.3).
      await tx.courseTeacher.upsert({
        where: { courseId_userId: { courseId: row.courseId, userId: row.fromUserId } },
        create: {
          courseId: row.courseId,
          userId: row.fromUserId,
          invitedById: row.toUserId,
          status: "ACCEPTED",
        },
        update: { status: "ACCEPTED", invitedById: row.toUserId },
      });
    }

    await tx.courseOwnerTransfer.update({
      where: { id: row.id },
      data: { status: "ACCEPTED", respondedAt: new Date() },
    });

    // Audited INSIDE the transaction: the handover cannot be undone, so losing
    // the record is not acceptable (unlike the best-effort post-commit logging
    // used for reversible admin actions).
    await tx.adminAuditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        resource: "course",
        action: "course.transfer.accept",
        targetId: row.courseId,
        targetLabel: row.course.title,
        detail: {
          fromUserId: row.fromUserId,
          toUserId: row.toUserId,
          keepAsCoTeacher: row.keepAsCoTeacher,
          warnings: evaluation.warnings.map((w) => w.code),
          effects: evaluation.effects,
        },
      },
    });

    return {
      ok: true,
      courseId: row.courseId,
      courseTitle: row.course.title,
      fromUserId: row.fromUserId,
      toUserId: row.toUserId,
      keepAsCoTeacher: row.keepAsCoTeacher,
      evaluation,
      visibility: row.course.visibility,
      enrollmentCount: facts.course.enrollmentCount,
    };
  });
}
