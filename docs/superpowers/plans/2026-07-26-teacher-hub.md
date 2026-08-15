# Teacher Hub — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gom sổ điểm, tiến độ học tập và bài nộp của học sinh vào một khu quản lý hai tầng dưới `/teach/classroom`, xem được theo ba trục bài học · học sinh · khóa.

**Architecture:** Hai lib server-only mới (`course-progress.ts`, `teacher-hub.ts`) cung cấp dữ liệu cho các server component dưới `src/app/teach/classroom/`. Không thêm route API nào; phần tương tác dùng lại API sẵn có. `GradebookView` và `SubmissionsManager` được **dùng lại nguyên trạng**, chỉ thêm prop điều hướng.

**Tech Stack:** Next.js 16 App Router (server components), React 19, MUI 9 + Emotion, Prisma 7 / PostgreSQL, i18n qua `src/i18n/messages/{vi,en}.ts`.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-07-26-teacher-hub-design.md` — đọc trước khi bắt đầu bất kỳ task nào.
- **Mockup là chuẩn giao diện bắt buộc:** `docs/superpowers/specs/2026-07-26-teacher-hub-mockup.html`. Mở file này trong trình duyệt trước khi làm task UI. Cấu trúc khối, thứ tự khối, cột bảng, nhãn phải khớp. Lệch thì sửa code, không sửa mockup.
- **KHÔNG viết test, KHÔNG chạy test** (owner đã tạm dừng toàn bộ việc test — `CLAUDE.md` §Testing). Cổng chất lượng mỗi task: `npm run build` **và** `npm run lint`, cả hai phải xanh.
- **KHÔNG chạy `npm run format`** — nó reformat cả repo. Chỉ Prettier đúng file mình sửa.
- **i18n bắt buộc:** mọi chuỗi hiển thị phải qua `t(...)`, khai báo ở **cả** `vi.ts` và `en.ts`. Không hardcode tiếng Việt trong component.
- **Không hardcode màu/kích thước:** dùng `theme.palette.*` / `tokens` từ `@/styles/color`. Không có dark mode (`theme.applyStyles("dark", …)` bị cấm — D-157).
- **Dùng lại component chung**, không tạo bản sao: `ModernPanel`, `ModernTable`, `ModernChip`, `ModernButton`, `ModernBreadcrumb`, `StatStrip`/`Stat`, `PageContainer`, `PageHeader`, `LoadingOverlay`.
- **Route đọc DB:** `export const runtime = "nodejs"` + `export const dynamic = "force-dynamic"`.
- **Server-only lib:** dòng đầu là `import "server-only";`.
- **Phân quyền:** mọi trang hub gọi `isCourseTeacher(user.id, courseId)` (owner ∪ co-teacher ACCEPTED) + admin bypass; không đạt ⇒ `notFound()`.
- **Không migration Prisma, không thêm key vào `FEATURE_REGISTRY`.**
- **Git:** commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By`. Nhánh làm việc: `feat/teacher-hub` (đã tồn tại, spec đã commit ở `80f753a`).
- **Course id, không phải slug**, trong mọi URL hub. URL trong mockup chỉ là minh họa.

## File Structure

**Tạo mới:**

| File                                                                      | Trách nhiệm                                                                                 |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/lib/course-progress.ts`                                              | Tiến độ theo khóa/module/học sinh — nguồn duy nhất                                          |
| `src/lib/teacher-hub.ts`                                                  | Scope khóa của giáo viên, hàng đợi chấm, mục cần chú ý, thống kê bài học, chi tiết học sinh |
| `src/app/teach/classroom/page.tsx`                                        | Tầng 1                                                                                      |
| `src/app/teach/classroom/components/GradingQueue.tsx`                     | Panel "Cần chấm"                                                                            |
| `src/app/teach/classroom/components/AttentionPanel.tsx`                   | Panel "Cần chú ý"                                                                           |
| `src/app/teach/classroom/components/CourseGrid.tsx`                       | Panel "Các lớp đang dạy"                                                                    |
| `src/app/teach/classroom/components/CourseFilter.tsx`                     | Nút lọc theo khóa (client)                                                                  |
| `src/app/teach/classroom/[courseId]/layout.tsx`                           | Breadcrumb + page header + 4 tab                                                            |
| `src/app/teach/classroom/[courseId]/components/ClassroomTabs.tsx`         | 4 tab (client, cần `usePathname`)                                                           |
| `src/app/teach/classroom/[courseId]/page.tsx`                             | Tab Tổng quan                                                                               |
| `src/app/teach/classroom/[courseId]/components/ModuleProgressPanel.tsx`   | "Lớp đang tắc ở đâu"                                                                        |
| `src/app/teach/classroom/[courseId]/lessons/page.tsx`                     | Tab Bài học                                                                                 |
| `src/app/teach/classroom/[courseId]/lessons/LessonStatsTable.tsx`         | Bảng bài học (client, cần row click)                                                        |
| `src/app/teach/classroom/[courseId]/lessons/[lessonId]/page.tsx`          | Bài nộp của một bài                                                                         |
| `src/app/teach/classroom/[courseId]/students/page.tsx`                    | Tab Học sinh                                                                                |
| `src/app/teach/classroom/[courseId]/students/RosterTable.tsx`             | Bảng roster (client)                                                                        |
| `src/app/teach/classroom/[courseId]/students/[userId]/page.tsx`           | Chi tiết học sinh                                                                           |
| `src/app/teach/classroom/[courseId]/students/[userId]/StudentJourney.tsx` | Timeline "Đường đi trong khóa"                                                              |
| `src/app/teach/classroom/[courseId]/gradebook/page.tsx`                   | Tab Sổ điểm                                                                                 |

**Sửa:**

| File                                                         | Sửa gì                                                      |
| ------------------------------------------------------------ | ----------------------------------------------------------- |
| `src/app/teach/components/TeachNav.tsx:18-35`                | Thay tab "Học viên" bằng "Lớp học" → `/teach/classroom`     |
| `src/app/teach/students/page.tsx:40`                         | Scope owner ∪ co-teacher ACCEPTED; dùng `getCourseProgress` |
| `src/app/teach/components/SubmissionsManager.tsx`            | Thêm prop `backHref`/`breadcrumb` + nút ↑↓ bài trước/sau    |
| `src/app/teach/components/GradebookView.tsx`                 | Ô điểm thành `<button>`; prop `onOpenCell`                  |
| `src/app/teach/components/CourseEditor.tsx:718-726`          | Nút Sổ điểm → `/teach/classroom/[id]/gradebook`             |
| `src/app/teach/components/AssignmentConfigPanel.tsx:263-271` | Nút bài nộp → hub                                           |
| `src/app/api/lessons/[id]/submissions/route.ts`              | Bắn notification khi nộp                                    |
| `src/app/api/lessons/[id]/quiz/submit/route.ts:271`          | `ctaUrl` → hub gradebook                                    |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`         | Nhóm khóa `teach.classroom.*`                               |

---

### Task 1: Lib tiến độ dùng chung

Tách logic tiến độ đang nằm rải trong `students/page.tsx:95-127` thành lib, và sửa luôn lỗi bỏ sót co-teacher ở `students/page.tsx:40`.

**Files:**

- Create: `src/lib/course-progress.ts`
- Modify: `src/app/teach/students/page.tsx:40`, `:92-127`

**Interfaces:**

- Consumes: `prisma` từ `@/lib/prisma`
- Produces: `getCourseProgress(courseId, userIds?)`, `getCoursesProgressSummary(courseIds)`, kiểu `CourseProgress` / `ModuleProgress` / `UserProgress` — Task 4, 5, 6, 8 đều dùng

- [ ] **Step 1: Tạo lib**

```ts
// src/lib/course-progress.ts
import "server-only";
import { prisma } from "./prisma";

/**
 * Nguồn duy nhất cho tiến độ học tập của một khóa. Trước đây logic này nằm inline
 * trong /teach/students; hub cần đúng con số đó ở bốn chỗ nên phải tách ra.
 */

export interface UserProgress {
  /** Số bài đã COMPLETED trong phạm vi khóa này. */
  completed: number;
  /** Bài học gần nhất (từ Enrollment), null nếu chưa bắt đầu. */
  lastLessonId: string | null;
}

export interface ModuleProgress {
  moduleId: string;
  title: string;
  sortOrder: number;
  totalLessons: number;
  /** Số học sinh đã hoàn thành TOÀN BỘ bài của module. */
  completedUsers: number;
}

export interface CourseProgress {
  totalLessons: number;
  lessonIds: string[];
  totalStudents: number;
  byUser: Map<string, UserProgress>;
  byModule: ModuleProgress[];
}

export async function getCourseProgress(
  courseId: string,
  userIds?: string[],
): Promise<CourseProgress> {
  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      title: true,
      sortOrder: true,
      lessons: { orderBy: { sortOrder: "asc" }, select: { id: true } },
    },
  });
  const lessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, ...(userIds ? { userId: { in: userIds } } : {}) },
    select: { userId: true, lastLessonId: true },
  });
  const ids = enrollments.map((e) => e.userId);

  const rows =
    ids.length && lessonIds.length
      ? await prisma.lessonProgress.findMany({
          where: { status: "COMPLETED", userId: { in: ids }, lessonId: { in: lessonIds } },
          select: { userId: true, lessonId: true },
        })
      : [];

  const doneByUser = new Map<string, Set<string>>();
  for (const r of rows) {
    const set = doneByUser.get(r.userId) ?? new Set<string>();
    set.add(r.lessonId);
    doneByUser.set(r.userId, set);
  }

  const byUser = new Map<string, UserProgress>(
    enrollments.map((e) => [
      e.userId,
      { completed: doneByUser.get(e.userId)?.size ?? 0, lastLessonId: e.lastLessonId },
    ]),
  );

  const byModule: ModuleProgress[] = modules.map((m) => {
    const mLessonIds = m.lessons.map((l) => l.id);
    // Module rỗng không tính là "ai cũng xong" — 0 bài thì không có gì để xong.
    const completedUsers = mLessonIds.length
      ? ids.filter((uid) => {
          const set = doneByUser.get(uid);
          return !!set && mLessonIds.every((id) => set.has(id));
        }).length
      : 0;
    return {
      moduleId: m.id,
      title: m.title,
      sortOrder: m.sortOrder,
      totalLessons: mLessonIds.length,
      completedUsers,
    };
  });

  return {
    totalLessons: lessonIds.length,
    lessonIds,
    totalStudents: enrollments.length,
    byUser,
    byModule,
  };
}

/**
 * Tóm tắt rẻ cho card lớp ở tầng 1. KHÔNG dùng buildGradebook ở đây — hàm đó là
 * O(học sinh × hạng mục), gọi nó theo vòng lặp qua các khóa sẽ làm chậm trang chủ hub.
 * Chi phí ở đây là O(số khóa) phép count.
 */
export async function getCoursesProgressSummary(
  courseIds: string[],
): Promise<Map<string, { students: number; avgPercent: number }>> {
  const out = new Map<string, { students: number; avgPercent: number }>();
  if (!courseIds.length) return out;

  const modules = await prisma.module.findMany({
    where: { courseId: { in: courseIds } },
    select: { courseId: true, _count: { select: { lessons: true } } },
  });
  const lessonsByCourse = new Map<string, number>();
  for (const m of modules) {
    lessonsByCourse.set(m.courseId, (lessonsByCourse.get(m.courseId) ?? 0) + m._count.lessons);
  }

  const enrollGroups = await prisma.enrollment.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds } },
    _count: { _all: true },
  });
  const studentsByCourse = new Map(enrollGroups.map((g) => [g.courseId, g._count._all]));

  const completedCounts = await Promise.all(
    courseIds.map((id) =>
      prisma.lessonProgress.count({
        where: { status: "COMPLETED", lesson: { module: { courseId: id } } },
      }),
    ),
  );

  courseIds.forEach((id, i) => {
    const students = studentsByCourse.get(id) ?? 0;
    const lessons = lessonsByCourse.get(id) ?? 0;
    const denom = students * lessons;
    out.set(id, {
      students,
      avgPercent: denom > 0 ? Math.round((completedCounts[i] / denom) * 100) : 0,
    });
  });
  return out;
}
```

- [ ] **Step 2: Sửa `/teach/students` dùng lib + sửa scope co-teacher**

Trong `src/app/teach/students/page.tsx`:

Đổi dòng 40 từ:

```ts
const ownerScope: Prisma.CourseWhereInput = user?.role === "admin" ? {} : { ownerId: user?.id };
```

thành (khớp `teach/page.tsx:42-50` — co-teacher ACCEPTED phải thấy roster):

```ts
const ownerScope: Prisma.CourseWhereInput =
  user?.role === "admin"
    ? {}
    : {
        OR: [
          { ownerId: user?.id },
          { teachers: { some: { userId: user?.id, status: "ACCEPTED" } } },
        ],
      };
```

Sửa comment khối ở `:24-29`: bỏ chữ "courses they OWN", thay bằng "courses they teach (owner hoặc co-teacher ACCEPTED)".

Thay khối tính `completedRows`/`completedByUser` (`:92-127`) bằng lib. Query `enrollments` giữ nguyên nhưng **bỏ** phần `course.modules` khỏi `select` (lib lo phần đó), giữ `course: { select: { id: true, title: true } }`:

```ts
// Tiến độ đọc qua lib dùng chung (một nguồn duy nhất cho cả hub).
const pageCourseIds = [...new Set(enrollments.map((e) => e.course.id))];
const progressByCourse = new Map(
  await Promise.all(pageCourseIds.map(async (cid) => [cid, await getCourseProgress(cid)] as const)),
);

const lessonTitles = await prisma.lesson.findMany({
  where: { module: { courseId: { in: pageCourseIds } } },
  select: { id: true, title: true },
});
const titleById = new Map(lessonTitles.map((l) => [l.id, l.title]));

const rows = enrollments.map((e) => {
  const prog = progressByCourse.get(e.course.id);
  const mine = prog?.byUser.get(e.user.id);
  return {
    id: e.id,
    userId: e.user.id,
    courseId: e.course.id,
    name: e.user.name?.trim() || e.user.email,
    email: e.user.email,
    courseTitle: e.course.title,
    currentLesson: e.lastLessonId ? (titleById.get(e.lastLessonId) ?? null) : null,
    completed: mine?.completed ?? 0,
    total: prog?.totalLessons ?? 0,
  };
});
```

Thêm import: `import { getCourseProgress } from "@/lib/course-progress";`

- [ ] **Step 3: Kiểm tra**

```bash
npm run lint
npm run build
```

Cả hai phải xanh. Nếu `build` báo lỗi type ở route đã xóa, xóa `.next` rồi build lại.

- [ ] **Step 4: Rà tay**

Mở `/teach/students`, xác nhận cột Tiến độ vẫn ra đúng số như trước và trang không rỗng.

- [ ] **Step 5: Commit**

```bash
git add src/lib/course-progress.ts src/app/teach/students/page.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): shared course-progress lib; students roster includes co-teachers"
```

---

### Task 2: Lib teacher-hub — scope, hàng đợi, mục cần chú ý

**Files:**

- Create: `src/lib/teacher-hub.ts`

**Interfaces:**

- Consumes: `prisma`, `Prisma` từ `@prisma/client`, `parseQuestions` từ `@/lib/assignment-questions`, `ProctorReport` từ `@/lib/quiz-proctor`
- Produces: `teacherCourseScope(user)`, `getGradingQueue(user, opts)`, `getGradingQueueCounts(user, courseId?)`, `getAttentionItems(user, opts)`; kiểu `QueueItem`, `AttentionItem`, `HubUser` — Task 4 và 5 dùng

- [ ] **Step 1: Tạo lib**

```ts
// src/lib/teacher-hub.ts
import "server-only";
import { Prisma } from "@prisma/client";
import { parseQuestions } from "./assignment-questions";
import { prisma } from "./prisma";
import type { ProctorReport } from "./quiz-proctor";

/** Chỉ cần hai trường này để quyết định phạm vi — nhận cả kết quả getCurrentUser. */
export interface HubUser {
  id: string;
  role: string;
}

/**
 * Các khóa giáo viên này được quản lý: sở hữu HOẶC là co-teacher đã ACCEPTED.
 * Admin bypass (thấy tất cả) — nhất quán với teach/page.tsx:42-50.
 */
export function teacherCourseScope(user: HubUser): Prisma.CourseWhereInput {
  if (user.role === "admin") return {};
  return {
    OR: [{ ownerId: user.id }, { teachers: { some: { userId: user.id, status: "ACCEPTED" } } }],
  };
}

export interface QueueItem {
  submissionId: string;
  status: "SUBMITTED" | "RETURNED";
  submittedAt: Date;
  student: { id: string; name: string; email: string; image: string | null };
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  /** Số câu hỏi viết (D-256); 0 = bài một ô tự do kiểu cũ. */
  questionCount: number;
  attachmentCount: number;
}

/** (a) SUBMITTED + (b) RETURNED. Mặc định cũ nhất trước — bài chờ lâu nhất lên đầu. */
export async function getGradingQueue(
  user: HubUser,
  opts: { courseId?: string; take?: number; skip?: number } = {},
): Promise<QueueItem[]> {
  const course: Prisma.CourseWhereInput = {
    ...teacherCourseScope(user),
    ...(opts.courseId ? { id: opts.courseId } : {}),
  };
  const rows = await prisma.submission.findMany({
    where: {
      status: { in: ["SUBMITTED", "RETURNED"] },
      assignment: { lesson: { module: { course } } },
    },
    orderBy: { submittedAt: "asc" },
    skip: opts.skip ?? 0,
    take: opts.take ?? 5,
    select: {
      id: true,
      status: true,
      submittedAt: true,
      attachments: true,
      user: { select: { id: true, name: true, email: true, image: true } },
      assignment: {
        select: {
          questions: true,
          lesson: {
            select: {
              id: true,
              title: true,
              module: { select: { course: { select: { id: true, title: true } } } },
            },
          },
        },
      },
    },
  });

  return rows.map((r) => ({
    submissionId: r.id,
    status: r.status as "SUBMITTED" | "RETURNED",
    submittedAt: r.submittedAt,
    student: {
      id: r.user.id,
      name: r.user.name?.trim() || r.user.email,
      email: r.user.email,
      image: r.user.image,
    },
    lessonId: r.assignment.lesson.id,
    lessonTitle: r.assignment.lesson.title,
    courseId: r.assignment.lesson.module.course.id,
    courseTitle: r.assignment.lesson.module.course.title,
    questionCount: parseQuestions(r.assignment.questions).length,
    attachmentCount: Array.isArray(r.attachments) ? r.attachments.length : 0,
  }));
}

export async function getGradingQueueCounts(
  user: HubUser,
  courseId?: string,
): Promise<{ submitted: number; returned: number; total: number }> {
  const course: Prisma.CourseWhereInput = {
    ...teacherCourseScope(user),
    ...(courseId ? { id: courseId } : {}),
  };
  const groups = await prisma.submission.groupBy({
    by: ["status"],
    where: {
      status: { in: ["SUBMITTED", "RETURNED"] },
      assignment: { lesson: { module: { course } } },
    },
    _count: { _all: true },
  });
  const submitted = groups.find((g) => g.status === "SUBMITTED")?._count._all ?? 0;
  const returned = groups.find((g) => g.status === "RETURNED")?._count._all ?? 0;
  return { submitted, returned, total: submitted + returned };
}

export interface AttentionItem {
  kind: "INTEGRITY" | "OVERDUE";
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  /** INTEGRITY: số học sinh rủi ro cao. OVERDUE: số em chưa nộp. */
  count: number;
  /** OVERDUE: tổng số học sinh của lớp, để hiện "5/18". */
  totalStudents?: number;
  dueAt?: Date | null;
  /** INTEGRITY: gộp từ các báo cáo, để viết dòng phụ. */
  awayCount?: number;
  copyCount?: number;
}

/** Trần an toàn: một giáo viên rất nhiều lớp vẫn không kéo về vô hạn bản ghi. */
const ATTENTION_SCAN_CAP = 500;

/**
 * (d) cảnh báo liêm chính + (e) quá hạn chưa nộp.
 *
 * (e) chỉ là CON SỐ GỘP ở đây: count(enrollment) − count(submission). Danh sách tên
 * ai chưa nộp chỉ tính ở tầng 2, khi đã khoanh vào một khóa (spec §5.2).
 */
export async function getAttentionItems(
  user: HubUser,
  opts: { courseId?: string } = {},
): Promise<AttentionItem[]> {
  const course: Prisma.CourseWhereInput = {
    ...teacherCourseScope(user),
    ...(opts.courseId ? { id: opts.courseId } : {}),
  };

  // ── (d) Liêm chính ────────────────────────────────────────────────────────
  // `integrity` là Json nên risk phải lọc ở JS; chỉ lấy attempt đã chấm, mới nhất trước.
  const attempts = await prisma.quizAttempt.findMany({
    where: {
      score: { not: null },
      integrity: { not: Prisma.DbNull },
      lesson: { module: { course } },
    },
    orderBy: { createdAt: "desc" },
    take: ATTENTION_SCAN_CAP,
    select: {
      userId: true,
      integrity: true,
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
        },
      },
    },
  });

  const integrityByLesson = new Map<string, AttentionItem & { users: Set<string> }>();
  for (const a of attempts) {
    const report = a.integrity as unknown as ProctorReport | null;
    if (report?.risk !== "high") continue;
    const key = a.lesson.id;
    const acc =
      integrityByLesson.get(key) ??
      ({
        kind: "INTEGRITY" as const,
        courseId: a.lesson.module.course.id,
        courseTitle: a.lesson.module.course.title,
        lessonId: a.lesson.id,
        lessonTitle: a.lesson.title,
        count: 0,
        awayCount: 0,
        copyCount: 0,
        users: new Set<string>(),
      } as AttentionItem & { users: Set<string> });
    // Một học sinh thi lại nhiều lần vẫn chỉ tính là một người cần xem.
    if (!acc.users.has(a.userId)) {
      acc.users.add(a.userId);
      acc.count += 1;
      acc.awayCount = (acc.awayCount ?? 0) + (report.awayCount ?? 0);
      acc.copyCount = (acc.copyCount ?? 0) + (report.copyCount ?? 0);
    }
    integrityByLesson.set(key, acc);
  }

  // ── (e) Quá hạn chưa nộp ──────────────────────────────────────────────────
  const now = new Date();
  const overdueAssignments = await prisma.assignment.findMany({
    where: { dueAt: { lt: now }, lesson: { module: { course } } },
    take: ATTENTION_SCAN_CAP,
    select: {
      id: true,
      dueAt: true,
      _count: { select: { submissions: true } },
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
        },
      },
    },
  });

  const overdueCourseIds = [...new Set(overdueAssignments.map((a) => a.lesson.module.course.id))];
  const enrollGroups = overdueCourseIds.length
    ? await prisma.enrollment.groupBy({
        by: ["courseId"],
        where: { courseId: { in: overdueCourseIds } },
        _count: { _all: true },
      })
    : [];
  const studentsByCourse = new Map(enrollGroups.map((g) => [g.courseId, g._count._all]));

  const overdue: AttentionItem[] = [];
  for (const a of overdueAssignments) {
    const cid = a.lesson.module.course.id;
    const enrolled = studentsByCourse.get(cid) ?? 0;
    // Clamp: học sinh rời lớp SAU khi đã nộp làm hiệu số âm (spec §10.2).
    const missing = Math.max(0, enrolled - a._count.submissions);
    if (missing === 0) continue;
    overdue.push({
      kind: "OVERDUE",
      courseId: cid,
      courseTitle: a.lesson.module.course.title,
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      count: missing,
      totalStudents: enrolled,
      dueAt: a.dueAt,
    });
  }

  // Rủi ro trước, rồi tới quá hạn lâu nhất.
  const integrity = [...integrityByLesson.values()].map(({ users: _users, ...rest }) => rest);
  overdue.sort((x, y) => (x.dueAt?.getTime() ?? 0) - (y.dueAt?.getTime() ?? 0));
  return [...integrity, ...overdue];
}
```

- [ ] **Step 2: Xác nhận tên trường của `ProctorReport`**

Mở `src/lib/quiz-proctor.ts`, xác nhận `ProctorReport` có `risk`, `awayCount`, `copyCount` (chúng được dùng ở `quiz/submit/route.ts:265-273`). Nếu tên khác, sửa theo file thật — **không đoán**.

- [ ] **Step 3: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/teacher-hub.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): teacher-hub data lib (grading queue, attention items)"
```

---

### Task 3: i18n + điều hướng khu vực

**Files:**

- Modify: `src/i18n/messages/vi.ts` (nhánh `teach`, bắt đầu `:1306`), `src/i18n/messages/en.ts` (nhánh `teach` tương ứng), `src/app/teach/components/TeachNav.tsx:18-35`

**Interfaces:**

- Produces: nhóm khóa `teach.classroom.*` — mọi task UI sau dùng

- [ ] **Step 1: Thêm khóa i18n**

Thêm `classroom: { … }` vào **trong** object `teach` ở `vi.ts` (cạnh `gradebook`), và bản đối ứng ở `en.ts`. Đọc cách viết khóa hiện có quanh `teach.gradebook` để khớp phong cách trước khi thêm.

`vi.ts`:

```ts
classroom: {
  navLabel: "Lớp học",
  title: "Lớp học của tôi",
  eyebrow: "Khu quản lý",
  subtitle: "{courses} lớp đang dạy · {students} học viên",
  filterByCourse: "Lọc theo khóa",
  allCourses: "Tất cả các lớp",
  stats: {
    toGrade: "Bài chờ chấm",
    returned: "Chờ nộp lại",
    integrity: "Cảnh báo liêm chính",
    overdue: "Quá hạn chưa nộp",
  },
  queue: {
    title: "Cần chấm",
    oldestFirst: "Cũ nhất trước",
    empty: "Không còn bài nào chờ chấm.",
    viewAll: "Xem cả {count} mục",
    grade: "Chấm",
    view: "Xem",
    questions: "{count} câu hỏi",
    attachments: "{count} tệp đính kèm",
    statusSUBMITTED: "Chờ chấm",
    statusRETURNED: "Đã trả lại · chờ nộp lại",
  },
  attention: {
    title: "Cần chú ý",
    notRequired: "Không phải việc bắt buộc",
    empty: "Không có gì cần chú ý.",
    integrityTitle: "{count} bài thi có dấu hiệu bất thường",
    integrityBody: "Rời tab {away} lần · dán {copy} lần",
    overdueTitle: "{lesson} — {count}/{total} em chưa nộp",
    overdueDays: "Quá hạn {days} ngày",
    seeMissing: "Xem ai chưa nộp",
    riskHigh: "Rủi ro cao",
  },
  courses: {
    title: "Các lớp đang dạy",
    students: "{count} học viên",
    classProgress: "Tiến độ lớp {percent}%",
    pendingChip: "{count} chờ chấm",
    alertChip: "{count} cảnh báo",
    clear: "Không tồn đọng",
    coTeacher: "Đồng giảng",
    empty: "Bạn chưa dạy lớp nào.",
  },
  tabs: {
    overview: "Tổng quan",
    lessons: "Bài học",
    students: "Học sinh",
    gradebook: "Sổ điểm",
  },
  overview: {
    avgProgress: "Tiến độ trung bình lớp",
    avgScore: "Điểm trung bình",
    fallingBehind: "Em đang tụt lại",
    bottleneckTitle: "Lớp đang tắc ở đâu",
    bottleneckHint: "Theo tỉ lệ hoàn thành",
    bottleneck: "Điểm nghẽn",
    classWork: "Việc của lớp này",
    toLessonsTab: "Sang tab Bài học",
    behindSub: "{completed}/{total} bài · dừng ở {module}",
    authorContent: "Soạn nội dung",
    noModules: "Khóa này chưa có module nào.",
  },
  lessons: {
    title: "Bài chấm điểm được",
    colLesson: "Bài",
    colType: "Loại",
    colSubmitted: "Đã nộp",
    colUngraded: "Chưa chấm",
    colMissing: "Chưa nộp",
    colAvg: "Điểm TB",
    colDue: "Hạn nộp",
    typeAssignment: "Tự luận",
    typeQuiz: "Trắc nghiệm",
    autoGraded: "tự chấm",
    gradeN: "Chấm {count} bài",
    onlyPending: "Chỉ bài còn tồn đọng",
    empty: "Khóa này chưa có bài nào chấm điểm được.",
  },
  submissions: {
    heading: "{submitted}/{total} đã nộp",
    ungradedChip: "{count} chưa chấm",
    missingChip: "{count} chưa nộp",
    prev: "Bài trước",
    next: "Bài sau",
  },
  roster: {
    title: "Danh sách học viên",
    search: "Tìm tên hoặc email",
    sortLowest: "Tiến độ thấp trước",
    colCurrent: "Đang học",
    colProgress: "Tiến độ",
    colAvg: "Điểm TB",
    colMissing: "Chưa nộp",
    view: "Xem",
    exportCsv: "Xuất CSV",
    empty: "Lớp này chưa có học viên nào.",
  },
  student: {
    joinedAt: "Vào lớp {date}",
    progressStat: "Tiến độ · {completed}/{total} bài",
    pendingStat: "Bài chờ bạn chấm",
    overdueStat: "Quá hạn chưa nộp",
    itemsTitle: "Bài chấm điểm được",
    inCourseOrder: "Theo thứ tự khóa học",
    journeyTitle: "Đường đi trong khóa",
    statusGraded: "Đã chấm",
    statusPending: "Chờ chấm",
    statusReturned: "Đã trả lại",
    statusMissing: "Chưa nộp",
    statusNotOpen: "Chưa mở",
    viewWork: "Xem bài",
    moduleDone: "Xong",
    moduleHere: "Đang ở đây",
    moduleAhead: "Chưa tới",
    moduleLocked: "Khóa",
    moduleSub: "{completed}/{total} bài",
    removeFromClass: "Gỡ khỏi lớp",
  },
  gradebook: {
    cellHint: "Bấm vào bất kỳ ô điểm nào để mở bài làm của em đó",
  },
},
```

`en.ts` — cùng cấu trúc, bản dịch tiếng Anh (ví dụ `title: "My classes"`, `queue.title: "To grade"`, `attention.title: "Needs attention"`, …). Mọi khóa ở `vi.ts` phải có ở `en.ts`, không thiếu khóa nào.

- [ ] **Step 2: Đổi tab trong TeachNav**

Trong `src/app/teach/components/TeachNav.tsx`, **thay** mục `/teach/students` bằng `/teach/classroom` và đặt nó **ngay sau** "Khóa học" (thứ tự trong mockup: Khóa học · Lớp học · Ngân hàng câu hỏi · Media):

```tsx
items={[
  { href: "/teach", label: t("teach.nav.courses"), icon: <BookOpenIcon size={ICON_SIZE} /> },
  {
    href: "/teach/classroom",
    label: t("teach.classroom.navLabel"),
    icon: <UsersIcon size={ICON_SIZE} />,
  },
  {
    href: "/teach/questions",
    label: t("teach.bank.link"),
    icon: <ClipboardCheckIcon size={ICON_SIZE} />,
  },
  {
    href: "/teach/multimedia",
    label: t("teach.nav.media"),
    icon: <ImageIcon size={ICON_SIZE} />,
  },
]}
```

Sửa luôn comment đầu file (`:9-11`) — nó đang nói "một tab Học viên sẽ được thêm khi trang đó có", nay đã sai.

- [ ] **Step 3: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts src/app/teach/components/TeachNav.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom i18n keys + Lop hoc nav tab"
```

---

### Task 4: Tầng 1 — `/teach/classroom` (bố cục A)

**Đối chiếu mockup:** màn "Tầng 1 · Bố cục A". Thứ tự khối bắt buộc: page header → 4 ô thống kê → panel Cần chấm → panel Cần chú ý → panel Các lớp đang dạy.

**Files:**

- Create: `src/app/teach/classroom/page.tsx`, `src/app/teach/classroom/components/GradingQueue.tsx`, `.../AttentionPanel.tsx`, `.../CourseGrid.tsx`, `.../CourseFilter.tsx`

**Interfaces:**

- Consumes: `getGradingQueue`, `getGradingQueueCounts`, `getAttentionItems`, `teacherCourseScope` (Task 2); `getCoursesProgressSummary` (Task 1); khóa `teach.classroom.*` (Task 3)
- Produces: route `/teach/classroom`

- [ ] **Step 1: Trang server**

```tsx
// src/app/teach/classroom/page.tsx
import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Stack } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getCoursesProgressSummary } from "@/lib/course-progress";
import {
  getAttentionItems,
  getGradingQueue,
  getGradingQueueCounts,
  teacherCourseScope,
} from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StatStrip, { Stat } from "@/components/StatStrip";
import { ClipboardCheckIcon, ClockIcon, RefreshIcon, WarningIcon } from "@/components/icons";
import GradingQueue from "./components/GradingQueue";
import AttentionPanel from "./components/AttentionPanel";
import CourseGrid from "./components/CourseGrid";
import CourseFilter from "./components/CourseFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QUEUE_PREVIEW = 5;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.classroom.title");
}

export default async function ClassroomPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const user = await getCurrentUser();
  const t = await getT();
  if (!user) return null; // layout /teach đã chặn; đây chỉ để hẹp kiểu

  const sp = await searchParams;
  const courseId = sp.course && sp.course !== "all" ? sp.course : undefined;

  const scope: Prisma.CourseWhereInput = teacherCourseScope(user);
  const courses = await prisma.course.findMany({
    where: scope,
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, ownerId: true },
  });
  const courseIds = courses.map((c) => c.id);

  const [queue, counts, attention, progress] = await Promise.all([
    getGradingQueue(user, { courseId, take: QUEUE_PREVIEW }),
    getGradingQueueCounts(user, courseId),
    getAttentionItems(user, { courseId }),
    getCoursesProgressSummary(courseIds),
  ]);

  const integrityCount = attention
    .filter((a) => a.kind === "INTEGRITY")
    .reduce((s, a) => s + a.count, 0);
  const overdueCount = attention
    .filter((a) => a.kind === "OVERDUE")
    .reduce((s, a) => s + a.count, 0);

  // Số việc tồn đọng của từng lớp, để gắn chip lên card.
  const pendingByCourse = new Map<string, number>();
  for (const item of await getGradingQueue(user, { courseId, take: 500 })) {
    pendingByCourse.set(item.courseId, (pendingByCourse.get(item.courseId) ?? 0) + 1);
  }
  const alertsByCourse = new Map<string, number>();
  for (const a of attention.filter((x) => x.kind === "INTEGRITY")) {
    alertsByCourse.set(a.courseId, (alertsByCourse.get(a.courseId) ?? 0) + a.count);
  }

  const totalStudents = [...progress.values()].reduce((s, p) => s + p.students, 0);

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.classroom.eyebrow")}
        title={t("teach.classroom.title")}
        subtitle={t("teach.classroom.subtitle", {
          courses: courses.length,
          students: totalStudents,
        })}
        action={<CourseFilter courses={courses} current={courseId ?? "all"} />}
      />

      <StatStrip>
        <Stat
          icon={<ClipboardCheckIcon size={20} />}
          value={counts.submitted}
          label={t("teach.classroom.stats.toGrade")}
          palette="error"
        />
        <Stat
          icon={<RefreshIcon size={20} />}
          value={counts.returned}
          label={t("teach.classroom.stats.returned")}
          palette="warning"
        />
        <Stat
          icon={<WarningIcon size={20} />}
          value={integrityCount}
          label={t("teach.classroom.stats.integrity")}
          palette="warning"
        />
        <Stat
          icon={<ClockIcon size={20} />}
          value={overdueCount}
          label={t("teach.classroom.stats.overdue")}
          palette="info"
        />
      </StatStrip>

      <Stack spacing={2.5}>
        <GradingQueue items={queue} total={counts.total} courseId={courseId ?? null} />
        <AttentionPanel items={attention} />
        <CourseGrid
          courses={courses.map((c) => ({
            id: c.id,
            title: c.title,
            isOwner: c.ownerId === user.id,
            students: progress.get(c.id)?.students ?? 0,
            avgPercent: progress.get(c.id)?.avgPercent ?? 0,
            pending: pendingByCourse.get(c.id) ?? 0,
            alerts: alertsByCourse.get(c.id) ?? 0,
          }))}
        />
      </Stack>
    </PageContainer>
  );
}
```

**Lưu ý về icon:** tên icon trên đây (`ClipboardCheckIcon`, `ClockIcon`, `RefreshIcon`, `WarningIcon`) phải đối chiếu với `src/components/icons/index.ts` trước khi dùng. Nếu tên nào không có, chọn icon gần nghĩa **đang tồn tại** — không tạo icon mới.

**Lưu ý về `Stat` palette:** kiểm tra `src/components/StatStrip/index.tsx` xem `palette` nhận những giá trị nào (`teach/page.tsx:96-115` dùng `primary`/`info`/`success`). Dùng đúng tập giá trị đó.

- [ ] **Step 2: `GradingQueue.tsx`**

Client component (có nút bấm điều hướng). Dùng `ModernPanel` với `title`, `count`, `toolbar` (chip "Cũ nhất trước"), `bodyPadding={false}`. Mỗi dòng theo mockup:

- lưới 3 cột: avatar 32px · phần chữ · phần phải
- viền trái 3px: `info.main` khi `SUBMITTED`, `warning.main` khi `RETURNED`
- dòng 1: `{tên học sinh} — {tên bài}`
- dòng 2: `{tên lớp} · {N câu hỏi | N tệp} · <ModernChip>` trạng thái
- phải: tuổi bài (`formatDistanceToNow` từ `date-fns`, locale theo `LocaleContext`) + `ModernButton` "Chấm" (primary khi SUBMITTED) / "Xem" (secondary khi RETURNED)
- click cả dòng → `/teach/classroom/{courseId}/lessons/{lessonId}?submission={submissionId}`
- footer panel: nút ghost "Xem cả {total} mục" → `/teach/classroom?...` (đợt 1: link tới tab Bài học của lớp đầu tiên nếu đang lọc, còn không thì ẩn nút khi `total <= items.length`)
- rỗng: `ModernEmptyState` với `teach.classroom.queue.empty`

- [ ] **Step 3: `AttentionPanel.tsx`**

Cùng khuôn dòng như `GradingQueue`. Hai loại:

- `INTEGRITY`: avatar là ô `!` nền `error.light`, viền trái `error.main`, chip "Rủi ro cao", nút "Xem" → `/teach/classroom/{courseId}/gradebook`
- `OVERDUE`: avatar `⏱` nền `warning.light`, viền trái `warning.main`, dòng phụ có "Quá hạn {days} ngày" màu `error.main`, nút "Xem ai chưa nộp" → `/teach/classroom/{courseId}/lessons/{lessonId}`

`days` tính bằng `differenceInCalendarDays(new Date(), dueAt)`.

- [ ] **Step 4: `CourseGrid.tsx`**

`ModernPanel` chứa lưới card `repeat(auto-fit, minmax(268px, 1fr))`. Mỗi card: tiêu đề · dòng "{N} học viên" ↔ "Tiến độ lớp {P}%" · thanh `LinearProgress determinate` · hàng chip: `{pending} chờ chấm` (warning) / `{alerts} cảnh báo` (error) / "Không tồn đọng" (success khi cả hai bằng 0) / "Đồng giảng" (neutral, khi `!isOwner`). Card là `Link` tới `/teach/classroom/{id}`.

- [ ] **Step 5: `CourseFilter.tsx`**

Client. Một `ModernSelect`/`TextField select` (dùng cái đang có trong `StudentsToolbar.tsx` làm mẫu — đọc file đó trước) đẩy `?course=` bằng `router.push`. Mục đầu là "Tất cả các lớp" (`value="all"`).

- [ ] **Step 6: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 7: Rà tay**

Vào `/teach/classroom` bằng tài khoản giáo viên có bài chờ chấm. Đối chiếu từng khối với màn "Tầng 1 · Bố cục A" trong mockup.

- [ ] **Step 8: Commit**

```bash
git add src/app/teach/classroom
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom hub tier-1 dashboard"
```

---

### Task 5: Khung tầng 2 + tab Tổng quan

**Đối chiếu mockup:** màn "Tầng 2 · Tổng quan".

**Files:**

- Create: `src/app/teach/classroom/[courseId]/layout.tsx`, `.../components/ClassroomTabs.tsx`, `.../page.tsx`, `.../components/ModuleProgressPanel.tsx`

**Interfaces:**

- Consumes: `getCourseProgress` (Task 1), `getGradingQueue`/`getGradingQueueCounts` (Task 2), `buildGradebook` từ `@/lib/gradebook`
- Produces: layout dùng chung cho 4 tab; `requireClassroomAccess(courseId)` — Task 6, 7, 8, 9 dùng

- [ ] **Step 1: Guard dùng chung + layout**

```tsx
// src/app/teach/classroom/[courseId]/layout.tsx
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Box, Stack, Typography } from "@mui/material";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { prisma } from "@/lib/prisma";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import { tokens } from "@/styles/color";
import ClassroomTabs from "./components/ClassroomTabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Guard dùng chung cho mọi trang trong hub của một lớp: owner ∪ co-teacher
 * ACCEPTED ∪ admin. Không đạt ⇒ 404 (không phải 403 — không tiết lộ khóa có tồn tại).
 * Cùng khuôn với gradebook/page.tsx:28.
 */
export async function requireClassroomAccess(courseId: string) {
  const user = await getCurrentUser();
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, slug: true, ownerId: true },
  });
  if (!course) notFound();
  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed || !user) notFound();
  return { user, course };
}

export default async function ClassroomCourseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const { course } = await requireClassroomAccess(courseId);
  const t = await getT();

  const [students, modules, lessons] = await Promise.all([
    prisma.enrollment.count({ where: { courseId } }),
    prisma.module.count({ where: { courseId } }),
    prisma.lesson.count({ where: { module: { courseId } } }),
  ]);

  return (
    <Box
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <ModernBreadcrumb
        items={[
          { label: t("teach.classroom.navLabel"), href: "/teach/classroom" },
          { label: course.title },
        ]}
        sx={{ mb: 1.5 }}
      />
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "flex-end" }, justifyContent: "space-between", gap: 1.5, mb: 2 }}
      >
        <Box>
          <Typography variant="h4">{course.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("teach.classroom.courses.students", { count: students })} · {modules} module ·{" "}
            {lessons} bài
          </Typography>
        </Box>
      </Stack>
      <ClassroomTabs courseId={courseId} sx={{ mb: 3 }} />
      {children}
    </Box>
  );
}
```

**Chú ý:** dòng "· {modules} module · {lessons} bài" ở trên là **hardcode tiếng Việt — phải thay bằng khóa i18n** `teach.classroom.courseMeta` với tham số `{students, modules, lessons}`. Thêm khóa đó vào `vi.ts`/`en.ts` trong task này.

- [ ] **Step 2: `ClassroomTabs.tsx`**

Client (`usePathname`). 4 tab underline theo mockup, cùng phong cách `SectionNav` (đọc `src/components/SectionNav/index.tsx` để khớp style: `borderBottom: 2px`, `primary.main` khi active). Tab "Bài học" mang badge số bài chờ chấm — nhận qua prop `pendingCount` từ layout (layout gọi `getGradingQueueCounts(user, courseId)`).

Href: `/teach/classroom/{id}` · `/lessons` · `/students` · `/gradebook`. Active theo longest-prefix, đúng cách `SectionNav:37-40` làm — nếu không thì tab Tổng quan sẽ luôn active trên mọi tab con.

- [ ] **Step 3: Tab Tổng quan (`page.tsx`)**

Bố cục: `StatStrip` 4 ô → lưới 2 cột `1.65fr 1fr`:

- trái: `ModuleProgressPanel`
- phải: panel "Việc của lớp này" (3 dòng đầu của `getGradingQueue(user, { courseId, take: 3 })`, footer link sang tab Bài học) + panel "Em đang tụt lại" (3 em có `%` thấp nhất từ `getCourseProgress`).

4 ô: tiến độ TB lớp (trung bình `completed/totalLessons` trên các học sinh) · số bài chờ chấm · điểm TB · số em tụt lại (`% < 40`).

Điểm TB lấy từ `buildGradebook(courseId)` — **quy về phần trăm rồi mới lấy trung bình**, đúng cách `GradebookView.tsx:154-166` làm. Điểm quiz là %, điểm assignment là điểm số trên `max` khác nhau; cộng thẳng là ra số sai.

- [ ] **Step 4: `ModuleProgressPanel.tsx`**

Mỗi module một dòng: tên đậm ↔ `{completedUsers}/{totalStudents}` bên phải, dưới là `LinearProgress`. Module gắn chip "Điểm nghẽn" (`warning`) là module có **mức tụt lớn nhất so với module liền trước** và tỉ lệ hoàn thành < 50%; thanh của nó tô `warning.main`. Khóa chưa có module: `ModernEmptyState` với `teach.classroom.overview.noModules`.

- [ ] **Step 5: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 6: Rà tay theo vai**

- Tài khoản **owner**: vào được, thấy đủ.
- Tài khoản **co-teacher ACCEPTED** của cùng khóa: vào được, thấy y hệt.
- Tài khoản **học sinh** đã ghi danh: `/teach/classroom/<id>` phải ra 404.

- [ ] **Step 7: Commit**

```bash
git add src/app/teach/classroom/[courseId] src/i18n/messages
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom course shell + overview tab"
```

---

### Task 6: Tab Bài học

**Đối chiếu mockup:** màn "Tầng 2 · Bài học".

**Files:**

- Create: `src/app/teach/classroom/[courseId]/lessons/page.tsx`, `.../lessons/LessonStatsTable.tsx`
- Modify: `src/lib/teacher-hub.ts` (thêm `getCourseLessonStats`)

**Interfaces:**

- Consumes: `buildGradebook`, `getGradebookItems` từ `@/lib/gradebook`; `requireClassroomAccess` (Task 5)
- Produces: `getCourseLessonStats(courseId)` trả `LessonStat[]` — Task 8 dùng lại cho cột "Chưa nộp" của roster

- [ ] **Step 1: Thêm `getCourseLessonStats` vào `src/lib/teacher-hub.ts`**

```ts
import { buildGradebook } from "./gradebook";

export interface LessonStat {
  lessonId: string;
  assignmentId: string | null;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  max: number;
  moduleTitle: string;
  questionCount: number;
  /** Số học sinh đã nộp / đã có điểm. */
  submitted: number;
  totalStudents: number;
  /** Chỉ ASSIGNMENT: số bài SUBMITTED/RETURNED. QUIZ luôn 0 (máy chấm). */
  ungraded: number;
  /** null = bài không đặt hạn ⇒ cột để TRỐNG, không hiện 0. */
  missing: number | null;
  avgPercent: number | null;
  dueAt: Date | null;
  highRisk: number;
}

/**
 * Thống kê từng hạng mục chấm điểm của một khóa.
 *
 * Dùng buildGradebook một lần cho cả khóa (KHÔNG phân trang) — chấp nhận được ở
 * tầng 2 vì đã khoanh vào một lớp, và giữ được một nguồn sự thật duy nhất cho điểm.
 * Cấm dùng ở tầng 1 theo vòng lặp qua các khóa (spec §5.2).
 */
export async function getCourseLessonStats(courseId: string): Promise<LessonStat[]> {
  const gb = await buildGradebook(courseId);
  const totalStudents = gb.totalStudents;

  const meta = await prisma.lesson.findMany({
    where: { module: { courseId }, type: { in: ["QUIZ", "ASSIGNMENT"] } },
    select: {
      id: true,
      module: { select: { title: true } },
      assignment: { select: { dueAt: true, questions: true } },
    },
  });
  const metaById = new Map(meta.map((m) => [m.id, m]));

  return gb.items.map((item) => {
    const m = metaById.get(item.lessonId);
    const cells = gb.students.map((s) => s.cells[item.lessonId]);

    const submitted = cells.filter((c) => c && (c.score != null || c.status != null)).length;
    const ungraded =
      item.type === "ASSIGNMENT"
        ? cells.filter((c) => c?.status === "SUBMITTED" || c?.status === "RETURNED").length
        : 0;
    const scored = cells
      .map((c) => (c?.score != null && item.max > 0 ? (c.score / item.max) * 100 : null))
      .filter((v): v is number => v != null);
    const dueAt = m?.assignment?.dueAt ?? null;

    return {
      lessonId: item.lessonId,
      assignmentId: item.assignmentId,
      title: item.title,
      type: item.type,
      max: item.max,
      moduleTitle: m?.module.title ?? "",
      questionCount: parseQuestions(m?.assignment?.questions).length,
      submitted,
      totalStudents,
      ungraded,
      // Chỉ có nghĩa khi bài đặt hạn và hạn đã qua; clamp ≥ 0.
      missing:
        dueAt && dueAt.getTime() < Date.now() ? Math.max(0, totalStudents - submitted) : null,
      avgPercent: scored.length
        ? Math.round(scored.reduce((s, v) => s + v, 0) / scored.length)
        : null,
      dueAt,
      highRisk: cells.filter((c) => c?.integrity?.risk === "high").length,
    };
  });
}
```

- [ ] **Step 2: Trang + bảng**

`page.tsx` gọi `requireClassroomAccess(courseId)` rồi `getCourseLessonStats(courseId)`, truyền xuống `LessonStatsTable` (client, cần `onRowClick`).

Cột theo đúng mockup: **Bài · Loại · Đã nộp · Chưa chấm · Chưa nộp · Điểm TB · Hạn nộp · (nút)**.

Quy tắc hiển thị **bắt buộc** (đây là chỗ dễ làm sai):

- Cột **Bài**: tên đậm, dòng dưới nhỏ xám `{moduleTitle}` + ` · {N} câu hỏi` nếu `questionCount > 0`.
- Cột **Đã nộp**: `{submitted}` + `/{totalStudents}` xám.
- Cột **Chưa chấm**: ASSIGNMENT → `ModernChip` warning số, hoặc chip success `0`. QUIZ → chip neutral `t("teach.classroom.lessons.autoGraded")`, **không phải số 0**.
- Cột **Chưa nộp**: `missing === null` ⇒ **ô trống**, không hiện `0`. `missing > 0` và đã quá hạn ⇒ chip error.
- Cột **Điểm TB**: `null` ⇒ `—`. Có ⇒ màu theo ngưỡng ≥70 success, ≥50 warning, còn lại error (giống `GradebookView.tsx:98`).
- Cột **Hạn nộp**: quá hạn ⇒ `Quá hạn {n} ngày` màu error; chưa tới hạn ⇒ `dd/MM`; không hạn ⇒ `—`.
- Nút cuối: `ungraded > 0` ⇒ primary "Chấm {n} bài"; `highRisk > 0` ⇒ chip error "{n} cảnh báo"; còn lại ⇒ trống.
- Click dòng ⇒ `/teach/classroom/{courseId}/lessons/{lessonId}`.

Chip lọc "Chỉ bài còn tồn đọng" trên `toolbar` của `ModernPanel`: state client, lọc `ungraded > 0 || (missing ?? 0) > 0`.

- [ ] **Step 3: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/teacher-hub.ts "src/app/teach/classroom/[courseId]/lessons"
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom lessons tab with per-lesson stats"
```

---

### Task 7: Màn chấm bài + điều hướng bài trước/sau

**Đối chiếu mockup:** màn "Màn chấm bài".

**Files:**

- Create: `src/app/teach/classroom/[courseId]/lessons/[lessonId]/page.tsx`
- Modify: `src/app/teach/components/SubmissionsManager.tsx`

**Interfaces:**

- Consumes: `SubmissionsManager` sẵn có; `parseQuestions` từ `@/lib/assignment-questions`
- Produces: route màn chấm; prop mới `breadcrumbItems`, `initialSubmissionId` trên `SubmissionsManager`

- [ ] **Step 1: Trang bọc**

Sao khuôn `src/app/teach/lessons/[id]/submissions/page.tsx:16-49` (đọc file đó trước), khác ba điểm:

1. Guard dùng `requireClassroomAccess(courseId)` thay vì tự gọi `isCourseTeacher`, và **kiểm tra lesson thuộc đúng courseId** — nếu không thì `notFound()`. Không có bước này thì đổi `courseId` trên URL sẽ vẽ breadcrumb của lớp A quanh bài của lớp B.
2. Truyền `breadcrumbItems` đủ 4 cấp: Lớp học → {course.title} → Bài học → {lesson.title}.
3. Truyền `initialSubmissionId` từ `searchParams.submission` (hàng đợi tầng 1 dẫn vào kèm tham số này để mở thẳng ngăn kéo).

- [ ] **Step 2: Prop breadcrumb cho `SubmissionsManager`**

Thay khối `ModernBreadcrumb` cứng (`SubmissionsManager.tsx:321-328`) bằng prop:

```tsx
breadcrumbItems?: { label: string; href?: string }[];
```

Không truyền ⇒ giữ nguyên breadcrumb cũ (trang `/teach/lessons/[id]/submissions` vẫn sống ở đợt 1, không được làm hỏng nó).

- [ ] **Step 3: Mở sẵn một bài nộp**

Thêm prop `initialSubmissionId?: string | null`. Sau khi `load()` xong lần đầu, nếu có id khớp trong `rows` thì gọi `openGrade(row)` một lần (dùng `useRef` để không mở lại mỗi lần `rows` đổi).

- [ ] **Step 4: Nút bài trước / bài sau**

Trong header ngăn kéo, thêm hai nút icon. `ModernFormDrawer` nhận tiêu đề qua prop `title` — kiểm tra file `src/components/ModernFormDrawer/index.tsx` xem có slot cho action ở header không; **nếu chưa có thì thêm prop `headerAction?: ReactNode`** (mở rộng component chung, đúng quy ước "extend, đừng fork").

```tsx
const activeIndex = active ? rows.findIndex((r) => r.id === active.id) : -1;
const goRelative = (delta: -1 | 1) => {
  const next = rows[activeIndex + delta];
  if (next) void openGrade(next);
};
```

Nút lên `disabled` khi `activeIndex <= 0`; nút xuống `disabled` khi `activeIndex < 0 || activeIndex >= rows.length - 1`. **Không vòng lại** đầu danh sách. `aria-label` lấy từ `teach.classroom.submissions.prev` / `.next`.

Bỏ điểm chưa lưu khi chuyển bài là hành vi chấp nhận được ở đợt 1 (giống hành vi đóng ngăn kéo hiện tại) — nhưng nếu `ModernFormDrawer` đã có cơ chế cảnh báo thay đổi chưa lưu thì dùng lại, đừng viết mới.

- [ ] **Step 5: Header số liệu**

Trên bảng, thêm dòng theo mockup: `{submitted}/{total} đã nộp` + chip `{n} chưa chấm` + chip `{n} chưa nộp`. Số lấy từ `rows` + `enrolledCount` truyền từ page.

- [ ] **Step 6: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 7: Rà tay**

Mở một bài có ≥3 bài nộp. Bấm ↓ ba lần liên tiếp: phải nhảy đúng thứ tự bảng, nút disable ở bài cuối. Vào lại từ `/teach/lessons/<id>/submissions` (route cũ): breadcrumb cũ vẫn đúng, không vỡ.

- [ ] **Step 8: Commit**

```bash
git add "src/app/teach/classroom/[courseId]/lessons/[lessonId]" src/app/teach/components/SubmissionsManager.tsx src/components/ModernFormDrawer
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom grading screen with prev/next navigation"
```

---

### Task 8: Tab Học sinh + trang chi tiết học sinh

**Đối chiếu mockup:** hai màn "Tầng 2 · Học sinh" và "Chi tiết học sinh".

**Files:**

- Create: `src/app/teach/classroom/[courseId]/students/page.tsx`, `.../students/RosterTable.tsx`, `.../students/[userId]/page.tsx`, `.../students/[userId]/StudentJourney.tsx`
- Modify: `src/lib/teacher-hub.ts` (thêm `getStudentDetail`)

**Interfaces:**

- Consumes: `getCourseProgress` (Task 1), `buildGradebook`, `getCourseLessonStats` (Task 6), `requireClassroomAccess` (Task 5), `RemoveStudentButton` từ `src/app/teach/students/components/`
- Produces: `getStudentDetail(courseId, userId)`

- [ ] **Step 1: `getStudentDetail` trong `src/lib/teacher-hub.ts`**

```ts
export interface StudentItemRow {
  lessonId: string;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  max: number;
  score: number | null;
  status: "GRADED" | "SUBMITTED" | "RETURNED" | "MISSING" | "LOCKED";
}

export interface StudentDetail {
  user: { id: string; name: string; email: string; image: string | null };
  enrolledAt: Date;
  completed: number;
  totalLessons: number;
  avgPercent: number | null;
  pendingForTeacher: number;
  overdueMissing: number;
  items: StudentItemRow[];
  modules: {
    moduleId: string;
    title: string;
    totalLessons: number;
    completedLessons: number;
    locked: boolean;
    state: "DONE" | "CURRENT" | "AHEAD";
  }[];
}

export async function getStudentDetail(
  courseId: string,
  userId: string,
): Promise<StudentDetail | null> {
  const enrollment = await prisma.enrollment.findFirst({
    where: { courseId, userId },
    select: {
      enrolledAt: true,
      user: { select: { id: true, name: true, email: true, image: true } },
    },
  });
  if (!enrollment) return null;

  const [gb, stats] = await Promise.all([
    buildGradebook(courseId, { userIds: [userId] }),
    getCourseLessonStats(courseId),
  ]);
  const cells = gb.students[0]?.cells ?? {};
  const dueByLesson = new Map(stats.map((s) => [s.lessonId, s.dueAt]));

  // Module + tiến độ + trạng thái khóa. passwordHash/availableFrom/availableUntil
  // là ba cách khóa module trong schema (prisma/schema.prisma:723-726).
  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      title: true,
      passwordHash: true,
      availableFrom: true,
      availableUntil: true,
      lessons: { select: { id: true } },
    },
  });
  const lessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));
  const done = new Set(
    (
      await prisma.lessonProgress.findMany({
        where: { status: "COMPLETED", userId, lessonId: { in: lessonIds } },
        select: { lessonId: true },
      })
    ).map((r) => r.lessonId),
  );

  const now = new Date();
  let currentSeen = false;
  const moduleRows = modules.map((m) => {
    const total = m.lessons.length;
    const completedLessons = m.lessons.filter((l) => done.has(l.id)).length;
    const locked =
      !!m.passwordHash ||
      (!!m.availableFrom && m.availableFrom > now) ||
      (!!m.availableUntil && m.availableUntil < now);
    let state: "DONE" | "CURRENT" | "AHEAD";
    if (total > 0 && completedLessons === total) state = "DONE";
    else if (!currentSeen) {
      state = "CURRENT";
      currentSeen = true;
    } else state = "AHEAD";
    return { moduleId: m.id, title: m.title, totalLessons: total, completedLessons, locked, state };
  });

  const items: StudentItemRow[] = gb.items.map((it) => {
    const cell = cells[it.lessonId];
    const due = dueByLesson.get(it.lessonId) ?? null;
    let status: StudentItemRow["status"];
    if (cell?.status === "SUBMITTED") status = "SUBMITTED";
    else if (cell?.status === "RETURNED") status = "RETURNED";
    else if (cell?.score != null) status = "GRADED";
    else if (due && due < now) status = "MISSING";
    else status = "LOCKED";
    return {
      lessonId: it.lessonId,
      title: it.title,
      type: it.type,
      max: it.max,
      score: cell?.score ?? null,
      status,
    };
  });

  const pcts = items
    .map((i) => (i.score != null && i.max > 0 ? (i.score / i.max) * 100 : null))
    .filter((v): v is number => v != null);

  return {
    user: {
      id: enrollment.user.id,
      name: enrollment.user.name?.trim() || enrollment.user.email,
      email: enrollment.user.email,
      image: enrollment.user.image,
    },
    enrolledAt: enrollment.enrolledAt,
    completed: [...done].length,
    totalLessons: lessonIds.length,
    avgPercent: pcts.length ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : null,
    pendingForTeacher: items.filter((i) => i.status === "SUBMITTED" || i.status === "RETURNED")
      .length,
    overdueMissing: items.filter((i) => i.status === "MISSING").length,
    items,
    modules: moduleRows,
  };
}
```

**Chú ý:** `status: "LOCKED"` ở trên là nhãn gộp cho "chưa tới lượt / chưa mở"; trong bảng nó hiển thị là `teach.classroom.student.statusNotOpen` ("Chưa mở"), còn `MISSING` hiển thị "Chưa nộp". Đừng đảo hai cái.

- [ ] **Step 2: Tab Học sinh**

Roster của **một** khóa. Cột theo mockup: **Học viên · Đang học · Tiến độ · Điểm TB · Chưa nộp · (nút Xem)**. Dữ liệu: `getCourseProgress(courseId)` + `buildGradebook(courseId)` (một lần, không phân trang trên trang này — nếu lớp > 200 em thì thêm phân trang bằng `ModernTable` `paginated`/`basePath` như `StudentsTable.tsx:108-121`).

- **Không** đặt nút "Gỡ khỏi lớp" trên bảng (spec §6.5) — nó nằm ở trang chi tiết.
- Toolbar: ô tìm kiếm + chip "Tiến độ thấp trước". Mặc định sắp theo `%` tăng dần.
- Click dòng ⇒ `/teach/classroom/{courseId}/students/{userId}`.

- [ ] **Step 3: Trang chi tiết học sinh**

`requireClassroomAccess` → `getStudentDetail`; `null` ⇒ `notFound()` (em này không thuộc lớp này).

Bố cục theo mockup: header có avatar 48px + tên + dòng phụ (email · vào lớp · hoạt động gần nhất) + nút `RemoveStudentButton` (dùng lại component sẵn có ở `src/app/teach/students/components/RemoveStudentButton.tsx`) → `StatStrip` 4 ô → lưới 2 cột: bảng "Bài chấm điểm được" (trái) + `StudentJourney` (phải).

- Dòng có `status === "SUBMITTED"` tô nền `warning.light` nhạt và có nút primary "Chấm" → `/teach/classroom/{courseId}/lessons/{lessonId}?submission=...`. Vì `StudentItemRow` chưa mang `submissionId`, ở đợt 1 link **không kèm** `?submission=` — chỉ tới trang bài, giáo viên bấm đúng dòng. (Muốn mở thẳng thì phải thêm `submissionId` vào `StudentItemRow`; làm được nhưng không bắt buộc.)
- **Bỏ nút "Nhắn tin"** có trong mockup — hệ thống chưa có nhắn tin 1-1 (spec §9).

- [ ] **Step 4: `StudentJourney.tsx`**

Timeline theo mockup: mỗi module một dòng — chấm tròn (`DONE` xanh đặc, `CURRENT` vàng có quầng, `AHEAD` rỗng) · tên module + dòng phụ `{completed}/{total} bài` · chip trạng thái bên phải. Module `locked` hiện chip có icon khóa với nhãn `teach.classroom.student.moduleLocked` — để không nhầm "em này lười" với "em này chưa được mở khóa".

- [ ] **Step 5: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 6: Rà tay riêng tư**

Mở chi tiết một học sinh đang học **hai** lớp khác nhau (một của bạn, một của giáo viên khác). Xác nhận trang **chỉ** hiện dữ liệu của lớp đang xem.

- [ ] **Step 7: Commit**

```bash
git add src/lib/teacher-hub.ts "src/app/teach/classroom/[courseId]/students"
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom roster + per-student detail page"
```

---

### Task 9: Tab Sổ điểm + ô điểm bấm được

**Đối chiếu mockup:** màn "Tầng 2 · Sổ điểm".

**Files:**

- Create: `src/app/teach/classroom/[courseId]/gradebook/page.tsx`
- Modify: `src/app/teach/components/GradebookView.tsx`

**Interfaces:**

- Consumes: `buildGradebook`; `GradebookView` sẵn có
- Produces: prop mới `cellHrefFn` + `hideChrome` trên `GradebookView`

- [ ] **Step 1: Trang tab**

Sao `src/app/teach/courses/[id]/gradebook/page.tsx:12-45`, đổi guard sang `requireClassroomAccess` và truyền `basePath` mới. **Không xóa** trang cũ.

- [ ] **Step 2: `GradebookView` — hai prop mới**

```tsx
/** Khi có: bọc mỗi ô điểm trong một link tới bài làm của (học sinh × bài) đó. */
cellHrefFn?: (args: { userId: string; item: GradebookItem }) => string | null;
/** Ẩn breadcrumb + tiêu đề riêng của trang cũ khi nhúng trong khung tab của hub. */
hideChrome?: boolean;
/** Đường dẫn phân trang; mặc định giữ nguyên route cũ. */
basePath?: string;
```

`hideChrome` mặc định `false` ⇒ trang cũ không đổi hành vi.

- [ ] **Step 3: Ô điểm thành nút**

Trong `renderFn` của cột hạng mục (`GradebookView.tsx:82-147`), bọc phần **số điểm** (`:99-106`) — và cả chip trạng thái ở `:86-89` — bằng:

```tsx
const href = cellHrefFn?.({ userId: r.user.id, item }) ?? null;
const content = (/* nguyên khối Stack điểm + chip đang có */);
return href ? (
  <Box
    component={Link}
    href={href}
    sx={{
      display: "inline-flex",
      borderRadius: `${tokens.radius.xs}px`,
      px: 0.75,
      py: 0.5,
      color: "inherit",
      textDecoration: "none",
      "&:hover": { bgcolor: "action.hover" },
      "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
    }}
  >
    {content}
  </Box>
) : (
  content
);
```

**Cẩn thận:** chip liêm chính và chip lượt nghe đang có `onClick` mở `IntegrityDetailDialog` (`:112`, `:133`). Đặt chúng **bên trong** một link sẽ khiến bấm chip vừa mở dialog vừa điều hướng. Giữ hai chip đó **ngoài** phần được bọc link, hoặc gọi `e.preventDefault(); e.stopPropagation();` trong `onClick` của chip. Chọn cách nào cũng được, nhưng phải thử tay: bấm chip **không** được nhảy trang.

- [ ] **Step 4: Nối href ở trang hub**

```tsx
cellHrefFn={({ userId, item }) =>
  item.type === "ASSIGNMENT"
    ? `/teach/classroom/${courseId}/lessons/${item.lessonId}?student=${userId}`
    : null
}
```

Ô **QUIZ** trả `null` (không phải link): màn xem lại bài trắc nghiệm của học sinh **chưa tồn tại** trong hệ thống (spec §6.7). Chip liêm chính/lượt nghe của ô quiz vẫn mở `IntegrityDetailDialog` như hiện nay.

Trang `lessons/[lessonId]` nhận `?student=` và mở sẵn ngăn kéo của em đó — cùng cơ chế `initialSubmissionId` ở Task 7, nhưng tra theo `userId` trong `rows`.

- [ ] **Step 5: Dòng chú thích**

Dưới bảng, thêm dòng `teach.classroom.gradebook.cellHint` màu `text.secondary`, đúng vị trí trong mockup.

- [ ] **Step 6: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 7: Rà tay**

- Bấm một ô điểm **tự luận** ⇒ mở đúng bài của đúng em.
- Bấm **chip rủi ro** ⇒ mở dialog, **không** điều hướng.
- Mở `/teach/courses/<id>/gradebook` (route cũ) ⇒ vẫn như trước, ô điểm không phải link.

- [ ] **Step 8: Commit**

```bash
git add "src/app/teach/classroom/[courseId]/gradebook" src/app/teach/components/GradebookView.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): classroom gradebook tab with clickable score cells"
```

---

### Task 10: Thông báo khi nộp bài + chuyển hết lối vào sang hub

**Files:**

- Modify: `src/app/api/lessons/[id]/submissions/route.ts`, `src/app/api/lessons/[id]/quiz/submit/route.ts:271`, `src/app/teach/components/CourseEditor.tsx:718-726`, `src/app/teach/components/AssignmentConfigPanel.tsx:263-271`

**Interfaces:**

- Consumes: `createTransactionalNotification` từ `@/lib/notifications` (`notifications.ts:202`)

- [ ] **Step 1: Bắn thông báo khi học sinh nộp bài**

Trong `POST /api/lessons/[id]/submissions`, **sau** khi ghi xong và **ngoài** transaction, thêm khối best-effort theo đúng khuôn `quiz/submit/route.ts:262-278`:

```ts
// Không có thông báo thì hub chỉ hoạt động khi giáo viên chủ động mở — đúng cái
// bẫy đang có với bài tự luận. Best-effort, NGOÀI transaction: một lỗi gửi thông
// báo không bao giờ được làm rollback bài nộp của học sinh.
try {
  const teachers = await prisma.courseTeacher.findMany({
    where: { courseId: gate.courseId, status: "ACCEPTED" },
    select: { userId: true },
  });
  const recipients = [...new Set([gate.ownerId, ...teachers.map((x) => x.userId)])].filter(
    (id): id is string => !!id,
  );
  for (const userId of recipients) {
    await createTransactionalNotification({
      userId,
      title: "Có bài nộp mới cần chấm",
      body: `${user.email} vừa nộp bài "${lessonTitle}".`,
      ctaUrl: `/teach/classroom/${gate.courseId}/lessons/${id}`,
      icon: "Assignment",
      data: { courseId: gate.courseId, lessonId: id, userId: user.id },
    });
  }
} catch {
  // nuốt — xem ghi chú ở trên
}
```

Trước khi viết: đọc lại `quiz/submit/route.ts:262-278` để lấy đúng tên biến `gate.ownerId` / `gate.courseId` trong file submissions (`getLessonGate` trả về gì — `src/lib/course-access.ts`), và kiểm tra `icon: "Assignment"` là tên hợp lệ (`quiz/submit` dùng `"WarningAmber"`; xem cách `HeaderNotificationBell` map tên icon, nếu không khớp thì dùng tên đang có).

`lessonTitle` cần được select thêm nếu route chưa có — kiểm tra trước, đừng giả định.

- [ ] **Step 2: Đổi ctaUrl của thông báo quiz**

`src/app/api/lessons/[id]/quiz/submit/route.ts:271`:

```ts
ctaUrl: `/teach/classroom/${gate.courseId}/gradebook`,
```

- [ ] **Step 3: Nút "Sổ điểm" trong CourseEditor**

`CourseEditor.tsx:720`: `href={`/teach/classroom/${course.id}/gradebook`}`

- [ ] **Step 4: Nút "Xem bài nộp" trong AssignmentConfigPanel**

`AssignmentConfigPanel.tsx:265`: đổi sang `/teach/classroom/{courseId}/lessons/{lessonId}`.

Component này hiện chỉ nhận `lessonId` — kiểm tra props của nó; nếu chưa có `courseId` thì truyền thêm từ `LessonEditor` (nó có `lesson.courseId`, thấy ở `LessonEditor.tsx:482`).

- [ ] **Step 5: Kiểm tra**

```bash
npm run lint
npm run build
```

- [ ] **Step 6: Rà tay**

Bằng tài khoản học sinh, nộp một bài tự luận. Đăng nhập tài khoản giáo viên: chuông phải có thông báo mới, bấm vào phải mở đúng màn chấm trong hub.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/lessons src/app/teach/components/CourseEditor.tsx src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/LessonEditor.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teach): notify teachers on submission; route all entry points to the hub"
```

---

### Task 11: Rà soát toàn cục + đóng phiên

**Files:**

- Modify: `docs/changelogs.html` (đuôi mảng `DECISIONS[]`), `CLAUDE.md` (nếu cần), `MEMORY.md` + file memory tương ứng

- [ ] **Step 1: Soát lối vào còn sót**

```bash
rg -n "teach/courses/.*gradebook|teach/lessons/.*submissions|/teach/students" src --glob '!*.test.*'
```

Mọi hit còn lại phải là: chính các trang cũ (được phép sống ở đợt 1), hoặc `help/content/grading.mdx`. Nếu còn nút bấm nào trỏ route cũ ⇒ đổi.

- [ ] **Step 2: Soát chuỗi hardcode**

Đọc lại toàn bộ file mới tạo, tìm chuỗi tiếng Việt/tiếng Anh nằm thẳng trong JSX. Mọi chuỗi phải qua `t(...)`. Kiểm tra `vi.ts` và `en.ts` có **cùng tập khóa** dưới `teach.classroom`.

- [ ] **Step 3: Rà tay đủ vai (bắt buộc)**

| Vai                    | Kỳ vọng                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------- |
| owner                  | Vào hub, thấy đủ 4 tab, chấm được                                                   |
| co-teacher ACCEPTED    | Y hệt owner; card lớp có chip "Đồng giảng"; `/teach/students` cũ **không còn rỗng** |
| co-teacher PENDING     | `/teach/classroom/<id>` ⇒ 404                                                       |
| admin                  | Thấy mọi lớp ở tầng 1                                                               |
| student đã ghi danh    | `/teach/classroom` và `/teach/classroom/<id>` ⇒ 404/redirect                        |
| guest (chưa đăng nhập) | Bị chặn ở tầng `/teach`                                                             |

- [ ] **Step 4: Cổng chất lượng cuối**

```bash
npm run lint
npm run build
```

- [ ] **Step 5: Decision Log**

Tìm ID lớn nhất hiện có rồi thêm một object mới vào **cuối** mảng `DECISIONS[]` trong `docs/changelogs.html` bằng cách `Edit` phần đuôi `];` — **không đọc cả file** (~100k token):

```bash
rg -n "id: \"D-2" docs/changelogs.html | tail -5
```

Nội dung entry: khu quản lý tập trung hai tầng dưới `/teach/classroom`; ba trục bài học/học sinh/khóa; hàng đợi a+b+d+e; thông báo khi nộp bài; sửa lỗi co-teacher bị bỏ sót ở `/teach/students`; route cũ giữ sống ở đợt 1; mockup chuẩn ở `docs/superpowers/specs/2026-07-26-teacher-hub-mockup.html`.

- [ ] **Step 6: MEMORY.md**

Cập nhật `teacher-hub-epic-planned.md` (memory đang ghi epic ở trạng thái "chưa bắt đầu") thành trạng thái thật: đã ship đợt 1, còn nợ đợt 2 (redirect + xóa route cũ, màn xem lại bài trắc nghiệm, danh sách "ai chưa nộp" ở tầng 1, nút Mời học viên). Sửa dòng chỉ mục trong `MEMORY.md` cho khớp.

- [ ] **Step 7: Commit**

```bash
git add docs/changelogs.html
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "docs: decision log entry for the teacher hub"
```

---

## Self-review

**Phủ spec:** §4 route → Task 4-9 · §5.1 → Task 1 · §5.2 → Task 2, 6, 8 · §5.3 không API mới → không task nào tạo route API · §5.4 thông báo → Task 10 · §6.1 → Task 4 · §6.2 → Task 5 · §6.3 → Task 6 · §6.4 → Task 7 · §6.5 → Task 8 · §6.6 → Task 8 · §6.7 → Task 9 · §7 phân quyền → `requireClassroomAccess` (Task 5) + rà theo vai (Task 5 bước 6, Task 11 bước 3) · §8 i18n → Task 3 + Task 11 bước 2 · §9 ngoài phạm vi → Task 8 bỏ nút Nhắn tin, Task 9 ô quiz trả `null` · §10 bẫy → clamp ≥ 0 (Task 2), cấm buildGradebook vòng lặp (Task 1 + Task 6), null `assignmentId` (kiểu `string | null` xuyên suốt), quy về % trước khi trung bình (Task 5, 6, 8).

**Nhất quán kiểu:** `HubUser {id, role}` dùng ở mọi hàm `teacher-hub`; `CourseProgress.byUser` là `Map<string, UserProgress>` ở cả nơi tạo (Task 1) và nơi dùng (Task 1 bước 2, Task 5, Task 8); `LessonStat.missing` là `number | null` ở cả nơi tạo (Task 6) và quy tắc hiển thị; `requireClassroomAccess` khai báo ở Task 5, dùng ở Task 6/7/8/9.

**Khoảng trống đã biết, cố ý để lại:** nút "Xem cả N mục" ở tầng 1 (Task 4 bước 2) chỉ ẩn/hiện chứ chưa có trang danh sách đầy đủ — hàng đợi hiện 5 dòng; nếu owner muốn xem hết thì đó là việc của đợt 2, ghi vào Decision Log.
