import "server-only";
import { prisma } from "./prisma";
import {
  getAttentionItems,
  getGradingQueueCounts,
  getSubmittedLessonsQueue,
  hasTeacherCourses,
  managedUserIdsForHub,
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

export interface TeacherToday {
  hasCourses: boolean;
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

  const memberIds = await managedUserIdsForHub(user);

  const [counts, lessons, attention, sessions] = await Promise.all([
    getGradingQueueCounts(user, undefined, { memberIds }),
    getSubmittedLessonsQueue(user, { take: 5, memberIds }),
    getAttentionItems(user, { now }),
    prisma.liveSession.findMany({
      where: {
        course: teacherCourseScope(user),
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
  ]);

  const overdue = attention
    .filter((a) => a.kind === "OVERDUE")
    .reduce((sum, a) => sum + a.count, 0);

  const integrity = attention
    .filter((a) => a.kind === "INTEGRITY")
    .reduce((sum, a) => sum + a.count, 0);

  const firstTarget =
    counts.submitted > 0 && lessons.length > 0
      ? `/teach/classroom/${lessons[0].courseId}/lessons/${lessons[0].lessonId}`
      : null;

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
