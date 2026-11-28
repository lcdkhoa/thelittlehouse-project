export type StudyTimeLesson = {
  id: string;
  moduleId: string;
  required: boolean;
};

export type StudyTimeActivity = {
  lessonId: string;
  firstOpenedAt: Date;
  activeSeconds: number;
};

export type StudyTimeProgress = {
  lessonId: string;
  status: string; // ProgressStatus
  completedAt: Date | null;
  createdAt: Date;
};

export type StudyTimeResult = {
  studyMinutes: number | null; // cột 11
  studyStartedAt: Date | null; // cột 12
  studyFinishedAt: Date | null; // cột 13
  studySpanHours: number | null; // cột 14
  finalTestMinutes: number | null; // cột 15
};

export function computeStudyTime(input: {
  lessons: StudyTimeLesson[];
  finalTestModuleId: string | null;
  activities: StudyTimeActivity[]; // của MỘT học sinh
  progress: StudyTimeProgress[]; // của MỘT học sinh
}): StudyTimeResult {
  const { lessons, finalTestModuleId, activities, progress } = input;

  const lessonMap = new Map<string, StudyTimeLesson>();
  for (const l of lessons) {
    lessonMap.set(l.id, l);
  }

  const isFinalModule = (moduleId: string) =>
    Boolean(finalTestModuleId && moduleId === finalTestModuleId);

  const hLessonIds = new Set<string>();
  const tLessonIds = new Set<string>();
  const hStarLessonIds = new Set<string>();

  for (const l of lessons) {
    if (isFinalModule(l.moduleId)) {
      tLessonIds.add(l.id);
    } else {
      hLessonIds.add(l.id);
      if (l.required) {
        hStarLessonIds.add(l.id);
      }
    }
  }

  const validActivities = activities.filter((a) => lessonMap.has(a.lessonId));
  const hActivities = validActivities.filter((a) => hLessonIds.has(a.lessonId));
  const tActivities = validActivities.filter((a) => tLessonIds.has(a.lessonId));

  // Cột 11: round(Σ activeSeconds trên H / 60)
  // Ô trống khi: em không có dòng LessonActivity nào trên H
  let studyMinutes: number | null = null;
  if (hActivities.length > 0) {
    const totalSecH = hActivities.reduce((acc, a) => acc + (a.activeSeconds || 0), 0);
    studyMinutes = Math.round(totalSecH / 60);
  }

  const validProgress = progress.filter((p) => lessonMap.has(p.lessonId));
  const hProgress = validProgress.filter((p) => hLessonIds.has(p.lessonId));

  // Cột 12: sớm nhất trong {LessonActivity.firstOpenedAt, LessonProgress.createdAt} trên H
  let studyStartedAt: Date | null = null;
  for (const a of hActivities) {
    if (a.firstOpenedAt) {
      const d = a.firstOpenedAt instanceof Date ? a.firstOpenedAt : new Date(a.firstOpenedAt);
      if (!isNaN(d.getTime())) {
        if (!studyStartedAt || d.getTime() < studyStartedAt.getTime()) {
          studyStartedAt = d;
        }
      }
    }
  }
  for (const p of hProgress) {
    if (p.createdAt) {
      const d = p.createdAt instanceof Date ? p.createdAt : new Date(p.createdAt);
      if (!isNaN(d.getTime())) {
        if (!studyStartedAt || d.getTime() < studyStartedAt.getTime()) {
          studyStartedAt = d;
        }
      }
    }
  }

  // Cột 13: muộn nhất LessonProgress.completedAt trên H*, chỉ khi mọi bài H* đều COMPLETED
  // Ô trống khi: còn bài H* chưa xong, hoặc H* rỗng
  let studyFinishedAt: Date | null = null;
  if (hStarLessonIds.size > 0) {
    const hStarProgressByLesson = new Map<string, StudyTimeProgress>();
    for (const p of hProgress) {
      if (hStarLessonIds.has(p.lessonId)) {
        hStarProgressByLesson.set(p.lessonId, p);
      }
    }

    let allCompleted = true;
    let latestCompleted: Date | null = null;

    for (const reqLessonId of hStarLessonIds) {
      const p = hStarProgressByLesson.get(reqLessonId);
      if (!p || p.status !== "COMPLETED" || !p.completedAt) {
        allCompleted = false;
        break;
      }
      const d = p.completedAt instanceof Date ? p.completedAt : new Date(p.completedAt);
      if (isNaN(d.getTime())) {
        allCompleted = false;
        break;
      }
      if (!latestCompleted || d.getTime() > latestCompleted.getTime()) {
        latestCompleted = d;
      }
    }

    if (allCompleted && latestCompleted) {
      studyFinishedAt = latestCompleted;
    }
  }

  // Cột 14: (cột 13 - cột 12) tính bằng giờ, số thực làm tròn 1 chữ số thập phân
  // Ô trống khi: cột 12 hoặc 13 trống; hiệu âm => cũng để trống
  let studySpanHours: number | null = null;
  if (studyStartedAt && studyFinishedAt) {
    const diffMs = studyFinishedAt.getTime() - studyStartedAt.getTime();
    if (diffMs >= 0) {
      const hours = diffMs / (1000 * 60 * 60);
      studySpanHours = Math.round(hours * 10) / 10;
    }
  }

  // Cột 15: round(Σ activeSeconds trên T / 60)
  // Ô trống khi: T rỗng, hoặc em không có dòng LessonActivity nào trên T
  let finalTestMinutes: number | null = null;
  if (tLessonIds.size > 0 && tActivities.length > 0) {
    const totalSecT = tActivities.reduce((acc, a) => acc + (a.activeSeconds || 0), 0);
    finalTestMinutes = Math.round(totalSecT / 60);
  }

  return {
    studyMinutes,
    studyStartedAt,
    studyFinishedAt,
    studySpanHours,
    finalTestMinutes,
  };
}
