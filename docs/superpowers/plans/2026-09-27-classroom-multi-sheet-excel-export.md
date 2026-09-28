# Classroom Multi-Sheet Excel Export & Toolbar Separation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the legacy gradebook link from CourseEditor to decouple course authoring from cohort management, and expand the gradebook export API to generate a multi-sheet Excel workbook (`.xlsx` with 3 sheets: Gradebook, Roster & Progress, Quiz Attempts) using `exceljs`.

**Architecture:** A server-only helper `src/lib/classroom-excel.ts` aggregates data from `buildGradebook`, `getCourseProgress`, `prisma.enrollment`, `ClassMembership`, and `prisma.quizAttempt`, then formats them into an `exceljs` workbook. The export API endpoint `src/app/api/courses/[id]/gradebook/export/route.ts` streams/writes this workbook as an `.xlsx` download attachment, strictly enforcing class scoping (Rule §13.8: MANAGED classes only) and co-teacher access on owner-tier Ultra.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Prisma 7, PostgreSQL, `exceljs`, Vitest.

## Global Constraints

- Must follow Moodle LMS architecture: Course = curriculum authoring; Class = cohort runtime & gradebook.
- Gradebook export is gated on `FEATURES.GRADEBOOK_EXPORT` on the **Course Owner's** tier (Ultra).
- Lớp `OPEN` không có sổ điểm (Rule §13.8) — export must require a valid `MANAGED` class.
- Anti-IDOR: `classId` must be verified against `courseId` via `resolveClassForCourse`.
- Formula Injection mitigation (CWE-1236): Escape or prefix any string cell starting with `=`, `+`, `-`, or `@`.
- Memory optimization: Exclude bulky JSON columns (`answers`, `integrity`) when fetching `QuizAttempt`.
- Maintain test coverage floor (~70% on new code) and keep `npm run lint` and `npm run typecheck` green.

---

### Task 1: Clean up CourseEditor Toolbar

**Files:**
- Modify: `src/app/teach/components/CourseEditor.tsx:817-825`
- Test: `src/app/teach/components/CourseEditor.test.tsx`

**Interfaces:**
- Consumes: `src/app/teach/components/CourseEditor.tsx`
- Produces: Clean toolbar in `CourseEditor` without the legacy "Sổ điểm học sinh" button.

- [ ] **Step 1: Check existing CourseEditor tests**

Run: `npx vitest run src/app/teach/components/CourseEditor.test.tsx`
Expected: PASS (or establish baseline)

- [ ] **Step 2: Modify CourseEditor to remove the gradebook button**

In `src/app/teach/components/CourseEditor.tsx`, locate lines 817-825:
```tsx
          <ModernButton
            component={Link}
            href={`/teach/classroom/${course.id}/gradebook`}
            buttonVariant="ghost"
            size="small"
            startIcon={<ChartBarIcon size={18} />}
          >
            {t("teach.gradebook.link")}
          </ModernButton>
```
Remove this `<ModernButton>` element.

- [ ] **Step 3: Update CourseEditor test assertions if needed and verify**

Run: `npx vitest run src/app/teach/components/CourseEditor.test.tsx`
Expected: PASS

- [ ] **Step 4: Commit toolbar cleanup**

```bash
git add src/app/teach/components/CourseEditor.tsx
git commit -m "fix(teach): remove legacy gradebook button from course editor toolbar"
```

---

### Task 2: Install `exceljs` Dependency

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Install `exceljs` and types**

Run: `npm install exceljs && npm install --save-dev @types/exceljs`
Expected: Packages installed successfully in `node_modules` and recorded in `package.json`.

- [ ] **Step 2: Verify build and types check**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 3: Commit dependencies**

```bash
git add package.json package-lock.json
git commit -m "deps: add exceljs and @types/exceljs for multi-sheet export"
```

---

### Task 3: Implement Classroom Multi-Sheet Excel Builder (`src/lib/classroom-excel.ts`)

**Files:**
- Create: `src/lib/classroom-excel.ts`
- Create: `src/lib/classroom-excel.test.ts`

**Interfaces:**
- Consumes:
  - `buildGradebook(courseId, { classId })` from `src/lib/gradebook.ts`
  - `getCourseProgress(courseId, { classId })` from `src/lib/course-progress.ts`
  - `getClassMemberIds(classId)` from `src/lib/class-roster.ts`
  - `prisma` from `src/lib/prisma.ts`
- Produces:
  - `buildClassroomWorkbook(courseId: string, classId: string): Promise<ExcelJS.Workbook>`
    Generates a 3-sheet workbook:
    1. `Bang-diem`: `[STT, Ho-ten, Email, ...Items(score/max), Diem-TB(%)]`
    2. `Tien-do-hoc-tap`: `[STT, Ho-ten, Email, Ngay-tham-gia, Bai-hoc-gan-nhat, So-bai-hoan-thanh, Tong-so-bai, Tien-do(%), Trang-thai]`
    3. `Lich-su-kiem-tra`: `[STT, Ho-ten, Email, Bai-kiem-tra, Lan-thi, Bat-dau, Nop-bai, Thoi-luong, Diem-so(%), Ket-qua]`

- [ ] **Step 1: Write failing unit test in `src/lib/classroom-excel.test.ts`**

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildClassroomWorkbook } from "./classroom-excel";
import { buildGradebook } from "./gradebook";
import { getCourseProgress } from "./course-progress";
import { getClassMemberIds } from "./class-roster";
import { prisma } from "./prisma";

vi.mock("./gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("./course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("./class-roster", () => ({ getClassMemberIds: vi.fn() }));
vi.mock("./prisma", () => ({
  prisma: {
    user: { findMany: vi.fn() },
    classMembership: { findMany: vi.fn() },
    enrollment: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
  },
}));

describe("buildClassroomWorkbook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates a workbook with 3 sheets and expected column headers", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 }],
      students: [
        {
          user: { id: "u1", name: "Nguyen Van A", email: "a@example.com", image: null },
          cells: { l1: { score: 90 } },
        },
      ],
      totalStudents: 1,
    });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 10,
      lessonIds: ["l1"],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 8, lastLessonId: "l1" }]]),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as any,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: "l1", completedAt: null } as any,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      { id: "l1", title: "Quiz 1" } as any,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        id: "att-1",
        userId: "u1",
        lessonId: "l1",
        score: 90,
        passed: true,
        startedAt: new Date("2026-09-01T10:05:00Z"),
        createdAt: new Date("2026-09-01T10:20:00Z"),
        durationSeconds: 900,
      } as any,
    ]);

    const wb = await buildClassroomWorkbook("course-1", "class-1");
    expect(wb.worksheets.length).toBe(3);
    expect(wb.getWorksheet("Bang-diem")).toBeDefined();
    expect(wb.getWorksheet("Tien-do-hoc-tap")).toBeDefined();
    expect(wb.getWorksheet("Lich-su-kiem-tra")).toBeDefined();

    // Verify Gradebook Sheet row
    const gbSheet = wb.getWorksheet("Bang-diem")!;
    expect(gbSheet.getRow(1).values).toContain("Họ và tên");
    expect(gbSheet.getRow(2).values).toContain("Nguyen Van A");

    // Verify Progress Sheet row
    const progressSheet = wb.getWorksheet("Tien-do-hoc-tap")!;
    expect(progressSheet.getRow(1).values).toContain("Tiến độ (%)");
    expect(progressSheet.getRow(2).values).toContain(80);

    // Verify Quiz Attempts Sheet row
    const attemptSheet = wb.getWorksheet("Lich-su-kiem-tra")!;
    expect(attemptSheet.getRow(1).values).toContain("Lần thi");
    expect(attemptSheet.getRow(2).values).toContain("Lần 1");
    expect(attemptSheet.getRow(2).values).toContain("Đạt");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/classroom-excel.test.ts`
Expected: FAIL with module not found `classroom-excel`

- [ ] **Step 3: Implement `src/lib/classroom-excel.ts`**

Write implementation with:
- Formula injection sanitizer:
  ```ts
  function sanitizeExcelText(val: string | null | undefined): string {
    if (!val) return "";
    const trimmed = String(val).trim();
    if (/^[=+\-@]/.test(trimmed)) {
      return `'${trimmed}`;
    }
    return trimmed;
  }
  ```
- Format helper for duration:
  ```ts
  function formatDuration(seconds: number | null | undefined): string {
    if (seconds == null) return "—";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s}s`;
  }
  ```
- Build 3 worksheets with styling: header fill, bold headers, proper column auto-width.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/classroom-excel.test.ts`
Expected: PASS

- [ ] **Step 5: Commit `classroom-excel` module**

```bash
git add src/lib/classroom-excel.ts src/lib/classroom-excel.test.ts
git commit -m "feat(teach): implement multi-sheet classroom excel workbook builder"
```

---

### Task 4: Update Export Route Handler for `.xlsx`

**Files:**
- Modify: `src/app/api/courses/[id]/gradebook/export/route.ts`
- Modify: `src/app/api/courses/[id]/gradebook/export/route.test.ts`

**Interfaces:**
- Handles `GET /api/courses/[id]/gradebook/export?class=<classId>&format=xlsx|csv`
- Default format is `xlsx`
- Scopes strictly to `classId` (rejects missing or OPEN class with 400)
- Checks access: `access.canGrade || access.isOwnerOrAdmin` with owner tier check `withFeature(FEATURES.GRADEBOOK_EXPORT)`
- Streams/returns `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` with RFC 5987 `filename*=UTF-8''...`

- [ ] **Step 1: Write failing/updated tests in `export/route.test.ts`**

Update tests to verify:
- Rejection when `class` param is missing or points to OPEN class (400 Bad Request)
- Return 200 with `.xlsx` MIME type when valid managed class is requested
- Support fallback `format=csv` if specifically requested
- Proper Content-Disposition header with `.xlsx` filename

- [ ] **Step 2: Run test to verify it fails on new requirements**

Run: `npx vitest run src/app/api/courses/[id]/gradebook/export/route.test.ts`
Expected: FAIL

- [ ] **Step 3: Update `src/app/api/courses/[id]/gradebook/export/route.ts`**

Implement:
- `resolveClassForCourse(classId, courseId)`
- Verify `cls.kind === "MANAGED"`
- Call `buildClassroomWorkbook(courseId, classId)`
- `const buffer = await wb.xlsx.writeBuffer();`
- Return `Response(buffer, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ... } })`

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/courses/[id]/gradebook/export/route.test.ts`
Expected: PASS

- [ ] **Step 5: Commit export route updates**

```bash
git add src/app/api/courses/[id]/gradebook/export/route.ts src/app/api/courses/[id]/gradebook/export/route.test.ts
git commit -m "feat(api): support multi-sheet excel export in gradebook export route"
```

---

### Task 5: Update Frontend Button & i18n Messages

**Files:**
- Modify: `src/app/teach/components/GradebookView.tsx`
- Modify: `src/app/teach/components/GradebookView.test.tsx`
- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

- [ ] **Step 1: Update i18n keys**

In `src/i18n/messages/vi.ts`:
```ts
gradebook: {
  ...
  export: "Xuất báo cáo Excel",
  export_csv: "Xuất dữ liệu CSV",
}
```
In `src/i18n/messages/en.ts`:
```ts
gradebook: {
  ...
  export: "Export Excel Report",
  export_csv: "Export CSV",
}
```

- [ ] **Step 2: Update GradebookView download link**

In `src/app/teach/components/GradebookView.tsx`:
Update export button link:
```tsx
href={`/api/courses/${courseId}/gradebook/export${
  paginationParams && Object.keys(paginationParams).length > 0
    ? `?${new URLSearchParams(paginationParams).toString()}`
    : ""
}`}
```
And verify tests in `GradebookView.test.tsx`.

- [ ] **Step 3: Run component tests**

Run: `npx vitest run src/app/teach/components/GradebookView.test.tsx`
Expected: PASS

- [ ] **Step 4: Commit frontend changes**

```bash
git add src/app/teach/components/GradebookView.tsx src/app/teach/components/GradebookView.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(teach): update gradebook export button to Excel and refresh i18n"
```

---

### Task 6: Comprehensive Verification & Regression Check

**Files:**
- Test all modified areas
- Lint & typecheck

- [ ] **Step 1: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 2: Run linter**

Run: `npm run lint`
Expected: PASS

- [ ] **Step 3: Run all affected unit tests**

Run: `npx vitest run src/lib/classroom-excel.test.ts src/app/api/courses/\\[id\\]/gradebook/export/route.test.ts src/app/teach/components/GradebookView.test.tsx`
Expected: All test suites PASS

- [ ] **Step 4: Check coverage ratchet**

Run: `npm run test:new-files` and `npm run test:i18n`
Expected: PASS

- [ ] **Step 5: Record decision in Decision Log if appropriate**

Check `docs/changelogs.html` and append D-entry if required by policy.
