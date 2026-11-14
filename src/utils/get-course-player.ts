import "server-only";
import type { Visibility } from "@prisma/client";
import type { AuthUser } from "@/lib/auth";
import { canViewContent, loadUnlockedIds } from "@/lib/course-access";
import type { ShareGuest } from "@/lib/share-access";
import {
  computeAccessLock,
  computeModuleLock,
  lessonLockTiers,
  type AccessLock,
  type ModuleLock,
} from "@/lib/module-gating";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { applyLockOverride } from "@/lib/class-schedule-core";
import { prisma } from "@/lib/prisma";
import { FEATURES } from "@/configs/features";
import { isEligibleForCertificate } from "@/lib/cert-service";
import { hasFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { bunnySignedHlsUrl } from "@/utils/bunny-stream";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { resolveTranscript } from "@/lib/audio-transcript";

/**
 * Assemble everything the course player needs for one viewer: course meta,
 * module tree with per-module lock state, per-lesson progress, enrollment, and
 * the resume pointer. Gated content (videoUrl) is omitted for locked modules;
 * reading bodies are fetched separately through the gated content endpoint.
 *
 * Returns null when the course doesn't exist or is a draft the viewer can't see.
 */

export type LessonStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

/** Tệp đính kèm đã lược bỏ handle nội bộ (r2Key không bao giờ xuống client). */
export interface PlayerAttachment {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
}

export interface PlayerLesson {
  id: string;
  title: string;
  type: string;
  sortOrder: number;
  sectionId: string | null;
  optional: boolean;
  estimatedMinutes: number | null;
  videoUrl: string | null;
  bunnyVideoId: string | null;
  audioUrl: string | null;
  /**
   * Resolved transcript for an AUDIO lesson (D-251): the per-lesson override, else
   * the audio FILE's own. Withheld (null) under a module lock, exactly like
   * `audioUrl` — otherwise it would be a back door into locked content.
   */
  audioTranscript: string | null;
  completionRule: string;
  completionThreshold: number | null;
  completionEnforced: boolean;
  status: LessonStatus;
  hasRequiredQuiz?: boolean;
  /**
   * Tệp đính kèm của bài (D-329). Rỗng khi module đang khoá, đúng như `audioUrl`
   * và `audioTranscript` — nếu không thì đính kèm thành cửa sau đọc nội dung của
   * module chưa tới hạn mở.
   */
  attachments: PlayerAttachment[];
  /**
   * Khoá hiệu lực 3 tầng chương → nhóm → bài (D-410). Mọi phép giữ lại nội dung ở
   * trên (video/audio/transcript/tệp) đọc cờ này; UI chọn form mở khoá theo
   * `lock.scope` + `lock.targetId`.
   */
  lock: AccessLock;
}

/** A lesson group within a module. `id`/`title` null = the ungrouped lessons. */
export interface PlayerGroup {
  id: string | null;
  title: string | null;
  /** Khoá của riêng tầng NHÓM (D-410); null cho nhóm "không nhóm". */
  lock: ModuleLock | null;
  lessons: PlayerLesson[];
}

export interface PlayerModule {
  id: string;
  title: string;
  summary: string | null;
  sortOrder: number;
  lock: ModuleLock;
  // Lessons grouped into sub-modules for display (ungrouped first).
  groups: PlayerGroup[];
  // Flat lesson list in display order (ungrouped → sections), for nav/progress.
  lessons: PlayerLesson[];
}

export interface CoursePlayerData {
  course: {
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    description: string | null;
    coverImage: string | null;
    tags: string[];
    visibility: Visibility;
    ownerId: string | null;
    /** Teacher-chosen accent (whitelist key) — re-skins the player chrome. */
    accentKey: string | null;
    /** Teacher-chosen content background (course-level since 2026-07-28). */
    bgType: string;
    bgColor: string | null;
    bgImage: string | null;
  };
  hasCertificate: boolean;
  isOwnerOrAdmin: boolean;
  enrolled: boolean;
  resumeLessonId: string | null;
  progress: {
    total: number;
    completed: number;
    requiredTotal: number;
    requiredCompleted: number;
    // Per-lesson-type breakdown (only types present in the course), for the
    // progress popover. Ordered READING → VIDEO → QUIZ → DISCUSSION.
    byType: { type: string; total: number; completed: number }[];
  };
  modules: PlayerModule[];
  /**
   * Tệp cấp KHOÁ HỌC (D-329) — hiện ở mọi bài, nhóm "Tệp của khoá học". CỐ Ý
   * không chịu module lock: nó không thuộc module nào, và syllabus là thứ học
   * sinh cần đọc được ngay từ đầu.
   */
  courseAttachments: PlayerAttachment[];
}

const TYPE_ORDER = ["READING", "VIDEO", "QUIZ", "DISCUSSION", "ASSIGNMENT"];

/**
 * Map tường minh sang DTO thay vì chỉ tin `select` ở query — lớp chặn thứ hai
 * chống r2Key lộ ra client nếu ai đó lỡ đổi select ở trên (D-329).
 */
function toPlayerAttachment(a: {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
}): PlayerAttachment {
  return { id: a.id, name: a.name, fileName: a.fileName, mime: a.mime, sizeBytes: a.sizeBytes };
}

export async function getCoursePlayerData(
  slug: string,
  user: AuthUser | null,
  opts: { guest?: ShareGuest | null; simulate?: boolean; shareGranted?: boolean } = {},
): Promise<CoursePlayerData | null> {
  const course = await prisma.course.findUnique({
    where: { slug },
    include: {
      owner: { select: { tier: true, tierExpiresAt: true } },
      invites: { where: { email: user?.email ?? "" }, select: { id: true } },
      // Accepted co-teachers ("trợ giảng") get owner-like access to the player so
      // they can preview lessons — mirrors getCourseViewAccess/getLessonGate.
      teachers: {
        where: { userId: user?.id ?? "", status: "ACCEPTED" },
        select: { id: true },
      },
      enrollments: { where: { userId: user?.id ?? "" }, select: { lastLessonId: true } },
      // Tệp cấp KHOÁ HỌC (D-329): lessonId null, hiện ở mọi bài.
      attachments: {
        where: { lessonId: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, name: true, fileName: true, mime: true, sizeBytes: true },
      },
      modules: {
        orderBy: { sortOrder: "asc" },
        include: {
          lessons: {
            orderBy: { sortOrder: "asc" },
            include: {
              quiz: {
                select: {
                  required: true,
                  questions: {
                    select: {
                      id: true,
                    },
                  },
                },
              },
              attachments: {
                orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
                select: {
                  id: true,
                  name: true,
                  fileName: true,
                  mime: true,
                  sizeBytes: true,
                },
              },
            },
          },
          sections: { orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });
  if (!course) return null;

  const isOwnerOrAdmin =
    !!user &&
    (user.role === "admin" ||
      (user.role === "teacher" && (user.id === course.ownerId || course.teachers.length > 0)));

  // An anonymous guest is admitted iff their resolved share token belongs to
  // THIS course (D-233). The token stands in for a visibility grant — like an
  // invite — but the guest never has DB progress/enrollment.
  const isGuest = !user && !!opts.guest && opts.guest.courseId === course.id;
  const enrollment = course.enrollments[0] ?? null;
  const enrolled = enrollment != null;
  const resumeLessonId = isGuest ? null : (enrollment?.lastLessonId ?? null);
  // Co-teachers/owner/admin bypass visibility gating (they may preview drafts);
  // a valid share guest bypasses it too; everyone else is subject to the normal
  // PUBLIC / invited / enrolled rules.
  // Đây là PLAYER, tức nội dung bài học ⇒ `canViewContent` (§1.4): với khóa PRIVATE
  // một lời mời không còn đủ, phải đã ghi danh (trừ vai không ghi danh được — S1).
  //
  // `shareGranted` (2026-08-16) là cùng một ý đó cho người ĐÃ ĐĂNG NHẬP mà
  // **không ghi danh được** — vai `teacher` không phải nhân sự của khoá. Bên gọi
  // (`learn/page.tsx`) CHỈ được bật cờ này khi `canEnrollByRole(user)` là false:
  // với người ghi danh được, cho xem mà không ghi danh sẽ khiến `getLessonGate`
  // chặn mọi API ghi ⇒ học xong mất sạch. Xem luật L1/L2, plan 2026-08-16.
  //
  // Cờ này CỐ Ý không chảy vào `computeModuleLock` bên dưới: nó là quyền XEM
  // khoá, không phải quyền mở module (bài học D-349).
  const shareGranted = Boolean(opts.shareGranted);
  if (
    !isOwnerOrAdmin &&
    !isGuest &&
    !shareGranted &&
    !canViewContent(course, user, { invited: course.invites.length > 0, enrolled })
  ) {
    return null;
  }

  // Viewer-specific state. Id đã mở bằng mật khẩu gộp cả ba tầng chương / nhóm / bài
  // (D-410); khi mô phỏng nó nằm ở cookie phiên, KHÔNG ở bảng unlock (D-349).
  const progressByLesson = new Map<string, LessonStatus>();
  const [unlockedIds, progress, overrides] = await Promise.all([
    // Cookie mô phỏng chỉ có nghĩa với nhân sự; không ký nên học sinh giả được.
    loadUnlockedIds(user?.id ?? null, course.id, {
      simulate: opts.simulate && isOwnerOrAdmin,
      guestToken: isGuest ? (opts.guest?.token ?? null) : null,
    }),
    user
      ? prisma.lessonProgress.findMany({
          where: { userId: user.id, lesson: { module: { courseId: course.id } } },
          select: { lessonId: true, status: true },
        })
      : Promise.resolve([]),
    loadViewerOverrides(isGuest ? null : (user?.id ?? null), course.id, {
      isStaff: isOwnerOrAdmin,
    }),
  ]);
  progress.forEach((p) => progressByLesson.set(p.lessonId, p.status as LessonStatus));

  // Transcripts for every AUDIO lesson in the course, in ONE query rather than one
  // per lesson (D-251). Locked modules are filtered out below, not here — the lock
  // is computed per module inside the map.
  const assetTranscripts = await loadAssetTranscripts(
    course.modules.flatMap((m) => m.lessons.map((l) => l.audioUrl)),
  );

  const now = new Date();
  let total = 0;
  let completed = 0;
  let requiredTotal = 0;
  let requiredCompleted = 0;
  const byTypeMap = new Map<string, { total: number; completed: number }>();

  // Mô phỏng học sinh chặt (D-349) — xem chú thích cùng tên ở course-access.ts
  // `getLessonGate`. Chỉ cổng gating, không đụng quyền xem.
  const staffBypass = isOwnerOrAdmin && !opts.simulate;

  const modules: PlayerModule[] = course.modules.map((m) => {
    const mEff = applyLockOverride(m, overrides);
    const lock = computeModuleLock({
      passwordHash: mEff.passwordHash,
      availableFrom: mEff.availableFrom,
      availableUntil: mEff.availableUntil,
      isUnlocked: unlockedIds.has(m.id),
      isOwnerOrAdmin: staffBypass,
      now,
    });
    const sectionById = new Map(m.sections.map((s) => [s.id, s]));

    const allLessons: PlayerLesson[] = m.lessons.map((l) => {
      // Khoá hiệu lực 3 tầng chương → nhóm → bài (D-410). MỌI phép giữ lại nội dung
      // bên dưới đọc \`lessonLock\`, KHÔNG phải \`lock\` của chương.
      const lessonLock = computeAccessLock({
        tiers: lessonLockTiers(
          {
            module: m,
            section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
            lesson: l,
          },
          overrides,
        ),
        unlockedIds,
        isOwnerOrAdmin: staffBypass,
        now,
      });
      total += 1;
      const status = progressByLesson.get(l.id) ?? "NOT_STARTED";
      if (status === "COMPLETED") completed += 1;
      if (!l.optional) {
        requiredTotal += 1;
        if (status === "COMPLETED") requiredCompleted += 1;
      }
      const tc = byTypeMap.get(l.type) ?? { total: 0, completed: 0 };
      tc.total += 1;
      if (status === "COMPLETED") tc.completed += 1;
      byTypeMap.set(l.type, tc);
      const hasRequiredQuiz =
        (l.type === "VIDEO" || l.type === "AUDIO") &&
        !!l.quiz &&
        l.quiz.required &&
        l.quiz.questions.length > 0;
      return {
        id: l.id,
        title: l.title,
        type: l.type,
        sortOrder: l.sortOrder,
        sectionId: l.sectionId,
        optional: l.optional,
        estimatedMinutes: l.estimatedMinutes,
        // A Bunny upload's playback URL is minted here, per request, from the
        // durable `bunnyVideoId` — its CDN token expires, and the stored
        // `videoUrl` may carry a stale pull-zone host (D-193). Embeds
        // (YouTube/Vimeo) and direct files keep their stored URL.
        videoUrl: lessonLock.locked
          ? null
          : l.bunnyVideoId
            ? bunnySignedHlsUrl(l.bunnyVideoId)
            : l.videoUrl,
        bunnyVideoId: lessonLock.locked ? null : l.bunnyVideoId,
        audioUrl: lessonLock.locked ? null : l.audioUrl,
        audioTranscript: lessonLock.locked
          ? null
          : resolveTranscript(l.audioTranscript, assetTranscripts.get(l.audioUrl ?? "")),
        attachments: lessonLock.locked ? [] : l.attachments.map(toPlayerAttachment),
        completionRule: l.completionRule,
        completionThreshold: l.completionThreshold,
        completionEnforced: l.completionEnforced,
        status,
        hasRequiredQuiz,
        lock: lessonLock,
      };
    });

    // Group: ungrouped lessons first, then each section in order.
    const groups: PlayerGroup[] = [];
    const ungrouped = allLessons.filter((l) => l.sectionId == null);
    if (ungrouped.length > 0)
      groups.push({ id: null, title: null, lock: null, lessons: ungrouped });
    for (const s of m.sections) {
      const sEff = applyLockOverride(s, overrides);
      groups.push({
        id: s.id,
        title: s.title,
        // Khoá của riêng tầng NHÓM (D-410).
        lock: computeModuleLock({
          passwordHash: sEff.passwordHash,
          availableFrom: sEff.availableFrom,
          availableUntil: sEff.availableUntil,
          isUnlocked: unlockedIds.has(s.id),
          isOwnerOrAdmin: staffBypass,
          now,
        }),
        lessons: allLessons.filter((l) => l.sectionId === s.id),
      });
    }
    const lessons = groups.flatMap((g) => g.lessons);

    return {
      id: m.id,
      title: m.title,
      summary: m.summary,
      sortOrder: m.sortOrder,
      lock,
      groups,
      lessons,
    };
  });

  let hasCertificate = false;
  if (user && !isGuest) {
    const [certConfig, cert] = await Promise.all([
      prisma.courseCertConfig.findUnique({
        where: { courseId: course.id },
        select: { enabled: true },
      }),
      prisma.certificate.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: course.id } },
        select: { revoked: true },
      }),
    ]);

    if (cert && !cert.revoked) {
      hasCertificate = true;
    } else if (certConfig?.enabled) {
      const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, now);
      const isOwnerEntitled = await hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE);
      const isLearnerEligible = await isEligibleForCertificate(user.id, course.id);
      hasCertificate = isOwnerEntitled && isLearnerEligible;
    }
  }

  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      excerpt: course.excerpt,
      description: course.description,
      coverImage: course.coverImage,
      tags: course.tags,
      visibility: course.visibility,
      ownerId: course.ownerId,
      accentKey: course.accentKey,
      bgType: course.bgType,
      bgColor: course.bgColor,
      bgImage: course.bgImage,
    },
    hasCertificate,
    isOwnerOrAdmin,
    enrolled,
    resumeLessonId,
    progress: {
      total,
      completed,
      requiredTotal,
      requiredCompleted,
      byType: TYPE_ORDER.filter((type) => byTypeMap.has(type)).map((type) => ({
        type,
        ...byTypeMap.get(type)!,
      })),
    },
    modules,
    courseAttachments: course.attachments.map(toPlayerAttachment),
  };
}
