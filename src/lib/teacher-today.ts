import "server-only";
import { prisma } from "./prisma";
import {
  getAttentionItems,
  getGradingQueueCounts,
  getSubmittedLessonsQueue,
  hasTeacherCourses,
  managedSubmissionScope,
  teacherCourseScope,
  type HubUser,
} from "./teacher-hub";
import type { LocalizedString } from "@/utils/resolve-locale";
import { vnDayStart } from "@/utils/format";

export { vnDayStart } from "@/utils/format";

export interface TodayQueueLesson {
  lessonId: string;
  lessonTitle: LocalizedString | string;
  courseId: string;
  courseTitle: LocalizedString | string;
  count: number;
  oldestSubmittedAt: Date;
}

export interface TodayLiveSession {
  id: string;
  title: string;
  url: string;
  courseTitle: LocalizedString | string;
  startsAt: Date;
  durationMinutes: number;
}

export interface TeacherStarter {
  hasCourse: boolean;
  hasLesson: boolean;
  hasStudent: boolean;
  firstCourseId: string | null;
}

export interface TeacherToday {
  hasCourses: boolean;
  starter: TeacherStarter;
  toGrade: {
    total: number;
    lessons: TodayQueueLesson[];
    firstTarget: string | null;
  };
  returned: number;
  overdue: number;
  integrity: number;
  live: TodayLiveSession[];
}

export async function getTeacherToday(user: HubUser, now: Date): Promise<TeacherToday> {
  const hasCourses = await hasTeacherCourses(user);
  if (!hasCourses) {
    return {
      hasCourses: false,
      starter: {
        hasCourse: false,
        hasLesson: false,
        hasStudent: false,
        firstCourseId: null,
      },
      toGrade: {
        total: 0,
        lessons: [],
        firstTarget: null,
      },
      returned: 0,
      overdue: 0,
      integrity: 0,
      live: [],
    };
  }

  const startOfToday = vnDayStart(now);
  const queryStart = new Date(startOfToday.getTime() - 600 * 60_000);
  const endOfRange = new Date(startOfToday.getTime() + 8 * 24 * 60 * 60 * 1000);

  const scope = await managedSubmissionScope(user);
  const courseScope = teacherCourseScope(user);

  const [counts, lessons, attention, sessions, course, lesson, enrollment] = await Promise.all([
    getGradingQueueCounts(user, undefined, { scope }),
    getSubmittedLessonsQueue(user, { take: 5, scope }),
    getAttentionItems(user, { now }),
    prisma.liveSession.findMany({
      where: {
        course: courseScope,
        startsAt: {
          gte: queryStart,
          lt: endOfRange,
        },
      },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        title: true,
        url: true,
        startsAt: true,
        durationMinutes: true,
        course: { select: { title: true } },
      },
    }),
    prisma.course.findFirst({
      where: courseScope,
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
    prisma.lesson.findFirst({
      where: { module: { course: courseScope } },
      select: { id: true },
    }),
    prisma.enrollment.findFirst({
      where: { course: courseScope, userId: { not: user.id } },
      select: { id: true },
    }),
  ]);

  const overdue = attention
    .filter((a) => a.kind === "OVERDUE")
    .reduce((sum, a) => sum + a.count, 0);

  const integrity = attention
    .filter((a) => a.kind === "INTEGRITY")
    .reduce((sum, a) => sum + a.count, 0);

  const firstTarget =
    counts.submitted > 0 && lessons.length > 0 ? `/teach/grading/${lessons[0].lessonId}` : null;

  const live: TodayLiveSession[] = sessions
    .filter((s) => s.startsAt.getTime() + s.durationMinutes * 60_000 >= now.getTime())
    .map((s) => ({
      id: s.id,
      title: s.title,
      url: s.url,
      courseTitle: s.course.title,
      startsAt: s.startsAt,
      durationMinutes: s.durationMinutes,
    }));

  return {
    hasCourses: true,
    starter: {
      hasCourse: true,
      hasLesson: lesson !== null,
      hasStudent: enrollment !== null,
      firstCourseId: course?.id ?? null,
    },
    toGrade: {
      total: counts.submitted,
      lessons: lessons.map((l) => ({
        lessonId: l.lessonId,
        lessonTitle: l.lessonTitle,
        courseId: l.courseId,
        courseTitle: l.courseTitle,
        count: l.count,
        oldestSubmittedAt: l.oldestSubmittedAt,
      })),
      firstTarget,
    },
    returned: counts.returned,
    overdue,
    integrity,
    live,
  };
}
