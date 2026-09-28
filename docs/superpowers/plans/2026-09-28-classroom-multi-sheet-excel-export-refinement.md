# Classroom Multi-Sheet Excel Export Refinement Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (Inline Execution is mandatory per CLAUDE.md). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine and perfect the classroom multi-sheet Excel export feature by fixing owner-tier co-teacher permission gating, accurate quiz exam submission timestamps, full-coverage CWE-1236 email formula sanitization, and learning status granularity.

**Architecture:** Route `/api/courses/[id]/gradebook/export` replaces the actor-tier `withFeature` decorator with explicit course-owner tier resolution (`getCourseOwner` + `requireFeatureForTier`), allowing accepted co-teachers on free plans to export gradebooks for Ultra courses while denying access when the course owner lacks Ultra. `buildClassroomWorkbook` calculates true `submittedAt` for exam-mode quizzes (`startedAt + durationSeconds`), sanitizes email strings across all 3 sheets, and marks non-started students as "Chưa bắt đầu". `ClassroomGradebookPage` wraps `GradebookView` in `OwnerEntitlementProvider` using `getCourseOwner` so co-teachers see the unlocked export button.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7, ExcelJS, Vitest.

## Global Constraints

- Follow repo rules in `CLAUDE.md` and `AGENTS.md` strictly (no `as any`, light-only theme, inline execution).
- Never gate authoring/export capabilities on actor-tier when the feature belongs to the course owner (D-219, D-406).
- All new tests must assert observable behavior across roles: owner, accepted co-teacher, student (403), admin bypass.
- Maintain 100% green status on `npm run typecheck` and `npm run lint`.

---

### Task 1: Refine `classroom-excel.ts` (SubmittedAt, Email Sanitization, and Learning Status)

**Files:**
- Modify: `src/lib/classroom-excel.ts:240-315`
- Test: `src/lib/classroom-excel.test.ts`

**Interfaces:**
- Consumes: `QuizAttempt.startedAt`, `QuizAttempt.durationSeconds`, `QuizAttempt.createdAt`, `User.email`, `sanitizeExcelText`, `formatDateTime`.
- Produces: Corrected sheet cells in `buildClassroomWorkbook`:
  - Sheet 1: `sanitizeExcelText(s.user.email)`
  - Sheet 2: `sanitizeExcelText(u.email)`, `isCompleted ? "Đã hoàn thành" : completed === 0 ? "Chưa bắt đầu" : "Đang học"`
  - Sheet 3: `sanitizeExcelText(u.email)`, `submittedAt = att.startedAt && att.durationSeconds != null ? new Date(att.startedAt.getTime() + att.durationSeconds * 1000) : att.createdAt`

- [ ] **Step 1: Write the failing tests in `src/lib/classroom-excel.test.ts`**

Update `src/lib/classroom-excel.test.ts` with test cases verifying:
1. When an exam quiz has `startedAt` (10:00:00) and `durationSeconds` (900), the "Nộp bài lúc" column displays `10:15:00` instead of `createdAt` (10:00:00).
2. When a user's email starts with dangerous formula trigger characters (e.g. `+test@school.edu` or `=danger@test.com`), the email cell is sanitized with a leading single quote (`'+test@school.edu`).
3. In Sheet 2, a student with `completed === 0` and uncompleted enrollment displays `"Chưa bắt đầu"` instead of `"Đang học"`.

```ts
it("computes submittedAt from startedAt + durationSeconds for exam quizzes", async () => {
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
  vi.mocked(prisma.user.findMany).mockResolvedValue([
    { id: "u1", name: "Student 1", email: "+student@example.com" } as never,
  ]);
  vi.mocked(buildGradebook).mockResolvedValue({
    items: [],
    students: [{ user: { id: "u1", name: "Student 1", email: "+student@example.com", image: null }, cells: {} }],
    totalStudents: 1,
  });
  vi.mocked(getCourseProgress).mockResolvedValue({
    totalLessons: 5,
    byUser: new Map([["u1", { completed: 0, percent: 0 }]]),
    byModule: [],
  });
  vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
    { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
  ]);
  vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
    { userId: "u1", lastLessonId: null, completedAt: null } as never,
  ]);
  vi.mocked(prisma.lesson.findMany).mockResolvedValue([
    { id: "l1", title: "Exam Quiz", type: "QUIZ", quiz: { passingScore: 80 } } as never,
  ]);
  vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
    {
      id: "att-1",
      userId: "u1",
      lessonId: "l1",
      score: 90,
      passed: true,
      startedAt: new Date("2026-09-01T10:00:00Z"),
      createdAt: new Date("2026-09-01T10:00:00Z"), // Exam attempt was created at start
      durationSeconds: 900, // 15 minutes
    } as never,
  ]);

  const wb = await buildClassroomWorkbook("c1", "cls1");
  const sheet2 = wb.getWorksheet("Tien-do-hoc-tap")!;
  const rowS2 = sheet2.getRow(2);
  expect(rowS2.getCell(3).value).toBe("'+student@example.com");
  expect(rowS2.getCell(9).value).toBe("Chưa bắt đầu");

  const sheet3 = wb.getWorksheet("Lich-su-kiem-tra")!;
  const rowS3 = sheet3.getRow(2);
  expect(rowS3.getCell(3).value).toBe("'+student@example.com");
  expect(rowS3.getCell(6).value).toContain("10:00:00"); // Bắt đầu lúc
  expect(rowS3.getCell(7).value).toContain("10:15:00"); // Nộp bài lúc (10:00 + 15m)
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/classroom-excel.test.ts`
Expected: FAIL due to row values mismatch (`+student@example.com` not escaped, `Đang học` instead of `Chưa bắt đầu`, `10:00:00` instead of `10:15:00`).

- [ ] **Step 3: Implement fixes in `src/lib/classroom-excel.ts`**

In `src/lib/classroom-excel.ts`:
1. In Sheet 1 row builder:
   Replace `s.user.email` with `sanitizeExcelText(s.user.email)`.
2. In Sheet 2 row builder:
   Replace `u.email` with `sanitizeExcelText(u.email)`.
   Replace status string with:
   ```ts
   const statusText = isCompleted
     ? "Đã hoàn thành"
     : completed === 0
       ? "Chưa bắt đầu"
       : "Đang học";
   ```
3. In Sheet 3 attempt row builder:
   Replace `u.email` with `sanitizeExcelText(u.email)`.
   Calculate `submittedAt`:
   ```ts
   const submittedAt =
     att.startedAt && att.durationSeconds != null
       ? new Date(att.startedAt.getTime() + att.durationSeconds * 1000)
       : att.createdAt;
   ```
   Pass `formatDateTime(submittedAt, true)` to column 7 ("Nộp bài lúc").

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/classroom-excel.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/classroom-excel.ts src/lib/classroom-excel.test.ts
git commit -m "fix(teach): compute submittedAt for exam quizzes and sanitize emails in excel export"
```

---

### Task 2: Implement Owner-Tier Gate in `GET /api/courses/[id]/gradebook/export`

**Files:**
- Modify: `src/app/api/courses/[id]/gradebook/export/route.ts:1-55`
- Test: `src/app/api/courses/[id]/gradebook/export/route.test.ts`

**Interfaces:**
- Consumes: `getCourseOwner(courseId)` from `@/lib/course-access`, `requireFeatureForTier(ownerTier, FEATURES.GRADEBOOK_EXPORT)` from `@/lib/entitlements`, `getCourseViewAccess(courseId, user)`.
- Produces: Route handler that checks `access.isOwnerOrAdmin` first, and if `user.role !== "admin"`, verifies `requireFeatureForTier(owner.ownerTier, FEATURES.GRADEBOOK_EXPORT)`.

- [ ] **Step 1: Write the failing tests in `src/app/api/courses/[id]/gradebook/export/route.test.ts`**

In `src/app/api/courses/[id]/gradebook/export/route.test.ts`:
Mock `getCourseOwner` and `requireFeatureForTier`. Add tests for:
1. `Co-teacher (role: teacher, free tier) export được nếu Course Owner có gói Ultra`.
2. `Co-teacher hoặc Chủ khóa bị 403 FEATURE_LOCKED nếu Course Owner chỉ có gói Free/Premium`.
3. `Admin export được kể cả khi Course Owner có gói Free (admin bypass)`.

```ts
it("cho phép co-teacher export khi chủ khóa sở hữu gói Ultra", async () => {
  mockedRequireAuth.mockResolvedValue({ id: "u-co", role: "teacher", tier: "free" } as never);
  mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
  mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner", ownerTier: "ultra" } as never);
  mockedRequireFeatureForTier.mockResolvedValue(undefined as never);

  const res = await GET(makeReq(), params);
  expect(res.status).toBe(200);
  expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("ultra", "gradebook_export");
});

it("chặn 403 FEATURE_LOCKED khi chủ khóa không có gói Ultra", async () => {
  mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher", tier: "free" } as never);
  mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
  mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner", ownerTier: "free" } as never);
  mockedRequireFeatureForTier.mockRejectedValue(
    new FeatureError("gradebook_export", { key: "ultra", name: "Ultra" }),
  );

  const res = await GET(makeReq(), params);
  expect(res.status).toBe(403);
  const json = await res.json();
  expect(json.code).toBe("FEATURE_LOCKED");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/api/courses/[id]/gradebook/export/route.test.ts`
Expected: FAIL because `withFeature` currently blocks co-teacher on actor's tier and `requireFeatureForTier` is not called.

- [ ] **Step 3: Implement owner-tier gate in `export/route.ts`**

In `src/app/api/courses/[id]/gradebook/export/route.ts`:
1. Remove `withFeature` import and wrapper:
   Change `export const GET = withFeature(FEATURES.GRADEBOOK_EXPORT, async (req, { params }) => ...)`
   to `export async function GET(req: NextRequest, { params }: Ctx)`.
2. Import `getCourseOwner` from `@/lib/course-access` and `requireFeatureForTier` from `@/lib/entitlements`.
3. In the handler, after `getCourseViewAccess`:
   ```ts
   if (!access?.isOwnerOrAdmin) {
     return jsonError(403, "Only the course owner or teaching staff can export grades");
   }

   if (user.role !== "admin") {
     const owner = await getCourseOwner(courseId);
     await requireFeatureForTier(owner?.ownerTier, FEATURES.GRADEBOOK_EXPORT);
   }
   ```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/courses/[id]/gradebook/export/route.test.ts`
Expected: PASS (all 14 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/courses/[id]/gradebook/export/route.ts src/app/api/courses/[id]/gradebook/export/route.test.ts
git commit -m "fix(api): resolve gradebook_export gate on course owner tier for co-teachers"
```

---

### Task 3: Wrap `OwnerEntitlementProvider` in Classroom Gradebook & Clean Export URL

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/gradebook/page.tsx:1-65`
- Modify: `src/app/teach/components/GradebookView.tsx:85-105, 280-305`
- Test: `src/app/teach/components/GradebookView.test.tsx`

**Interfaces:**
- Consumes: `getCourseOwner` from `@/lib/course-access`, `getCatalog` and `buildSnapshot` from `@/lib/entitlements`, `OwnerEntitlementProvider` from `@/contexts/OwnerEntitlementContext`, `useOwnerFeature` from `@/contexts/OwnerEntitlementContext`, `useAuth` from `@/contexts/AuthContext`.
- Produces: `GradebookView` evaluating `canExport` as `user?.role === "admin" || isOwnerUltra`, and export URL only carrying `&class=...`.

- [ ] **Step 1: Write the failing tests in `src/app/teach/components/GradebookView.test.tsx`**

In `src/app/teach/components/GradebookView.test.tsx`:
Add tests verifying:
1. When owner has `gradebook_export: true` via `useOwnerFeature`, button is unlocked for co-teacher.
2. When owner has `gradebook_export: false` via `useOwnerFeature`, button renders as locked.
3. Export link only appends `&class=<classId>` and excludes unneeded pagination params like `page=...`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/teach/components/GradebookView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Update `ClassroomGradebookPage` and `GradebookView.tsx`**

1. In `src/app/teach/classroom/[courseId]/gradebook/page.tsx`:
   Import `getCourseOwner` from `@/lib/course-access`, `getCatalog` from `@/lib/entitlements`, `buildSnapshot` from `@/lib/entitlements-core`, and `OwnerEntitlementProvider` from `@/contexts/OwnerEntitlementContext`.
   Resolve `ownerSnapshot`:
   ```ts
   const owner = await getCourseOwner(courseId);
   const { catalog } = await getCatalog();
   const ownerSnapshot = buildSnapshot(catalog, {
     planKey: owner?.ownerTier ?? "free",
     isAdmin: false,
   });
   ```
   Wrap `<GradebookView ... />` inside `<OwnerEntitlementProvider snapshot={ownerSnapshot}>`.

2. In `src/app/teach/components/GradebookView.tsx`:
   Import `useOwnerFeature` from `@/contexts/OwnerEntitlementContext` and `useAuth` from `@/contexts/AuthContext`.
   Replace `const { allowed: canExport } = useFeature(FEATURES.GRADEBOOK_EXPORT)` with:
   ```ts
   const { user } = useAuth();
   const isOwnerUltra = useOwnerFeature(FEATURES.GRADEBOOK_EXPORT);
   const canExport = user?.role === "admin" || isOwnerUltra;
   ```
   And on the export link, only append `class` parameter:
   ```tsx
   href: `/api/courses/${courseId}/gradebook/export?format=xlsx${
     paginationParams?.class ? `&class=${encodeURIComponent(paginationParams.class)}` : ""
   }`
   ```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/teach/components/GradebookView.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/classroom/[courseId]/gradebook/page.tsx src/app/teach/components/GradebookView.tsx src/app/teach/components/GradebookView.test.tsx
git commit -m "feat(teach): provide owner entitlement snapshot to gradebook view and sanitize export query"
```

---

### Task 4: Full Verification, Decision Log Alignment & Memory Close-out

**Files:**
- Modify: `docs/changelogs.html` (D-406 notes alignment)
- Create: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\classroom-multi-sheet-excel-export-d406.md`
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md`

- [ ] **Step 1: Run comprehensive verification**

Run:
1. `npm run test:i18n` (must pass 100%)
2. `npm run typecheck` (0 errors)
3. `npm run lint` (0 errors)
4. `npm run test:new-files` (must pass)
5. `npx vitest run src/lib/classroom-excel.test.ts src/app/api/courses/[id]/gradebook/export/route.test.ts src/app/teach/components/GradebookView.test.tsx` (all green)

- [ ] **Step 2: Update D-406 in `docs/changelogs.html`**

Verify that notes in `D-406` accurately reflect:
1. Owner-tier resolution for co-teachers via `requireFeatureForTier` & `OwnerEntitlementProvider`.
2. Formula injection sanitization for all student names, titles, and email addresses.
3. Accurate `submittedAt` derivation (`startedAt + durationSeconds`) for exam attempts.
4. Granular learning status (`Đã hoàn thành`, `Đang học`, `Chưa bắt đầu`).

- [ ] **Step 3: Save memory item in external memory**

Create `classroom-multi-sheet-excel-export-d406.md` in external memory with:
- Frontmatter (`name`, `description`, `type: project`).
- Summary of architectural decisions (Course vs Class, Rule §13.8, Owner-tier gate, ExcelJS 3-sheet export).
Add link in `MEMORY.md`.

- [ ] **Step 4: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs(changelog): align D-406 notes with refined owner-tier and exam timestamp logic"
```
