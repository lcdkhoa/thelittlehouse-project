# Help Guide Demo Seed + Capture Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Populate the demo teacher's course with realistic Vietnamese content and data (enrollments, quiz attempts, submissions, certificates, a co-teacher, a live session, proctoring, an order), then re-run the screenshot pipeline in Vietnamese, capturing spot coordinates for the guide's spotlight overlay and expanding coverage to the tier-gated screens the guide currently shows empty or not at all.

**Architecture:** A new `scripts/help-demo-seed.ts` module writes directly via Prisma + a minimal R2 PUT (bypassing the app's `server-only`-guarded helpers, following the existing script's precedent of talking to Prisma/R2 directly rather than importing guarded app modules). `scripts/capture-help-screenshots.ts` calls it once the demo course + its UI-authored lessons exist, then captures each documented screen with `boundingBox()`-derived spot coordinates, writing both generated manifests from Plan 1 (`imageExists.generated.ts`, `imageSpots.generated.ts`) at the end of a successful run. Cleanup deletes the demo `Course` row(s) **explicitly**, not just the demo `User` rows — `Course.ownerId` is `onDelete: SetNull`, so deleting only the user would orphan the course instead of removing it.

**Tech Stack:** Playwright, Prisma 7 (`@prisma/client` + `@prisma/adapter-pg`, imported directly — not `src/lib/prisma.ts`), `@aws-sdk/client-s3` (via `src/utils/cloudflare-bucket.ts`, which has no `server-only` guard), `tsx`.

This is **Plan 2 of 2** for the 2026-07-14 help-guide-screenshots-v2 spec. **Requires Plan 1 to have landed first** — it depends on the locale-prefixed image path convention (`public/images/help/<locale>/<group>/<id>.png`) and the `ImageSpot` type from `src/components/HelpGuide/imageSpots.generated.ts`.

## Global Constraints

- Never import `src/utils/lesson-content.ts`, `src/lib/prisma.ts`, `src/lib/auth-server.ts`, or any other module that starts with `import "server-only"` from a standalone script — that import throws unconditionally outside a Next bundle (`node_modules/server-only/index.js` is an unconditional `throw`). Import `@prisma/client`/`@prisma/adapter-pg` directly (as the existing script's `upgradeToUltra` already does) and `src/utils/cloudflare-bucket.ts` directly (it has no such guard) instead.
- Scripts under `scripts/` use **relative** imports of app source (`../src/utils/...`), not the `@/*` alias — `tsx` running a standalone script doesn't resolve `tsconfig.json` path aliases (see `scripts/check-feature-sync.ts` for the established precedent).
- This pipeline runs against `.env.local`'s `DATABASE_URL`, which is the **shared Supabase database**, not an isolated test DB. Every demo row this plan creates must be identifiable by the `@help-demo.invalid` email domain (users) or by owner (course, and everything that cascades from it) so cleanup can find and remove it with no risk to real accounts.
- `Course.ownerId` is `onDelete: SetNull` — deleting a demo `User` does **not** delete their `Course`. Cleanup order matters: delete demo `Course` rows first (cascades away Module/Lesson/Section/Quiz/Question/QuestionOption/Enrollment/LessonProgress/LessonNote/DiscussionMessage/QuizAttempt/Submission/CourseSetting/CourseCertConfig/CourseProctorConfig/Certificate/CourseFavorite/CourseInvite/CourseTeacher/LiveSession/Notification), then delete demo `User` rows (cascades Account/Session/Order/SubscriptionEvent/BankQuestion/ModuleUnlock/NotificationReceipt/NotificationPreference/LessonNote/anything left).
- No new i18n strings are introduced by this plan (demo content is data, not UI copy); MDX prose edits stay within the existing `<LocaleContent locale="vi">` / `<LocaleContent locale="en">` blocks already in each file.
- Format before every commit: `npm run format`.

---

### Task 1: Capture script — locale, output paths, corrected cleanup, CLI flags

**Files:**
- Modify: `scripts/capture-help-screenshots.ts`

**Interfaces:**
- Produces: an updated `shot(page, group, id, spots?)` signature — `spots` is an array of Playwright `Locator`s (or a single `Locator`) whose `boundingBox()` is captured and recorded into an in-memory `capturedSpots: Record<string, ImageSpot[]>` map, keyed `"<locale>/<group>/<id>"`.
- Produces: `writeManifests()` — called once at the end of a successful run, writing `src/components/HelpGuide/imageSpots.generated.ts` from `capturedSpots`, then invoking `collectImageKeys` (imported from `scripts/generate-help-image-exists.ts`, added in Plan 1) to regenerate `imageExists.generated.ts`.
- Produces: `cleanupDemoData()` — deletes demo `Course` rows (by matching `ownerId` against demo teacher ids found via the `@help-demo.invalid` domain, **and** by title prefix `"Nhập môn Lập trình Web"` as a second, independent match in case a course got reassigned) before deleting demo `User` rows.

- [ ] **Step 1: Add locale + CLI flag handling**

In `scripts/capture-help-screenshots.ts`, replace lines 31–39 (the `BASE_URL`/`SERVER_LOG`/`OUT_DIR` constants) with:

```ts
const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL ?? "http://localhost:3001";
const LOCALE = process.env.HELP_SCREENSHOT_LOCALE ?? "vi";
// The dev server (`next dev`) writes structured JSON lines to
// `.next/dev/logs/next-development.log`; a production server (`next start`,
// used here so screenshots don't carry the dev-mode "Issues" badge) has no
// such file — point this at wherever that process's stdout was redirected.
const SERVER_LOG =
  process.env.HELP_SCREENSHOT_LOG_PATH ??
  path.join(process.cwd(), ".next/dev/logs/next-development.log");
const OUT_DIR = path.join(process.cwd(), "public/images/help", LOCALE);
const IMAGE_EXISTS_FILE = path.join(
  process.cwd(),
  "src/components/HelpGuide/imageExists.generated.ts",
);
const IMAGE_SPOTS_FILE = path.join(
  process.cwd(),
  "src/components/HelpGuide/imageSpots.generated.ts",
);

const KEEP_DEMO_DATA = process.argv.includes("--keep-demo-data");
const CLEANUP_ONLY = process.argv.includes("--cleanup-only");
```

- [ ] **Step 2: Set the locale cookie from `LOCALE`, not a hardcoded `"en"`**

Replace line 324 (`await context.addCookies([{ name: "locale", value: "en", domain: "localhost", path: "/" }]);`) with:

```ts
  await context.addCookies([{ name: "locale", value: LOCALE, domain: "localhost", path: "/" }]);
```

Also replace the same line inside `reLogin` (line 141):

```ts
  await context.addCookies([{ name: "locale", value: LOCALE, domain: "localhost", path: "/" }]);
```

- [ ] **Step 3: Rewrite `shot()` to capture spot coordinates**

Replace the existing `shot` function (lines 53–62) with:

```ts
type SpotSource = Locator | Locator[];

interface ImageSpot {
  x: number;
  y: number;
  w: number;
  h: number;
}

const capturedSpots: Record<string, ImageSpot[]> = {};

async function boundingSpot(locator: Locator, viewport: { width: number; height: number }) {
  const box = await locator.boundingBox();
  if (!box) return null;
  return {
    x: box.x / viewport.width,
    y: box.y / viewport.height,
    w: box.width / viewport.width,
    h: box.height / viewport.height,
  } satisfies ImageSpot;
}

async function shot(page: Page, group: string, id: string, spotSource?: SpotSource) {
  const dir = path.join(OUT_DIR, group);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.png`);
  // Let MUI's label-float / dialog-entrance CSS transitions finish so the
  // capture doesn't land mid-animation (floating labels overlapping values).
  await page.waitForTimeout(400);

  if (spotSource) {
    const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
    const locators = Array.isArray(spotSource) ? spotSource : [spotSource];
    const spots: ImageSpot[] = [];
    for (const locator of locators) {
      const spot = await boundingSpot(locator, viewport);
      if (spot) spots.push(spot);
    }
    if (spots.length > 0) capturedSpots[`${LOCALE}/${group}/${id}`] = spots;
  }

  await page.screenshot({ path: file });
  log(`captured ${group}/${id}.png${spotSource ? ` (${capturedSpots[`${LOCALE}/${group}/${id}`]?.length ?? 0} spots)` : ""}`);
}
```

Add `Locator` to the existing `@playwright/test` import (line 27): change

```ts
import { chromium, type BrowserContext, type Page } from "@playwright/test";
```

to

```ts
import { chromium, type BrowserContext, type Locator, type Page } from "@playwright/test";
```

- [ ] **Step 4: Write the manifest-writing function**

Add this function right after `shot()`:

```ts
function serializeImageSpots(spots: Record<string, ImageSpot[]>): string {
  const keys = Object.keys(spots).sort();
  const body = keys
    .map((key) => {
      const rects = spots[key]
        .map((s) => `{ x: ${s.x.toFixed(4)}, y: ${s.y.toFixed(4)}, w: ${s.w.toFixed(4)}, h: ${s.h.toFixed(4)} }`)
        .join(", ");
      return `  "${key}": [${rects}],`;
    })
    .join("\n");
  return `/**
 * Auto-generated by scripts/capture-help-screenshots.ts — do not hand-edit.
 * Normalized [0,1] rects (relative to the screenshot's own pixel dimensions)
 * pointing at the UI the surrounding <Step> describes. An image with no entry
 * here renders as a plain screenshot (no spotlight) — this map is additive,
 * never a hard requirement.
 */
export interface ImageSpot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const IMAGE_SPOTS: Record<string, ImageSpot[]> = {
${body}
};
`;
}

function writeManifests() {
  fs.writeFileSync(IMAGE_SPOTS_FILE, serializeImageSpots(capturedSpots));
  log(`wrote ${Object.keys(capturedSpots).length} spot entries to ${path.relative(process.cwd(), IMAGE_SPOTS_FILE)}`);

  const keys = collectImageKeys(path.join(process.cwd(), "public/images/help"))
    .map((key) => key.split(path.sep).join("/"))
    .sort();
  const existsBody = keys.map((key) => `  "${key}",`).join("\n");
  const existsContent = `/**
 * Auto-generated by \`npm run help:manifest\` (scripts/generate-help-image-exists.ts)
 * — do not hand-edit. Every "<locale>/<group>/<id>" screenshot that actually
 * exists under public/images/help, so HelpImage can fall back from a missing
 * locale's image to the Vietnamese one without a client-side 404 round-trip.
 */
export const IMAGE_EXISTS = new Set<string>([
${existsBody}
]);
`;
  fs.writeFileSync(IMAGE_EXISTS_FILE, existsContent);
  log(`wrote ${keys.length} entries to ${path.relative(process.cwd(), IMAGE_EXISTS_FILE)}`);
}
```

Import `collectImageKeys` — add near the top imports:

```ts
import { collectImageKeys } from "./generate-help-image-exists";
```

- [ ] **Step 5: Fix the cleanup order (course explicitly, then users)**

The current `main()` (lines 317–354) never deletes anything — cleanup doesn't exist yet in the original script (it only writes `storageState` in `finally`). Replace the whole `finally` block and add a `cleanupDemoData` function. First, add this function near `upgradeToUltra`:

```ts
const DEMO_EMAIL_DOMAIN = "@help-demo.invalid";

/**
 * Deletes every demo Course explicitly (Course.ownerId is onDelete: SetNull,
 * NOT Cascade — deleting the demo User first would orphan the course instead
 * of removing it), then every demo User. Matches by the reserved
 * @help-demo.invalid email domain, so this is safe to run against the shared
 * database and self-heals leftovers from any previous interrupted run.
 */
async function cleanupDemoData() {
  const adapter = new PrismaPg({ connectionString: readDbUrl() });
  const prisma = new PrismaClient({ adapter });

  const demoUsers = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_EMAIL_DOMAIN } },
    select: { id: true },
  });
  const demoUserIds = demoUsers.map((u) => u.id);

  if (demoUserIds.length > 0) {
    const demoCourses = await prisma.course.findMany({
      where: { ownerId: { in: demoUserIds } },
      select: { id: true },
    });
    if (demoCourses.length > 0) {
      await prisma.course.deleteMany({ where: { id: { in: demoCourses.map((c) => c.id) } } });
      log(`deleted ${demoCourses.length} demo course(s)`);
    }
  }

  const { count } = await prisma.user.deleteMany({
    where: { email: { endsWith: DEMO_EMAIL_DOMAIN } },
  });
  log(`deleted ${count} demo user(s)`);

  await prisma.$disconnect();
}
```

Then replace the `main()` function's body (lines 317–354) with:

```ts
async function main() {
  if (CLEANUP_ONLY) {
    await cleanupDemoData();
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await context.addCookies([{ name: "locale", value: LOCALE, domain: "localhost", path: "/" }]);
  const page = await context.newPage();

  try {
    await signUpAndVerify(page);
    await upgradeToUltra(TEACHER_EMAIL);
    // A page reload is NOT enough — Better Auth's session cache only refreshes
    // on a fresh sign-in (see reLogin's doc comment).
    await reLogin(page, context);
    await createDemoCourse(page);
    const courseUrl = page.url();
    const courseId = courseUrl.match(/\/teach\/courses\/([^/?#]+)/)?.[1];
    if (!courseId) throw new Error(`Could not parse course id from ${courseUrl}`);
    log(`teacher account: ${TEACHER_EMAIL}`);
    log(`course URL: ${courseUrl}`);

    await section("authoring", () => captureAuthoring(page, courseUrl));
    await section("quiz", () => captureQuiz(page, courseUrl));
    await section("grading", () => captureGrading(page, courseUrl));

    await section("seed demo data", async () => {
      const adapter = new PrismaPg({ connectionString: readDbUrl() });
      const prisma = new PrismaClient({ adapter });
      const teacher = await prisma.user.findUniqueOrThrow({ where: { email: TEACHER_EMAIL } });
      await seedHelpDemoData(prisma, {
        runId: RUN_ID,
        teacherId: teacher.id,
        teacherName: TEACHER_NAME,
        courseId,
      });
      await prisma.$disconnect();
    });

    await section("classroom", () => captureClassroom(page, courseUrl));
    await section("certificates", () => captureCertificates(page, courseUrl));
    await section("appearance", () => captureAppearance(page, courseUrl));
    await section("billing", () => captureBilling(page));
    await section("backup", () => captureBackup(page, courseUrl));

    writeManifests();
    log("pipeline complete");
  } finally {
    await context.storageState({
      path: path.join(process.cwd(), "tmp-help-screenshot-state.json"),
    });
    await browser.close();
    if (!KEEP_DEMO_DATA) {
      await cleanupDemoData();
    } else {
      log("--keep-demo-data set: leaving demo course/users in place for inspection");
    }
  }
}
```

Add the `seedHelpDemoData` import near the top (added by Task 2):

```ts
import { seedHelpDemoData } from "./help-demo-seed";
```

- [ ] **Step 6: Update the file's header doc comment**

Replace the file's top doc comment (lines 1–24) with:

```ts
/**
 * Screenshot capture pipeline for the /help teacher guide (2026-07-14
 * help-guide-screenshots-v2 plan). NOT part of the e2e/CI suite — run
 * manually with `npx tsx scripts/capture-help-screenshots.ts` against a
 * local dev/prod server.
 *
 * Env vars:
 *   HELP_SCREENSHOT_BASE_URL   default "http://localhost:3001"
 *   HELP_SCREENSHOT_LOCALE     "vi" (default) | "en" — sets the `locale`
 *                              cookie and the output/manifest key prefix.
 *   HELP_SCREENSHOT_LOG_PATH   default ".next/dev/logs/next-development.log"
 *
 * CLI flags:
 *   --keep-demo-data   skip the end-of-run cleanup (for local inspection).
 *   --cleanup-only      skip capture entirely; just delete any leftover
 *                        @help-demo.invalid course/user rows and exit. Use
 *                        this to recover from a run that died mid-script.
 *
 * What it does:
 * 1. Signs up one throwaway teacher account through the real /signup UI.
 * 2. Reads the verification link from the dev server's console-provider log.
 * 3. Visits the link (autoSignInAfterVerification=true creates a session).
 * 4. Sets that one account's tier to "ultra" directly via Prisma so every
 *    gated screen renders unlocked, not an upsell card — this is dev-only
 *    seed data, not a simulated purchase.
 * 5. Builds a demo course through the real authoring UI (captures the
 *    authoring/quiz/grading creation flows), then calls help-demo-seed.ts
 *    to add realistic bulk content (extra lessons, enrollments, quiz
 *    attempts, submissions, certificates, a co-teacher, a live session,
 *    proctoring, an order) directly via Prisma/R2, so the data-driven
 *    screens (gradebook, question bank, co-teachers, certificates) render
 *    populated instead of empty.
 * 6. Screenshots each reachable UI state into
 *    public/images/help/<locale>/<group>/<id>.png, capturing normalized spot
 *    coordinates for any element(s) passed to shot() and writing them to
 *    src/components/HelpGuide/imageSpots.generated.ts.
 * 7. In `finally`, deletes every @help-demo.invalid course/user row (unless
 *    --keep-demo-data), so the shared database is never left with demo data.
 *
 * Known gaps (left as the dashed placeholder in the MDX, not captured here):
 * a completed VietQR payment (needs the bank webhook / manual admin confirm),
 * MoMo/VNPay (hidden pending business registration), an admin approving/
 * rejecting a certificate revocation request, and a restored-backup diff
 * (would require deleting content first, too destructive for a demo course).
 */
```

- [ ] **Step 7: Verify the script still parses**

Run: `npx tsc --noEmit scripts/capture-help-screenshots.ts scripts/help-demo-seed.ts scripts/generate-help-image-exists.ts --esModuleInterop --skipLibCheck --moduleResolution bundler --module esnext --target es2022`

Expected: no output (clean). This won't fully typecheck against the Prisma client (that requires the real `tsconfig.json` project setup), so a real end-to-end check happens in Task 3's dry run — this step is just a fast syntax/import sanity pass. (If `help-demo-seed.ts` doesn't exist yet because Task 2 hasn't run, skip this step here and re-run it at the end of Task 2 instead.)

- [ ] **Step 8: Commit**

```bash
git add scripts/capture-help-screenshots.ts
git commit -m "feat(help): locale param, spot capture, and cascade-safe demo cleanup"
```

(Task 2 adds `scripts/help-demo-seed.ts`, which this task's `main()` already imports — the repo won't build/run until both land, so this commit is safe to make now but the script itself won't run until Task 2's commit lands too.)

---

### Task 2: Demo course seed script

**Files:**
- Create: `scripts/help-demo-seed.ts`

**Interfaces:**
- Consumes: a `PrismaClient` instance and `{ runId: number; teacherId: string; teacherName: string; courseId: string }` from Task 1's `main()`.
- Produces: `seedHelpDemoData(prisma, opts): Promise<void>` — the only export Task 1 needs. Everything else in this file is private.

- [ ] **Step 1: Write the seed module**

Create `scripts/help-demo-seed.ts`:

```ts
/**
 * Seeds realistic Vietnamese demo content onto an already-created help-guide
 * demo course (see capture-help-screenshots.ts), so data-driven teacher
 * screens — gradebook, question bank, co-teachers, certificates, proctoring —
 * render populated instead of empty when screenshotted.
 *
 * Talks to Prisma and R2 directly rather than importing the app's guarded
 * helpers: src/utils/lesson-content.ts starts with `import "server-only"`,
 * which throws unconditionally under plain Node/tsx execution (it's only a
 * no-op inside Next's bundler). src/utils/cloudflare-bucket.ts has no such
 * guard, so its exports are imported directly here.
 */
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";
import { getR2Bucket, getR2Client } from "../src/utils/cloudflare-bucket";

// Every demo account this module creates (students, the co-teacher) is written
// directly via Prisma with no auth.Account row — they never sign in, they only
// exist to populate rows other UI screens read (gradebook, co-teachers tab...).
const DEMO_EMAIL_DOMAIN = "help-demo.invalid";

interface SeedOpts {
  runId: number;
  teacherId: string;
  teacherName: string;
  courseId: string;
}

async function putJson(key: string, content: unknown) {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: JSON.stringify(content),
      ContentType: "application/json",
    }),
  );
}

function proseDoc(paragraphs: string[]) {
  return {
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  };
}

async function createDemoStudents(prisma: PrismaClient, runId: number) {
  const names = ["Nguyễn Thị An", "Trần Văn Bình", "Lê Thị Chi", "Phạm Văn Duy"];
  const students = [];
  for (let i = 0; i < names.length; i++) {
    const student = await prisma.user.create({
      data: {
        name: names[i],
        email: `student${i + 1}+${runId}@${DEMO_EMAIL_DOMAIN}`,
        emailVerified: true,
        role: "student",
        tier: "free",
      },
    });
    students.push(student);
  }
  return students;
}

/** Extra modules/lessons so the course outline, breadcrumb, and player nav have real depth. */
async function seedExtraContent(prisma: PrismaClient, courseId: string) {
  const module2 = await prisma.module.create({
    data: { courseId, title: "Biến và kiểu dữ liệu", sortOrder: 1 },
  });
  const readingLesson = await prisma.lesson.create({
    data: {
      moduleId: module2.id,
      title: "Biến là gì?",
      type: "READING",
      sortOrder: 0,
      estimatedMinutes: 8,
    },
  });
  await putJson(
    `courses/${courseId}/lessons/${readingLesson.id}.json`,
    proseDoc([
      "Biến (variable) là một vùng nhớ được đặt tên, dùng để lưu trữ giá trị mà chương trình có thể đọc và thay đổi trong khi chạy.",
      "Trong JavaScript, bạn khai báo biến bằng let hoặc const. Dùng const khi giá trị không đổi, dùng let khi bạn cần gán lại.",
      'Ví dụ: const soHoc = 10; khai báo một biến không đổi tên soHoc với giá trị 10.',
    ]),
  );
  const videoLesson = await prisma.lesson.create({
    data: {
      moduleId: module2.id,
      title: "Thực hành: khai báo biến",
      type: "VIDEO",
      sortOrder: 1,
      videoUrl: "https://www.youtube.com/watch?v=W6NZfCO5SIk",
      completionRule: "WATCH_END",
      completionThreshold: 90,
    },
  });
  const module3 = await prisma.module.create({
    data: { courseId, title: "Câu lệnh điều kiện", sortOrder: 2 },
  });
  const discussionLesson = await prisma.lesson.create({
    data: {
      moduleId: module3.id,
      title: "Thảo luận: khi nào dùng if/else?",
      type: "DISCUSSION",
      sortOrder: 0,
    },
  });
  return { readingLesson, videoLesson, discussionLesson };
}

/** Finds the quiz-type lesson the capture script already created via the UI and fills in real questions. */
async function seedQuizContent(prisma: PrismaClient, courseId: string) {
  const quizLesson = await prisma.lesson.findFirstOrThrow({
    where: { module: { courseId }, type: "QUIZ" },
  });
  const quiz = await prisma.quiz.upsert({
    where: { lessonId: quizLesson.id },
    update: {},
    create: { lessonId: quizLesson.id, passingScore: 70 },
  });

  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "const và let khác nhau ở điểm nào?",
      type: "SINGLE_CHOICE",
      points: 1,
      sortOrder: 0,
      options: {
        create: [
          { text: "const không cho phép gán lại giá trị", isCorrect: true, sortOrder: 0 },
          { text: "let chỉ dùng được trong hàm", isCorrect: false, sortOrder: 1 },
          { text: "Không có khác biệt nào", isCorrect: false, sortOrder: 2 },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "Kiểu dữ liệu nào sau đây là kiểu nguyên thủy trong JavaScript?",
      type: "MULTIPLE_CHOICE",
      points: 2,
      sortOrder: 1,
      options: {
        create: [
          { text: "string", isCorrect: true, sortOrder: 0 },
          { text: "number", isCorrect: true, sortOrder: 1 },
          { text: "Array", isCorrect: false, sortOrder: 2 },
          { text: "boolean", isCorrect: true, sortOrder: 3 },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "typeof null trả về \"object\" trong JavaScript.",
      type: "TRUE_FALSE",
      points: 1,
      sortOrder: 2,
      options: {
        create: [
          { text: "Đúng", isCorrect: true, sortOrder: 0 },
          { text: "Sai", isCorrect: false, sortOrder: 1 },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "Điền từ khóa để khai báo một hàm: ____ chao(ten) { return \"Xin chào \" + ten; }",
      type: "FILL_BLANK",
      points: 1,
      sortOrder: 3,
      data: { blanks: [{ accept: ["function"] }] },
    },
  });
  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "Nối kiểu dữ liệu với ví dụ tương ứng.",
      type: "MATCHING",
      points: 2,
      sortOrder: 4,
      data: {
        pairs: [
          { left: "string", right: '"xin chào"' },
          { left: "number", right: "42" },
          { left: "boolean", right: "true" },
        ],
        matchPartial: true,
      },
    },
  });
  await prisma.question.create({
    data: {
      quizId: quiz.id,
      prompt: "Kéo cột để biểu diễn số học viên hoàn thành mỗi module.",
      type: "CHART",
      points: 2,
      sortOrder: 5,
      data: {
        chart: {
          kind: "BAR",
          title: "Số học viên hoàn thành mỗi module",
          tasks: { values: true, labels: false },
          tolerance: 5,
          partialCredit: true,
          step: 1,
          series: [
            { label: "Module 1", values: [8] },
            { label: "Module 2", values: [5] },
            { label: "Module 3", values: [2] },
          ],
          axis: { max: 10, unit: "học viên" },
          initial: "zero",
        },
      },
    },
  });

  return quizLesson;
}

/** ~20 cross-course bank questions so the question-bank list isn't empty. */
async function seedQuestionBank(prisma: PrismaClient, teacherId: string) {
  const topics = [
    "Biến và kiểu dữ liệu",
    "Toán tử",
    "Câu lệnh điều kiện",
    "Vòng lặp",
    "Hàm",
    "Mảng",
    "Đối tượng",
    "DOM cơ bản",
    "Sự kiện",
    "Bất đồng bộ",
  ];
  for (let i = 0; i < topics.length; i++) {
    await prisma.bankQuestion.create({
      data: {
        ownerId: teacherId,
        prompt: `${topics[i]}: phát biểu nào sau đây đúng?`,
        type: "SINGLE_CHOICE",
        points: 1,
        tags: [topics[i]],
        options: {
          create: [
            { text: "Phát biểu A", isCorrect: true, sortOrder: 0 },
            { text: "Phát biểu B", isCorrect: false, sortOrder: 1 },
            { text: "Phát biểu C", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
    await prisma.bankQuestion.create({
      data: {
        ownerId: teacherId,
        prompt: `${topics[i]}: chọn TẤT CẢ đáp án đúng.`,
        type: "MULTIPLE_CHOICE",
        points: 2,
        tags: [topics[i]],
        options: {
          create: [
            { text: "Đáp án đúng 1", isCorrect: true, sortOrder: 0 },
            { text: "Đáp án đúng 2", isCorrect: true, sortOrder: 1 },
            { text: "Đáp án sai", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
  }
}

async function seedEnrollmentsAndProgress(
  prisma: PrismaClient,
  courseId: string,
  students: { id: string }[],
  lessons: { readingLesson: { id: string }; quizLesson: { id: string } },
) {
  for (let i = 0; i < students.length; i++) {
    await prisma.enrollment.create({
      data: { userId: students[i].id, courseId },
    });
    await prisma.lessonProgress.create({
      data: {
        userId: students[i].id,
        lessonId: lessons.readingLesson.id,
        status: i < 3 ? "COMPLETED" : "IN_PROGRESS",
        completedAt: i < 3 ? new Date() : null,
      },
    });
  }

  // Quiz attempts for the first 3 students (2 pass, 1 fail) — the gradebook and
  // the quiz's own attempt list both read from QuizAttempt.
  const attempts = [
    { student: students[0], score: 90, passed: true },
    { student: students[1], score: 75, passed: true },
    { student: students[2], score: 40, passed: false },
  ];
  for (const { student, score, passed } of attempts) {
    await prisma.quizAttempt.create({
      data: { userId: student.id, lessonId: lessons.quizLesson.id, score, passed },
    });
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: student.id, lessonId: lessons.quizLesson.id } },
      update: { status: "COMPLETED", score, completedAt: new Date() },
      create: {
        userId: student.id,
        lessonId: lessons.quizLesson.id,
        status: "COMPLETED",
        score,
        completedAt: new Date(),
      },
    });
  }
}

/** Finds the assignment-type lesson the capture script already created via the UI and adds submissions. */
async function seedSubmissions(
  prisma: PrismaClient,
  courseId: string,
  teacherId: string,
  students: { id: string }[],
) {
  const assignmentLesson = await prisma.lesson.findFirstOrThrow({
    where: { module: { courseId }, type: "ASSIGNMENT" },
  });
  const assignment = await prisma.assignment.upsert({
    where: { lessonId: assignmentLesson.id },
    update: {},
    create: { lessonId: assignmentLesson.id, maxPoints: 100 },
  });

  const bodies = [
    "Bài làm của em: em đã viết một hàm tính tổng hai số và kiểm tra bằng console.log.",
    "Em nộp bài kèm giải thích từng bước xử lý điều kiện trong chương trình.",
    "Em vẫn đang hoàn thiện phần cuối, xin nộp trước để thầy/cô xem qua.",
  ];
  const statuses: Array<{ grade: number | null; feedback: string | null; graded: boolean }> = [
    { grade: 92, feedback: "Bài làm rõ ràng, giải thích tốt. Cố gắng thêm ví dụ thực tế nhé!", graded: true },
    { grade: 68, feedback: "Đúng hướng nhưng thiếu xử lý trường hợp biên. Xem lại phần điều kiện.", graded: true },
    { grade: null, feedback: null, graded: false },
  ];

  for (let i = 0; i < 3; i++) {
    const key = `courses/${courseId}/submissions/${assignment.id}/${students[i].id}.json`;
    await putJson(key, proseDoc([bodies[i]]));
    await prisma.submission.create({
      data: {
        assignmentId: assignment.id,
        userId: students[i].id,
        status: statuses[i].graded ? "GRADED" : "SUBMITTED",
        grade: statuses[i].grade,
        feedback: statuses[i].feedback,
        gradedById: statuses[i].graded ? teacherId : null,
        gradedAt: statuses[i].graded ? new Date() : null,
      },
    });
  }
}

async function seedCertificate(
  prisma: PrismaClient,
  courseId: string,
  teacherName: string,
  student: { id: string; name: string },
  runId: number,
) {
  await prisma.courseCertConfig.upsert({
    where: { courseId },
    update: { enabled: true },
    create: {
      courseId,
      enabled: true,
      language: "vi",
      mode: "builtin",
      issuerName: teacherName,
      issuerTitle: "Giảng viên",
    },
  });

  const course = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { title: true },
  });
  const code = `LH-DEMO-${runId}`;
  const fileKey = `certificates/${courseId}/${student.id}.pdf`;
  // Placeholder bytes — good enough for the drawer list + /verify/[code] page,
  // both of which read from Certificate's DB fields, not this file. Only the
  // "Download certificate" button needs the R2 object to exist at all.
  await putJson(fileKey, { placeholder: true });

  await prisma.certificate.create({
    data: {
      code,
      userId: student.id,
      courseId,
      studentName: student.name,
      courseTitle: course.title,
      issuerName: teacherName,
      language: "vi",
      fileKey,
    },
  });
}

async function seedLiveSession(prisma: PrismaClient, courseId: string, teacherId: string) {
  const startsAt = new Date();
  startsAt.setDate(startsAt.getDate() + 3);
  await prisma.liveSession.create({
    data: {
      courseId,
      title: "Buổi hỏi đáp trực tiếp",
      url: "https://meet.google.com/help-demo-session",
      note: "Mang theo câu hỏi về bài tập tuần này.",
      startsAt,
      durationMinutes: 45,
      createdById: teacherId,
    },
  });
}

async function seedOrder(prisma: PrismaClient, teacherId: string, runId: number) {
  await prisma.order.create({
    data: {
      orderCode: `HELP-DEMO-${runId}`,
      userId: teacherId,
      planKey: "ultra",
      interval: "MONTH",
      amount: 199000,
      provider: "VIETQR",
      status: "PAID",
      paidAt: new Date(),
      appliedAt: new Date(),
    },
  });
}

export async function seedHelpDemoData(prisma: PrismaClient, opts: SeedOpts): Promise<void> {
  const { runId, teacherId, teacherName, courseId } = opts;

  const students = await createDemoStudents(prisma, runId);

  const coTeacher = await prisma.user.create({
    data: {
      name: "Đỗ Thị Giang",
      email: `coteacher+${runId}@${DEMO_EMAIL_DOMAIN}`,
      emailVerified: true,
      role: "teacher",
      tier: "free",
    },
  });
  await prisma.courseTeacher.create({
    data: { courseId, userId: coTeacher.id, invitedById: teacherId, status: "ACCEPTED" },
  });

  const { readingLesson } = await seedExtraContent(prisma, courseId);
  const quizLesson = await seedQuizContent(prisma, courseId);
  await seedQuestionBank(prisma, teacherId);
  await seedEnrollmentsAndProgress(prisma, courseId, students, { readingLesson, quizLesson });
  await seedSubmissions(prisma, courseId, teacherId, students);
  await seedCertificate(prisma, courseId, teacherName, students[0], runId);
  await prisma.courseProctorConfig.create({ data: { courseId, enabled: true } });
  await seedLiveSession(prisma, courseId, teacherId);
  await seedOrder(prisma, teacherId, runId);
}
```

- [ ] **Step 2: Verify the seed module's Prisma calls against the schema**

This step is a manual cross-check, not an automated test (there is no isolated test database this script can safely run against — see Global Constraints). Open `prisma/schema.prisma` side-by-side and confirm every field name used above exists on the model referenced: `Course`, `Module`, `Lesson`, `Quiz`, `Question`, `QuestionOption`, `BankQuestion`, `BankQuestionOption`, `Enrollment`, `LessonProgress`, `QuizAttempt`, `Assignment`, `Submission`, `CourseCertConfig`, `Certificate`, `CourseTeacher`, `CourseProctorConfig`, `LiveSession`, `Order`, `User`. Pay special attention to the `CHART` question's `data.chart` shape (`ChartData` in `src/lib/chart-question.ts`) and the `FILL_BLANK`/`MATCHING` shapes (`src/lib/quiz-grade.ts`'s `gradeQuestion`) — these are untyped `Json` columns, so a wrong shape won't error at write time, only silently fail to grade correctly when captured in a screenshot.

- [ ] **Step 3: Dry-run the seed script standalone against the real dev DB**

This can't run in isolation (it needs a real `Course` + `Lesson` rows of type QUIZ/ASSIGNMENT to attach to), so verify it as part of Task 3's full pipeline dry run rather than alone. Note that here and move on.

- [ ] **Step 4: Commit**

```bash
npm run format
git add scripts/help-demo-seed.ts
git commit -m "feat(help): Vietnamese demo-course seed data for screenshot capture"
```

---

### Task 3: Expand capture coverage — authoring, quiz, grading, classroom

**Files:**
- Modify: `scripts/capture-help-screenshots.ts`
- Modify: `src/app/help/content/authoring.mdx`
- Modify: `src/app/help/content/quiz.mdx`
- Modify: `src/app/help/content/grading.mdx`
- Modify: `src/app/help/content/classroom.mdx`

**Interfaces:**
- Consumes: `shot(page, group, id, spotSource?)` from Task 1.
- Consumes: real selectors researched against `src/app/teach/components/GradebookView.tsx`, `SubmissionsManager.tsx`, `BankManager.tsx`, `QuizEditor.tsx`, `classroom/CoTeachersManager.tsx`, `classroom/LiveSessionsPanel.tsx`, `classroom/AnnouncementsManager.tsx`.

- [ ] **Step 1: Extend `captureQuiz`**

Replace the existing `captureQuiz` function with:

```ts
async function captureQuiz(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Check your understanding", "Quiz");
  await page.goto(courseUrl);
  await openLastLesson(page, "Check your understanding");
  await shot(page, "quiz", "quiz-lesson-editor");

  const addQuestion = page.getByRole("button", { name: "Add question", exact: false }).first();
  if (await addQuestion.isVisible().catch(() => false)) {
    await addQuestion.click();
    await shot(page, "quiz", "question-type-picker");

    const typeSelect = page.getByLabel("Type");
    if (await typeSelect.isVisible().catch(() => false)) {
      await typeSelect.click();
      await shot(page, "quiz", "question-type-menu", page.getByRole("listbox"));
      await page.keyboard.press("Escape");
    }
  }

  // Exam settings (time limit / random pool / shuffle) — only rendered for
  // non-video quiz lessons, which this one is.
  const examSettings = page.getByText("Exam settings", { exact: true });
  if (await examSettings.isVisible().catch(() => false)) {
    await examSettings.scrollIntoViewIfNeeded();
    await shot(page, "quiz", "exam-settings", examSettings);
  }

  const fromBank = page.getByRole("button", { name: "Add from bank" });
  if (await fromBank.isVisible().catch(() => false)) {
    await fromBank.click();
    await shot(page, "quiz", "bank-picker-dialog", page.getByRole("dialog"));
    await page.keyboard.press("Escape");
  }
}
```

- [ ] **Step 2: Add `captureQuestionBank`**

Add a new function after `captureQuiz`:

```ts
async function captureQuestionBank(page: Page) {
  await page.goto(`${BASE_URL}/teach/questions`);
  await shot(page, "quiz", "question-bank-list");

  const newQuestion = page.getByRole("button", { name: "New question" });
  await newQuestion.click();
  await shot(page, "quiz", "question-bank-editor", page.getByRole("dialog"));
  await page.keyboard.press("Escape");

  const importDocx = page.getByRole("button", { name: "Import from Word" });
  if (await importDocx.isVisible().catch(() => false)) {
    await shot(page, "quiz", "question-bank-import", importDocx);
  }
}
```

Call it from `main()`, right after `await section("quiz", () => captureQuiz(page, courseUrl));`:

```ts
    await section("question bank", () => captureQuestionBank(page));
```

- [ ] **Step 3: Extend `captureGrading`**

Replace the existing `captureGrading` function with:

```ts
async function captureGrading(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Practice assignment", "Assignment");
  await page.goto(courseUrl);
  await openLastLesson(page, "Practice assignment");
  await shot(page, "grading", "assignment-lesson-editor");

  const viewSubmissions = page.getByRole("link", { name: "View submissions" });
  if (await viewSubmissions.isVisible().catch(() => false)) {
    await viewSubmissions.click();
    await page.waitForURL(/\/teach\/lessons\/.*\/submissions/, { timeout: 15000 });
    await shot(page, "grading", "submissions-list");
  }
}

/** Run after seedHelpDemoData so real submission rows exist to click into and grade. */
async function captureGradingDetail(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await openLastLesson(page, "Practice assignment");
  const viewSubmissions = page.getByRole("link", { name: "View submissions" });
  await viewSubmissions.click();
  await page.waitForURL(/\/teach\/lessons\/.*\/submissions/, { timeout: 15000 });

  const firstRow = page.getByRole("row").nth(1); // row 0 is the header
  await firstRow.click();
  await shot(page, "grading", "grade-submission-drawer");

  const gradebookLink = page.getByRole("link", { name: "Gradebook", exact: true });
  await page.goBack();
  await gradebookLink.click();
  await page.waitForURL(/\/gradebook/, { timeout: 15000 });
  await shot(page, "grading", "gradebook");
}
```

- [ ] **Step 4: Extend `captureClassroom`**

Replace the existing `captureClassroom` function with:

```ts
async function captureClassroom(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Classroom", exact: true }).click();
  await shot(page, "classroom", "announcements-tab");

  const emailToggle = page.getByRole("checkbox", { name: "Also email enrolled students" });
  if (await emailToggle.isVisible().catch(() => false)) {
    await shot(page, "classroom", "announcement-composer", emailToggle);
  }

  // The drawer's tab strip is a ModernTabs (MUI ToggleButtonGroup), so each
  // "tab" is really role=button, not role=tab.
  await page.getByRole("button", { name: "Co-teachers", exact: true }).click();
  await shot(page, "classroom", "co-teachers-tab");

  const inviteButton = page.getByRole("button", { name: "Invite" });
  if (await inviteButton.isVisible().catch(() => false)) {
    await shot(page, "classroom", "co-teacher-invite-form", inviteButton);
  }

  await page.getByRole("button", { name: "Live sessions", exact: true }).click();
  await shot(page, "classroom", "live-sessions-tab");

  const scheduleButton = page.getByRole("button", { name: /Schedule session|Save changes/ });
  if (await scheduleButton.isVisible().catch(() => false)) {
    await shot(page, "classroom", "live-session-form", scheduleButton);
  }
}
```

- [ ] **Step 5: Wire the new calls into `main()`**

In the `main()` function written in Task 1, insert `captureGradingDetail` between the seed step and `captureClassroom`:

```ts
    await section("grading detail", () => captureGradingDetail(page, courseUrl));
    await section("classroom", () => captureClassroom(page, courseUrl));
```

- [ ] **Step 6: Add `image="..."` to the matching MDX steps**

In `src/app/help/content/quiz.mdx`, for both the `<LocaleContent locale="en">` and `<LocaleContent locale="vi">` blocks, add `image="quiz/exam-settings"` to the `<Step title="Set a time limit & retry policy">` step, and add a new step under "Shared question bank" for importing:

```mdx
  <Step title='Open "Question bank"' image="quiz/question-bank-list">
    A dedicated area in the teaching studio, separate from any one course.
  </Step>
  <Step title="Import questions from a Word file" image="quiz/question-bank-import">
```

(Match against the current file content — these two `<Step>`s already exist per the earlier `grep`; only the `image=` attribute is being added, matching the id used in Step 2's `captureQuestionBank`.)

In `src/app/help/content/grading.mdx`, add `image="grading/submissions-list"` to whichever `<Step>` describes opening the submissions list, and add two new steps (in both locale blocks) after it:

```mdx
  <Step title="Open a submission to grade it" image="grading/grade-submission-drawer">
    Click any row to open the grading drawer with the student's work, a grade field, and feedback.
  </Step>
  <Step title="Review the gradebook" image="grading/gradebook">
    The gradebook shows every student's score across every gradable lesson, with CSV export.
  </Step>
```

In `src/app/help/content/classroom.mdx`, add `image="classroom/announcement-composer"` to the step describing "Also email students", `image="classroom/co-teacher-invite-form"` to the step describing inviting a co-teacher by email, and `image="classroom/live-session-form"` to the step describing scheduling a live session (match against the file's existing 28 steps — only add the attribute, don't restructure).

- [ ] **Step 7: Full pipeline dry run**

This is the real verification for Tasks 2 and 3 together — there's no automated test for an E2E script. Run:

```bash
npm run build && npm run start &
npx tsx scripts/capture-help-screenshots.ts
```

(Or against `npm run dev` on port 3001 if you don't want a production build; adjust `HELP_SCREENSHOT_BASE_URL` accordingly.)

Expected: the log ends with `pipeline complete`, `wrote N spot entries to ...imageSpots.generated.ts`, and `wrote M entries to ...imageExists.generated.ts`; `deleted 1 demo course(s)` and `deleted 5 demo user(s)` (4 students + 1 co-teacher; the teacher itself is also `@help-demo.invalid` so it's 6 total — verify the exact count against how many demo `User` rows were actually created and adjust this expectation if it doesn't match, rather than assuming). If any `section(...)` logs a `FAILED, continuing` line, open the relevant `capture*` function, inspect the live page at that point (re-run with `--keep-demo-data` so the account survives for manual inspection), and fix the selector — this is expected the first time a new interaction is scripted, same as the original script's own hard-won selector comments show.

- [ ] **Step 8: Spot-check the output**

Open a few of the newly captured PNGs under `public/images/help/vi/` and confirm they show the intended screen (not a loading spinner, not an error page, not a locked/upsell card where real content was expected). Load `/help/quiz` (or whichever route serves `quiz.mdx`) in a dev server and visually confirm the new screenshots render in the guide with correct framing.

- [ ] **Step 9: Format and commit**

```bash
npm run format
git add scripts/capture-help-screenshots.ts src/app/help/content/quiz.mdx \
  src/app/help/content/grading.mdx src/app/help/content/classroom.mdx \
  src/components/HelpGuide/imageSpots.generated.ts \
  src/components/HelpGuide/imageExists.generated.ts public/images/help
git commit -m "feat(help): capture gradebook, question bank, and classroom screenshots"
```

---

### Task 4: Expand capture coverage — certificates, backup, billing, appearance

**Files:**
- Modify: `scripts/capture-help-screenshots.ts`
- Modify: `src/app/help/content/certificates.mdx`
- Modify: `src/app/help/content/backup.mdx`
- Modify: `src/app/help/content/billing.mdx`
- Modify: `src/app/help/content/appearance.mdx`

**Interfaces:**
- Consumes: `shot(page, group, id, spotSource?)` from Task 1; the demo `Certificate` row and its `code` (from Task 2's `seedCertificate`) for the `/verify/[code]` capture.

- [ ] **Step 1: Extend `captureCertificates`**

Replace the existing `captureCertificates` function with:

```ts
async function captureCertificates(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Completion certificate", exact: false }).click();
  await shot(page, "certificates", "certificate-settings-drawer");

  await page.getByText("Issued certificates", { exact: true }).scrollIntoViewIfNeeded();
  await shot(page, "certificates", "issued-certificates-list");

  const requestRevoke = page.getByRole("button", { name: "Request revocation" }).first();
  if (await requestRevoke.isVisible().catch(() => false)) {
    await requestRevoke.click();
    await shot(page, "certificates", "revoke-dialog", page.getByRole("dialog"));
    await page.keyboard.press("Escape");
  }
}

/** Requires the demo Certificate's public code (from help-demo-seed.ts's seedCertificate). */
async function captureCertificateVerify(page: Page, code: string) {
  await page.goto(`${BASE_URL}/verify/${code}`);
  await shot(page, "certificates", "verify-page");
}
```

- [ ] **Step 2: Extend `captureBackup`**

Replace the existing `captureBackup` function with:

```ts
async function captureBackup(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Backup & Restore", exact: false }).click();
  await shot(page, "backup", "backup-restore-drawer");

  const downloadButton = page.getByRole("button", { name: "Download backup" });
  if (await downloadButton.isVisible().catch(() => false)) {
    await shot(page, "backup", "download-button", downloadButton);
  }
}
```

(A restore-confirm-dialog screenshot needs an actual backup JSON file on disk to feed `setInputFiles` — deliberately left out per the file header's "Known gaps" list: scripting a full export→re-upload round trip against a course still being used for other captures risks corrupting it mid-pipeline.)

- [ ] **Step 3: Extend `captureBilling`**

Replace the existing `captureBilling` function with:

```ts
async function captureBilling(page: Page) {
  await page.goto(`${BASE_URL}/pricing`);
  await shot(page, "billing", "pricing-page");

  await page.goto(`${BASE_URL}/upgrade?plan=premium`);
  await page.waitForTimeout(800);
  await shot(page, "billing", "upgrade-review");

  await page.goto(`${BASE_URL}/account/subscription`);
  await shot(page, "billing", "subscription-status");

  const transactionHistory = page.getByText("Transaction History", { exact: true });
  if (await transactionHistory.isVisible().catch(() => false)) {
    await transactionHistory.scrollIntoViewIfNeeded();
    await shot(page, "billing", "transaction-history");
  }
}
```

- [ ] **Step 4: Add `captureAppearanceBackground` for the learner-facing player**

Add a new function after `captureAppearance`:

```ts
/** The course-background picker lives in the PLAYER (learner view), not the teach-side settings — CourseSettingsDialog.tsx, gated on the owner's customize_appearance tier. */
async function captureAppearanceBackground(page: Page, courseSlug: string) {
  await page.goto(`${BASE_URL}/courses/${courseSlug}/learn?preview=1`);
  await page.waitForTimeout(800);

  // The gear icon has no accessible name (Tooltip only) — same pattern as the
  // avatar menu already handled elsewhere in this script.
  await page.locator('button:has(svg)').filter({ hasText: "" }).last().click();
  await shot(page, "appearance", "course-settings-dialog", page.getByRole("dialog"));

  const imageMode = page.getByRole("button", { name: "Image", exact: true });
  if (await imageMode.isVisible().catch(() => false)) {
    await imageMode.click();
    await shot(page, "appearance", "background-image-mode");
  }
}
```

Call it from `main()` after `captureAppearance`. The player route needs the course **slug**, not the course id `captureAppearanceBackground`'s other callers key off — `COURSE_SLUG` is already a module-level `const` (set once, near the top of the file, from `RUN_ID`; see `COURSE_SLUG = \`help-guide-demo-${RUN_ID}\`` in the original script), so no extra plumbing is needed. Add right after `await section("appearance", () => captureAppearance(page, courseUrl));`:

```ts
    await section("appearance background", () => captureAppearanceBackground(page, COURSE_SLUG));
```

- [ ] **Step 5: Call the certificate-verify capture**

`captureCertificateVerify` needs the demo `Certificate`'s public `code`, which `seedCertificate` generates but never returns. Thread it out through `seedHelpDemoData`.

In `scripts/help-demo-seed.ts`, change `seedCertificate`'s signature to return the code — replace its final two statements:

```ts
  await prisma.certificate.create({
    data: {
      code,
      userId: student.id,
      courseId,
      studentName: student.name,
      courseTitle: course.title,
      issuerName: teacherName,
      language: "vi",
      fileKey,
    },
  });
  return code;
}
```

and change its signature line from:

```ts
async function seedCertificate(
```

to (return type now explicit):

```ts
async function seedCertificate(
  prisma: PrismaClient,
  courseId: string,
  teacherName: string,
  student: { id: string; name: string },
  runId: number,
): Promise<string> {
```

In `seedHelpDemoData`, change:

```ts
  await seedCertificate(prisma, courseId, teacherName, students[0], runId);
```

to:

```ts
  const certificateCode = await seedCertificate(prisma, courseId, teacherName, students[0], runId);
```

and change the function's signature and final line from `Promise<void>` / (no return) to:

```ts
export async function seedHelpDemoData(
  prisma: PrismaClient,
  opts: SeedOpts,
): Promise<{ certificateCode: string }> {
```

```ts
  await seedOrder(prisma, teacherId, runId);

  return { certificateCode };
}
```

In `scripts/capture-help-screenshots.ts`, hoist a variable above the `try` block in `main()` — change:

```ts
  const page = await context.newPage();

  try {
```

to:

```ts
  const page = await context.newPage();
  let certificateCode: string | undefined;

  try {
```

and change the "seed demo data" section (added in Task 1 Step 5) from:

```ts
    await section("seed demo data", async () => {
      const adapter = new PrismaPg({ connectionString: readDbUrl() });
      const prisma = new PrismaClient({ adapter });
      const teacher = await prisma.user.findUniqueOrThrow({ where: { email: TEACHER_EMAIL } });
      await seedHelpDemoData(prisma, {
        runId: RUN_ID,
        teacherId: teacher.id,
        teacherName: TEACHER_NAME,
        courseId,
      });
      await prisma.$disconnect();
    });
```

to:

```ts
    await section("seed demo data", async () => {
      const adapter = new PrismaPg({ connectionString: readDbUrl() });
      const prisma = new PrismaClient({ adapter });
      const teacher = await prisma.user.findUniqueOrThrow({ where: { email: TEACHER_EMAIL } });
      const result = await seedHelpDemoData(prisma, {
        runId: RUN_ID,
        teacherId: teacher.id,
        teacherName: TEACHER_NAME,
        courseId,
      });
      certificateCode = result.certificateCode;
      await prisma.$disconnect();
    });
```

Finally, add the new capture call right after `await section("certificates", () => captureCertificates(page, courseUrl));`:

```ts
    await section("certificate verify page", async () => {
      if (!certificateCode) throw new Error("certificateCode was not set by the seed step");
      await captureCertificateVerify(page, certificateCode);
    });
```

- [ ] **Step 6: Add `image="..."` to the matching MDX steps**

In `src/app/help/content/certificates.mdx`, add `image="certificates/issued-certificates-list"` and `image="certificates/revoke-dialog"` and `image="certificates/verify-page"` to the corresponding existing steps (match by the step titles already covering "issued certificates" / "revocation" / "verify" — this file has 21 steps per the earlier count, only 1 currently has an image).

In `src/app/help/content/billing.mdx`, add `image="billing/subscription-status"` and `image="billing/transaction-history"` to the steps describing viewing your active plan and order history.

In `src/app/help/content/appearance.mdx`, add `image="appearance/course-settings-dialog"` and `image="appearance/background-image-mode"` to the steps describing the content-background picker.

- [ ] **Step 7: Full pipeline dry run (again, with the additions from this task)**

Same command as Task 3 Step 7. Expected: all sections (including the two new ones) complete without a `FAILED` log line.

- [ ] **Step 8: Spot-check and commit**

```bash
npm run format
git add scripts/capture-help-screenshots.ts scripts/help-demo-seed.ts \
  src/app/help/content/certificates.mdx src/app/help/content/backup.mdx \
  src/app/help/content/billing.mdx src/app/help/content/appearance.mdx \
  src/components/HelpGuide/imageSpots.generated.ts \
  src/components/HelpGuide/imageExists.generated.ts public/images/help
git commit -m "feat(help): capture certificate, billing, and background-picker screenshots"
```

## After this plan

The `/help` guide's Vietnamese screenshots cover every tier-gated screen the spec called out (gradebook, question bank, co-teachers, live sessions, announcements, certificates + revocation + public verify page, backup, billing/subscription, the learner-facing background picker), each with a spotlight pointing at the control the step describes. English capture (`HELP_SCREENSHOT_LOCALE=en`) is a follow-up run of the same pipeline once there's time for it — no code changes required, per Plan 1's locale-fallback design.
