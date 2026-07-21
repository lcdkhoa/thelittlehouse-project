import type { LocalizedString } from "@/utils/resolve-locale";

/**
 * Client-side shapes for the course overview page (D-147) — the serialized
 * (JSON round-tripped) form of CourseOverviewData from get-course-overview.ts.
 */

export interface OverviewLesson {
  id: string;
  title: string;
  type: string;
  estimatedMinutes: number | null;
  optional: boolean;
  sectionId: string | null;
}

export interface OverviewModule {
  id: string;
  title: string;
  summary: string | null;
  sections: { id: string; title: string }[];
  lessons: OverviewLesson[];
}

export interface OverviewSeriesCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  coverPosition: string | null;
  level: string;
  seriesOrder: number;
}

export interface OverviewData {
  course: {
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    description: string | null;
    outcomes: string[];
    coverImage: string | null;
    coverPosition: string | null;
    category: {
      slug: string;
      name: LocalizedString;
      group: string;
      groupName: LocalizedString;
    } | null;
    level: string;
    tags: string[];
    accentKey: string | null;
    visibility: string;
    updatedAt: string;
  };
  instructor: { id: string; name: string; image: string | null; bio: string | null } | null;
  stats: { moduleCount: number; lessonCount: number; totalMinutes: number };
  isOwnerOrAdmin: boolean;
  enrolled: boolean;
  favorited: boolean;
  resumeLessonId: string | null;
  /** The module holding `resumeLessonId` (D-222) — lets EnrollCta's "Continue
   * learning"/"Xem thử" land `/home` on the in-progress module. */
  resumeModuleId: string | null;
  progress: { total: number; completed: number; percent: number } | null;
  /** Server-computed: enrolled AND the course is not yet completed (D-151). */
  canUnenroll: boolean;
  modules: OverviewModule[];
  series: {
    id: string;
    slug: string;
    title: string;
    excerpt: string | null;
    courses: OverviewSeriesCourse[];
  } | null;
}
