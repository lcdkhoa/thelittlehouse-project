import "server-only";

import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  resolveDueAt,
  applyLockOverride,
} from "./class-schedule-core";
import { viewerOverrideWhere } from "./class-schedule";
import { prisma } from "./prisma";
import { vnDayStart } from "@/utils/format";

export { vnDayStart } from "@/utils/format";

export type UpcomingKind = "DUE" | "OPENS" | "LIVE";

export interface UpcomingItem {
  kind: UpcomingKind;
  at: Date;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  className: string | null; // lớp MANAGED của học sinh, null = tự học
  lessonId: string | null;
  title: string;
  status?: "NOT_SUBMITTED" | "SUBMITTED" | "OVERDUE"; // chỉ DUE
  liveUrl?: string | null; // chỉ LIVE, chỉ khi trong khung giờ (khuôn sessions/route.ts:89-94)
}

export interface RemarkItem {
  submissionId: string;
  lessonId: string;
  courseSlug: string;
  lessonTitle: string;
  grade: number | null;
  maxPoints: number;
  feedback: string;
  status: "GRADED" | "RETURNED";
  gradedAt: Date;
  teacherName: string | null;
}

export interface StudentToday {
  overdue: UpcomingItem[];
  overdueTotal: number;
  upcoming: UpcomingItem[];
  remarks: RemarkItem[];
  dueTodayCount: number;
}

export async function getStudentToday(
  userId: string,
  now: Date,
  opts?: { rangeDays?: number; upcomingLimit?: number; remarksLimit?: number },
): Promise<StudentToday> {
  const rangeDays = opts?.rangeDays ?? 7;
  const upcomingLimit = opts?.upcomingLimit ?? 5;
  const remarksLimit = opts?.remarksLimit ?? 3;

  const nowMs = now.getTime();
  const endRange = new Date(nowMs + rangeDays * 24 * 60 * 60 * 1000);
  const startOfToday = vnDayStart(now);
  const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);

  // Chạy 4 truy vấn song song cố định (không N+1 theo khoá)
  const [enrollments, overrides, submissions, liveSessions] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        userId,
        course: { visibility: { not: "DRAFT" } },
      },
      select: {
        courseId: true,
        classId: true,
        class: {
          select: { id: true, title: true, kind: true },
        },
        course: {
          select: {
            id: true,
            slug: true,
            title: true,
            visibility: true,
            owner: { select: { name: true } },
            modules: {
              orderBy: { sortOrder: "asc" },
              select: {
                id: true,
                title: true,
                availableFrom: true,
                sections: {
                  orderBy: { sortOrder: "asc" },
                  select: {
                    id: true,
                    title: true,
                    availableFrom: true,
                    lessons: {
                      orderBy: { sortOrder: "asc" },
                      select: {
                        id: true,
                        title: true,
                        type: true,
                        availableFrom: true,
                        assignment: {
                          select: {
                            id: true,
                            dueAt: true,
                            maxPoints: true,
                          },
                        },
                      },
                    },
                  },
                },
                lessons: {
                  where: { sectionId: null },
                  orderBy: { sortOrder: "asc" },
                  select: {
                    id: true,
                    title: true,
                    type: true,
                    availableFrom: true,
                    assignment: {
                      select: {
                        id: true,
                        dueAt: true,
                        maxPoints: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.classScheduleOverride.findMany({
      where: viewerOverrideWhere(userId),
      select: CLASS_OVERRIDE_SELECT,
    }),
    prisma.submission.findMany({
      where: {
        userId,
        assignment: {
          lesson: {
            module: {
              course: {
                visibility: { not: "DRAFT" },
              },
            },
          },
        },
      },
      select: {
        id: true,
        assignmentId: true,
        status: true,
        grade: true,
        feedback: true,
        gradedAt: true,
        gradedById: true,
        assignment: {
          select: {
            id: true,
            maxPoints: true,
            lesson: {
              select: {
                id: true,
                title: true,
                module: {
                  select: {
                    course: {
                      select: {
                        id: true,
                        slug: true,
                        visibility: true,
                        owner: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.liveSession.findMany({
      where: {
        course: {
          visibility: { not: "DRAFT" },
          enrollments: { some: { userId } },
        },
        startsAt: {
          gte: new Date(nowMs - 24 * 60 * 60 * 1000),
          lte: endRange,
        },
      },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        courseId: true,
        classId: true,
        title: true,
        url: true,
        startsAt: true,
        durationMinutes: true,
        course: {
          select: {
            id: true,
            slug: true,
            title: true,
          },
        },
      },
    }),
  ]);

  // Lọc khoá DRAFT đề phòng mock hoặc quan hệ trả về
  const activeEnrollments = enrollments.filter(
    (e: { course: { visibility?: string } }) => e.course.visibility !== "DRAFT",
  );

  if (activeEnrollments.length === 0) {
    return {
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 0,
    };
  }

  const overrideMap = collectOverrides(overrides);

  // ── Xử lý Lời phê mới (Remarks) ──
  const remarkCandidates = submissions.filter((s) => {
    if (s.status !== "GRADED" && s.status !== "RETURNED") return false;
    if (!s.feedback || s.feedback.trim() === "") return false;
    if (!s.gradedAt) return false;
    if (s.gradedAt.getTime() < nowMs - 14 * 24 * 60 * 60 * 1000) return false;
    if (s.assignment.lesson.module.course.visibility === "DRAFT") return false;
    return true;
  });

  remarkCandidates.sort((a, b) => b.gradedAt!.getTime() - a.gradedAt!.getTime());
  const topRemarks = remarkCandidates.slice(0, remarksLimit);

  const teacherIds = [
    ...new Set(topRemarks.map((r) => r.gradedById).filter((id): id is string => id != null)),
  ];

  const teacherNameMap = new Map<string, string | null>();
  if (teacherIds.length > 0) {
    const teachers = await prisma.user.findMany({
      where: { id: { in: teacherIds } },
      select: { id: true, name: true },
    });
    for (const t of teachers) {
      teacherNameMap.set(t.id, t.name);
    }
  }

  const remarks: RemarkItem[] = topRemarks.map((s) => {
    const teacherName =
      (s.gradedById ? teacherNameMap.get(s.gradedById) : null) ??
      s.assignment.lesson.module.course.owner?.name ??
      null;
    return {
      submissionId: s.id,
      lessonId: s.assignment.lesson.id,
      courseSlug: s.assignment.lesson.module.course.slug,
      lessonTitle: s.assignment.lesson.title,
      grade: s.grade,
      maxPoints: s.assignment.maxPoints,
      feedback: s.feedback!.trim(),
      status: s.status as "GRADED" | "RETURNED",
      gradedAt: s.gradedAt!,
      teacherName,
    };
  });

  // ── Xử lý Khoá học: Sắp tới (Upcoming) + Quá hạn (Overdue) ──
  const submissionByAssignmentId = new Map(submissions.map((s) => [s.assignmentId, s]));
  const classByCourseId = new Map(activeEnrollments.map((e) => [e.courseId, e.class]));

  const overdue: UpcomingItem[] = [];
  const upcomingList: UpcomingItem[] = [];
  let dueTodayCount = 0;

  for (const e of activeEnrollments) {
    const course = e.course;
    const className = e.class.kind === "MANAGED" ? (e.class.title ?? null) : null;

    for (const m of course.modules) {
      const mEff = applyLockOverride(m, overrideMap);

      // Thu thập tất cả các bài học trong module (kèm section nếu có)
      const sectionLessons = m.sections.flatMap(
        (s: {
          id: string;
          title: string;
          availableFrom: Date | null;
          lessons: Array<{
            id: string;
            title: string;
            type: string;
            availableFrom: Date | null;
            assignment: { id: string; dueAt: Date | null; maxPoints: number } | null;
          }>;
        }) => {
          const sEff = applyLockOverride(s, overrideMap);
          return s.lessons.map((l) => ({ l, sEff }));
        },
      );

      const ungroupedLessons = m.lessons.map(
        (l: {
          id: string;
          title: string;
          type: string;
          availableFrom: Date | null;
          assignment: { id: string; dueAt: Date | null; maxPoints: number } | null;
        }) => ({ l, sEff: null }),
      );
      const allLessons = [...sectionLessons, ...ungroupedLessons];

      for (const { l, sEff } of allLessons) {
        const lEff = applyLockOverride(l, overrideMap);

        // 1. Hạn nộp bài tập (DUE)
        if (l.assignment) {
          const dueAt = resolveDueAt(l.assignment.dueAt, overrideMap.get(l.id));
          if (dueAt != null) {
            const hasSubmitted = submissionByAssignmentId.has(l.assignment.id);
            const dueAtMs = dueAt.getTime();

            // Tính số bài đến hạn hôm nay giờ VN chưa nộp (D-443 S1: dueAt >= now)
            if (
              dueAtMs >= nowMs &&
              dueAtMs >= startOfToday.getTime() &&
              dueAtMs < startOfTomorrow.getTime() &&
              !hasSubmitted
            ) {
              dueTodayCount++;
            }

            if (dueAtMs < nowMs) {
              if (!hasSubmitted) {
                overdue.push({
                  kind: "DUE",
                  at: dueAt,
                  courseId: course.id,
                  courseSlug: course.slug,
                  courseTitle: course.title,
                  className,
                  lessonId: l.id,
                  title: l.title,
                  status: "OVERDUE",
                });
              }
            } else if (dueAtMs <= endRange.getTime()) {
              upcomingList.push({
                kind: "DUE",
                at: dueAt,
                courseId: course.id,
                courseSlug: course.slug,
                courseTitle: course.title,
                className,
                lessonId: l.id,
                title: l.title,
                status: hasSubmitted ? "SUBMITTED" : "NOT_SUBMITTED",
              });
            }
          }
        }

        // 2. Mở bài (OPENS): availableFrom sau khi applyLockOverride (bài, nhóm, chương — lấy mốc sớm nhất còn trong tương lai)
        const candidates: Date[] = [];
        if (lEff.availableFrom && lEff.availableFrom.getTime() > nowMs) {
          candidates.push(lEff.availableFrom);
        }
        if (sEff?.availableFrom && sEff.availableFrom.getTime() > nowMs) {
          candidates.push(sEff.availableFrom);
        }
        if (mEff.availableFrom && mEff.availableFrom.getTime() > nowMs) {
          candidates.push(mEff.availableFrom);
        }

        if (candidates.length > 0) {
          const earliestOpensAt = new Date(Math.min(...candidates.map((d) => d.getTime())));
          if (earliestOpensAt.getTime() <= endRange.getTime()) {
            upcomingList.push({
              kind: "OPENS",
              at: earliestOpensAt,
              courseId: course.id,
              courseSlug: course.slug,
              courseTitle: course.title,
              className,
              lessonId: l.id,
              title: l.title,
            });
          }
        }
      }
    }
  }

  // ── Xử lý Buổi học trực tiếp (LIVE) ──
  for (const s of liveSessions) {
    const userClass = classByCourseId.get(s.courseId);
    if (!userClass) continue;

    // Buổi học chỉ dành cho lớp cụ thể mà khác lớp của học sinh => loại
    if (s.classId != null && s.classId !== userClass.id) continue;

    const startMs = s.startsAt.getTime();
    const endMs = startMs + s.durationMinutes * 60_000;

    // Kiểm tra trong khung giờ theo khuôn sessions/route.ts:89-94
    const inWindow = nowMs >= startMs - s.durationMinutes * 60_000 && nowMs <= endMs;

    if (endMs >= nowMs && startMs <= endRange.getTime()) {
      upcomingList.push({
        kind: "LIVE",
        at: s.startsAt,
        courseId: s.course.id,
        courseSlug: s.course.slug,
        courseTitle: s.course.title,
        className: userClass.kind === "MANAGED" ? userClass.title : null,
        lessonId: null,
        title: s.title,
        liveUrl: inWindow ? s.url : null,
      });
    }
  }

  // Sắp xếp theo thời gian
  overdue.sort((a, b) => a.at.getTime() - b.at.getTime());
  upcomingList.sort((a, b) => a.at.getTime() - b.at.getTime());

  return {
    overdue: overdue.slice(0, 20),
    overdueTotal: overdue.length,
    upcoming: upcomingList.slice(0, upcomingLimit),
    remarks,
    dueTodayCount,
  };
}
