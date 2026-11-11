import "server-only";
import type { LessonType, Visibility } from "@prisma/client";
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  NO_OVERRIDES,
  type ClassOverride,
} from "./class-schedule-core";
import { viewerOverrideWhere } from "./class-schedule";
import { getTrialLesson } from "./course-trial";
import { computeAccessLock, lessonLockTiers, type AccessLock } from "./module-gating";
import { prisma } from "./prisma";
import { readGuestUnlockedIds } from "./guest-sign";
import { verifyShareToken } from "./share-access";
import { readSimUnlockedModuleIds } from "./sim-unlock";
import { effectiveTier } from "./subscription-core";

export interface CourseViewer {
  id: string;
  email: string;
  role: string;
}

/**
 * Ai được ghi danh, theo VAI TRÒ. `assertLearner` (`auth.ts:206`) ném 403 cho role
 * `teacher` — giáo viên soạn bài, không học (D-150). Khách chưa đăng nhập cũng
 * không ghi danh được.
 */
export function canEnrollByRole(viewer: { role: string } | null): boolean {
  return !!viewer && viewer.role !== "teacher";
}

/**
 * Whether `viewer` may see a course's OVERVIEW (hero, description, instructor) —
 * this is the historical `canViewCourse` rule, renamed. The listing query in
 * `courseListWhere` (get-course.ts) mirrors it.
 *   PUBLIC  → anyone
 *   DRAFT   → owner/admin only
 *   PRIVATE → owner/admin, an invited email, or an enrolled learner
 *
 * Dùng cho: trang giới thiệu, danh sách khóa, favorite, và **route ghi danh** —
 * người được mời PHẢI ghi danh được, nếu không thì tính năng chia sẻ khóa PRIVATE
 * (`ShareCourseDialog`) chết hẳn.
 */
export function canViewOverview(
  course: { visibility: Visibility; ownerId: string | null },
  viewer: CourseViewer | null,
  rel: { invited: boolean; enrolled: boolean },
): boolean {
  const isOwnerOrAdmin =
    !!viewer &&
    (viewer.role === "admin" || (viewer.role === "teacher" && viewer.id === course.ownerId));
  if (isOwnerOrAdmin) return true;
  if (course.visibility === "PUBLIC") return true;
  if (course.visibility === "PRIVATE") return rel.invited || rel.enrolled;
  return false; // DRAFT
}

/**
 * Whether `viewer` may read the actual LESSON CONTENT.
 *
 * Đây là chỗ vá lỗ §1.4: trước đây một lời mời cho xem trọn khóa PRIVATE mà **không
 * cần ghi danh** ⇒ mời 200 email = 200 người học, chiếm **0 ghế**, mọi hàng rào sức
 * chứa lách được hoàn toàn bằng lời mời.
 *
 * PRIVATE ⇒ phải **đã ghi danh**… TRỪ người mà hệ thống **không cho ghi danh** (role
 * `teacher`; luật S1). Lý do: `assertLearner` ném 403 cho họ ở route ghi danh, nên
 * nếu chỉ nhận `enrolled` thì giáo viên được mời xem khóa của đồng nghiệp **không
 * xem được và không có cách nào tự cứu** — đường vòng duy nhất là thêm làm trợ giảng,
 * mà `co_teachers_per_course` của gói free = 0 suất. Và họ chưa từng là đường lách:
 * một tài khoản không ghi danh được thì vĩnh viễn 0 ghế, 0 dòng roster, 0 chứng chỉ.
 * Lỗ hổng thật là **học viên** xem nội dung mà không ghi danh.
 *
 * Đo trên production 2026-07-30: nền tảng có 15 tài khoản `teacher` / 7 `student`, và
 * 3 tài khoản `teacher` đã có `LessonProgress` trên khóa họ không sở hữu ⇒ hành vi
 * "giáo viên xem khóa của đồng nghiệp" là thật, không phải giả thuyết.
 */
export function canViewContent(
  course: { visibility: Visibility; ownerId: string | null },
  viewer: CourseViewer | null,
  rel: { invited: boolean; enrolled: boolean },
): boolean {
  const isOwnerOrAdmin =
    !!viewer &&
    (viewer.role === "admin" || (viewer.role === "teacher" && viewer.id === course.ownerId));
  if (isOwnerOrAdmin) return true;
  if (course.visibility === "PUBLIC") return true;
  if (course.visibility !== "PRIVATE") return false; // DRAFT
  if (rel.enrolled) return true;
  return rel.invited && !!viewer && !canEnrollByRole(viewer);
}

/**
 * Ownership lookups for course-tree write authorization. Modules and lessons
 * inherit their owner from the parent course; these helpers resolve that owner
 * so route handlers can pass `ownerId` to `requirePermission`. Return null when
 * the target does not exist (handler maps to 404).
 */

export async function getCourseOwner(
  courseId: string,
): Promise<{ courseId: string; ownerId: string | null; ownerTier: string } | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
  });
  return course
    ? {
        courseId: course.id,
        ownerId: course.ownerId,
        // See getLessonContext's ownerTier — course-scoped capabilities gate on
        // the owner's plan, not the acting author's (D-203).
        ownerTier: effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date()),
      }
    : null;
}

export async function getModuleContext(moduleId: string): Promise<{
  moduleId: string;
  courseId: string;
  ownerId: string | null;
  ownerTier: string;
} | null> {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    select: {
      id: true,
      courseId: true,
      course: { select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } } },
    },
  });
  return mod
    ? {
        moduleId: mod.id,
        courseId: mod.courseId,
        ownerId: mod.course.ownerId,
        ownerTier: effectiveTier(
          mod.course.owner?.tier,
          mod.course.owner?.tierExpiresAt,
          new Date(),
        ),
      }
    : null;
}

export async function getSectionContext(sectionId: string): Promise<{
  sectionId: string;
  moduleId: string;
  courseId: string;
  ownerId: string | null;
  /** Tier hiệu lực của CHỦ khoá — cổng khoá truy cập tính trên đây (D-219, D-410). */
  ownerTier: string;
} | null> {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: {
      id: true,
      moduleId: true,
      module: {
        select: {
          courseId: true,
          course: {
            select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
          },
        },
      },
    },
  });
  return section
    ? {
        sectionId: section.id,
        moduleId: section.moduleId,
        courseId: section.module.courseId,
        ownerId: section.module.course.ownerId,
        ownerTier: effectiveTier(
          section.module.course.owner?.tier,
          section.module.course.owner?.tierExpiresAt,
          new Date(),
        ),
      }
    : null;
}

export async function getLessonContext(lessonId: string): Promise<{
  lessonId: string;
  moduleId: string;
  courseId: string;
  ownerId: string | null;
  /**
   * The course OWNER's effective tier. Course-scoped authoring capabilities
   * (quiz media/chart/groups, rubrics, module locks) resolve on this, never on
   * the acting author's — an ACCEPTED co-teacher passes `requirePermission`, so
   * gating on the actor let a free co-teacher be blocked from editing content
   * the Ultra owner paid for, and an Ultra co-teacher add Ultra-only content to
   * a Premium owner's course (D-203, extending D-152).
   */
  ownerTier: string;
} | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      moduleId: true,
      module: {
        select: {
          courseId: true,
          course: {
            select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
          },
        },
      },
    },
  });
  return lesson
    ? {
        lessonId: lesson.id,
        moduleId: lesson.moduleId,
        courseId: lesson.module.courseId,
        ownerId: lesson.module.course.ownerId,
        ownerTier: effectiveTier(
          lesson.module.course.owner?.tier,
          lesson.module.course.owner?.tierExpiresAt,
          new Date(),
        ),
      }
    : null;
}

/**
 * Resolve course-level view access for a viewer in one query: visibility,
 * ownership, and the invite/enroll relationship. Returns null when the course
 * does not exist. Reused by the course/module/enroll/unlock gating checks so the
 * visibility + invite rule lives in exactly one place.
 *
 * `isOwnerOrAdmin` is the **privileged-teacher** flag: true for the course owner,
 * an admin, OR an accepted co-teacher (Phase 13b). Co-teachers are staff — they
 * bypass visibility/module gating and get the teacher-side views just like the
 * owner. The literal owner id is still returned as `ownerId` for gates that must
 * resolve on the owner's plan.
 */
export async function getCourseViewAccess(
  courseId: string,
  viewer: CourseViewer | null,
): Promise<{
  visibility: Visibility;
  ownerId: string | null;
  isOwnerOrAdmin: boolean;
  /** Quyền xem TRANG GIỚI THIỆU (được mời là đủ). Nghĩa cũ của `canView`. */
  canView: boolean;
  /** Quyền xem NỘI DUNG BÀI HỌC — chặt hơn: PRIVATE cần đã ghi danh (§1.4, S1). */
  canViewContent: boolean;
} | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      visibility: true,
      ownerId: true,
      invites: { where: { email: viewer?.email ?? "" }, select: { id: true } },
      enrollments: { where: { userId: viewer?.id ?? "" }, select: { id: true } },
      teachers: {
        where: { userId: viewer?.id ?? "", status: "ACCEPTED" },
        select: { id: true },
      },
    },
  });
  if (!course) return null;

  const isOwnerOrAdmin =
    !!viewer &&
    (viewer.role === "admin" ||
      (viewer.role === "teacher" && (viewer.id === course.ownerId || course.teachers.length > 0)));
  const rel = {
    invited: course.invites.length > 0,
    enrolled: course.enrollments.length > 0,
  };
  return {
    visibility: course.visibility,
    ownerId: course.ownerId,
    isOwnerOrAdmin,
    canView: isOwnerOrAdmin || canViewOverview(course, viewer, rel),
    canViewContent: isOwnerOrAdmin || canViewContent(course, viewer, rel),
  };
}

/**
 * Id đã mở bằng mật khẩu của người xem trong một khoá học — gộp chương / nhóm / bài
 * (D-410). Cộng cookie mô phỏng khi `simulate` (D-349): cookie chứa id mọi tầng.
 */
export async function loadUnlockedIds(
  userId: string | null,
  courseId: string,
  opts: { simulate?: boolean; guestToken?: string | null } = {},
): Promise<Set<string>> {
  const ids = new Set<string>();
  if (userId) {
    const [mods, secs, lessons] = await Promise.all([
      prisma.moduleUnlock.findMany({
        where: { userId, module: { courseId } },
        select: { moduleId: true },
      }),
      prisma.sectionUnlock.findMany({
        where: { userId, section: { module: { courseId } } },
        select: { sectionId: true },
      }),
      prisma.lessonUnlock.findMany({
        where: { userId, lesson: { module: { courseId } } },
        select: { lessonId: true },
      }),
    ]);
    mods.forEach((u) => ids.add(u.moduleId));
    secs.forEach((u) => ids.add(u.sectionId));
    lessons.forEach((u) => ids.add(u.lessonId));
  }
  if (opts.simulate) {
    for (const id of await readSimUnlockedModuleIds(courseId)) ids.add(id);
  }
  if (!userId && opts.guestToken) {
    for (const id of await readGuestUnlockedIds(courseId, opts.guestToken)) ids.add(id);
  }
  return ids;
}

/**
 * Resolve a lesson's access gate for a viewer: course visibility + invite/enroll
 * (→ `canView`), ownership, and the effective 3-tier lock — module → section →
 * lesson (D-410; schedule + password + unlock). Used by the content route and every
 * lesson API to enforce gating server-side. `canView` replaces the old `published`
 * flag (Decision Log D-41).
 */
export async function getLessonGate(
  lessonId: string,
  user: CourseViewer | null,
  opts: { simulate?: boolean; guestToken?: string | null } = {},
): Promise<{
  courseId: string;
  ownerId: string | null;
  canView: boolean;
  isOwnerOrAdmin: boolean;
  /** Khoá hiệu lực 3 tầng (D-410); là siêu tập của `ModuleLock`. */
  lock: AccessLock;
  /** The viewer's class override for THIS lesson, or null when they follow the course. */
  lessonOverride: ClassOverride | null;
  type: LessonType;
  completionRule: string;
} | null> {
  const overrideSelect = {
    where: viewerOverrideWhere(user?.id ?? null),
    select: CLASS_OVERRIDE_SELECT,
  };
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      type: true,
      completionRule: true,
      // Cột khoá cấp BÀI + cấp NHÓM và trạng thái đã mở của người xem (D-410).
      passwordHash: true,
      availableFrom: true,
      availableUntil: true,
      unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
      classOverrides: overrideSelect,
      section: {
        select: {
          id: true,
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
          classOverrides: overrideSelect,
        },
      },
      module: {
        select: {
          // `id` phục vụ tra cookie mở-khoá-mô-phỏng (D-349). Thiếu nó thì
          // `mod.id` là undefined và lần mở khoá im lặng không bao giờ ăn.
          id: true,
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          courseId: true,
          course: {
            select: {
              visibility: true,
              ownerId: true,
              invites: { where: { email: user?.email ?? "" }, select: { id: true } },
              enrollments: { where: { userId: user?.id ?? "" }, select: { id: true } },
              teachers: {
                where: { userId: user?.id ?? "", status: "ACCEPTED" },
                select: { id: true },
              },
            },
          },
          unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
          classOverrides: overrideSelect,
        },
      },
    },
  });
  if (!lesson) return null;

  const mod = lesson.module;
  // Privileged teacher = owner / admin / accepted co-teacher (Phase 13b).
  const isOwnerOrAdmin =
    !!user &&
    (user.role === "admin" ||
      (user.role === "teacher" &&
        (user.id === mod.course.ownerId || mod.course.teachers.length > 0)));
  // `canView` ở đây mang nghĩa NỘI DUNG (§1.4): mọi người gọi `getLessonGate` đều
  // đang phục vụ nội dung bài — đọc bài, ghi tiến độ, nộp bài, làm quiz, ghi chú,
  // thảo luận. Người xem không phiên chỉ xem được nội dung khi có `?share=` hợp lệ
  // hoặc bài là bài học thử (đợt 4, D-444); `canViewContent` chỉ còn quyết cho
  // người đã đăng nhập.
  const isGuestWithShare =
    !user && opts.guestToken ? await verifyShareToken(mod.courseId, opts.guestToken) : false;
  let canView: boolean;
  if (user) {
    canView =
      isOwnerOrAdmin ||
      canViewContent(mod.course, user, {
        invited: mod.course.invites.length > 0,
        enrolled: mod.course.enrollments.length > 0,
      });
  } else {
    const isTrialLesson = isGuestWithShare
      ? false
      : (await getTrialLesson({ id: mod.courseId }))?.lessonId === lessonId;
    canView = isGuestWithShare || isTrialLesson;
  }
  // Mở khoá khi mô phỏng nằm ở cookie phiên, KHÔNG ở bảng unlock (D-349). Cookie
  // chứa id của MỌI tầng (cuid không trùng giữa các bảng).
  // Chỉ NHÂN SỰ mới được đọc cookie: cookie không ký, nên học sinh tự đặt được —
  // đọc nó cho mọi người là cho học sinh vượt khoá mật khẩu bằng `?simulate=1`.
  const unlockedIds: Set<string> =
    opts.simulate && isOwnerOrAdmin
      ? await readSimUnlockedModuleIds(mod.courseId)
      : new Set<string>();
  if (!user && opts.guestToken) {
    for (const id of await readGuestUnlockedIds(mod.courseId, opts.guestToken)) {
      unlockedIds.add(id);
    }
  }
  // Khoá hiệu lực 3 tầng chương → nhóm → bài (D-410): id đã mở của người xem ở cả
  // ba tầng, cộng cookie mô phỏng ở trên.
  if (mod.unlocks.length > 0) unlockedIds.add(mod.id);
  if (lesson.section && lesson.section.unlocks.length > 0) unlockedIds.add(lesson.section.id);
  if (lesson.unlocks.length > 0) unlockedIds.add(lessonId);
  // Staff always see the course schedule — also while simulating a learner (spec §4.2).
  const overrides = isOwnerOrAdmin
    ? NO_OVERRIDES
    : collectOverrides(mod.classOverrides, lesson.section?.classOverrides, lesson.classOverrides);
  const lock = computeAccessLock({
    tiers: lessonLockTiers(
      {
        module: mod,
        section: lesson.section,
        lesson: { ...lesson, id: lessonId },
      },
      overrides,
    ),
    unlockedIds,
    // Mô phỏng học sinh chặt (D-349). `simulate` chỉ được phép chảy vào ĐÚNG
    // chỗ này — cổng gating. Nhét nó vào bất kỳ phép kiểm visibility nào ở trên
    // là chủ khóa bị 404 khỏi chính khóa DRAFT của mình.
    isOwnerOrAdmin: isOwnerOrAdmin && !opts.simulate,
  });

  return {
    courseId: mod.courseId,
    ownerId: mod.course.ownerId,
    canView,
    isOwnerOrAdmin,
    lock,
    lessonOverride: overrides.get(lessonId) ?? null,
    type: lesson.type,
    completionRule: lesson.completionRule,
  };
}
