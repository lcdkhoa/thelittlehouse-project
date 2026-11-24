import "server-only";
import { loadClassOverrides } from "./class-schedule";
import { applyLockOverride, resolveDueAt } from "./class-schedule-core";
import {
  sortResearchLessons,
  unitNumber,
  type ResearchSheetContext,
} from "./classroom-excel-research";
import { prisma } from "./prisma";
import { splitItemCode } from "./research-export-common";

/** One lesson of the course as THIS class sees it (spec 2026-11-24 §7). */
export type ResearchLesson = {
  id: string;
  title: string;
  code: string;
  name: string;
  unit: number;
  /** LessonType. */
  type: string;
  optional: boolean;
  moduleId: string;
  moduleTitle: string;
  /** First non-null of lesson → section → module, each after the CLASS override. */
  availableFrom: Date | null;
  /** Assignment due date after the class override; null when the lesson has none. */
  dueAt: Date | null;
  quiz: {
    required: boolean;
    maxAttempts: number | null;
    poolSize: number | null;
    questionCount: number;
  } | null;
  assignment: {
    id: string;
    maxPoints: number;
    questions: unknown | null;
    askRevisionReason: boolean;
  } | null;
  discussionFields: unknown | null;
};

export type ResearchExportContext = ResearchSheetContext & {
  classTitle: string;
  courseTitle: string;
  lessons: ResearchLesson[];
};

/**
 * Loads everything the research sheets share: the class & course titles, the
 * ordered lessons with the CLASS schedule overrides applied, and the per-lesson
 * quiz / assignment / discussion configuration.
 */
export async function loadResearchExportContext(
  base: ResearchSheetContext,
): Promise<ResearchExportContext> {
  const [cls, course, modules, lessons, overrides] = await Promise.all([
    prisma.class.findUnique({ where: { id: base.classId }, select: { title: true } }),
    prisma.course.findUnique({ where: { id: base.courseId }, select: { title: true } }),
    prisma.module.findMany({
      where: { courseId: base.courseId },
      select: { id: true, title: true, sortOrder: true, availableFrom: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.lesson.findMany({
      where: { module: { courseId: base.courseId } },
      select: {
        id: true,
        title: true,
        type: true,
        optional: true,
        sortOrder: true,
        availableFrom: true,
        moduleId: true,
        module: { select: { title: true, sortOrder: true, availableFrom: true } },
        section: { select: { id: true, sortOrder: true, availableFrom: true } },
        quiz: {
          select: {
            required: true,
            maxAttempts: true,
            poolSize: true,
            _count: { select: { questions: true } },
          },
        },
        assignment: {
          select: {
            id: true,
            maxPoints: true,
            dueAt: true,
            questions: true,
            askRevisionReason: true,
          },
        },
        discussionFields: true,
      },
    }),
    loadClassOverrides(base.classId),
  ]);

  const classTitle = cls?.title ?? "";
  const courseTitle = course?.title ?? "";
  const moduleIndexById = new Map<string, number>();
  modules.forEach((module, index) => moduleIndexById.set(module.id, index + 1));

  const sorted = sortResearchLessons(lessons);

  const lessonsOut: ResearchLesson[] = sorted.map((lesson) => {
    const lessonFrom = applyLockOverride(
      { id: lesson.id, availableFrom: lesson.availableFrom },
      overrides,
    ).availableFrom;
    const sectionFrom = lesson.section
      ? applyLockOverride(
          { id: lesson.section.id, availableFrom: lesson.section.availableFrom },
          overrides,
        ).availableFrom
      : null;
    const moduleFrom = applyLockOverride(
      { id: lesson.moduleId, availableFrom: lesson.module.availableFrom },
      overrides,
    ).availableFrom;
    const { code, name } = splitItemCode(lesson.title);

    return {
      id: lesson.id,
      title: lesson.title,
      code,
      name,
      unit: unitNumber(lesson.module.title, courseTitle, moduleIndexById.get(lesson.moduleId) ?? 0),
      type: lesson.type,
      optional: lesson.optional,
      moduleId: lesson.moduleId,
      moduleTitle: lesson.module.title,
      availableFrom: lessonFrom ?? sectionFrom ?? moduleFrom,
      dueAt: lesson.assignment
        ? resolveDueAt(lesson.assignment.dueAt, overrides.get(lesson.id))
        : null,
      quiz: lesson.quiz
        ? {
            required: lesson.quiz.required,
            maxAttempts: lesson.quiz.maxAttempts,
            poolSize: lesson.quiz.poolSize,
            questionCount: lesson.quiz._count.questions,
          }
        : null,
      assignment: lesson.assignment
        ? {
            id: lesson.assignment.id,
            maxPoints: lesson.assignment.maxPoints,
            questions: lesson.assignment.questions,
            askRevisionReason: lesson.assignment.askRevisionReason,
          }
        : null,
      discussionFields: lesson.discussionFields,
    };
  });

  return { ...base, classTitle, courseTitle, lessons: lessonsOut };
}
