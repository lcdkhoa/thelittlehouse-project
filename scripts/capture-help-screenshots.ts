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
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { chromium, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { collectImageKeys } from "./generate-help-image-exists";
import { seedHelpDemoData } from "./help-demo-seed";
import { createTranslator } from "../src/i18n";
import type { Locale } from "../src/i18n/config";

const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL ?? "http://localhost:3001";
const LOCALE = (process.env.HELP_SCREENSHOT_LOCALE ?? "vi") as Locale;
// UI copy renders in whichever locale the `locale` cookie carries (set below),
// so every selector that targets real app UI text must look it up through the
// same i18n catalog the app itself uses — a hardcoded English string only
// worked back when this script forced locale=en unconditionally.
const t = createTranslator(LOCALE);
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

const RUN_ID = Date.now();
const TEACHER_EMAIL = `help-guide-demo+${RUN_ID}@help-demo.invalid`;
const TEACHER_PASSWORD = "HelpGuideDemo!2026";
const TEACHER_NAME = "Help Guide Demo";
const COURSE_TITLE = "Help Guide Demo Course";
const COURSE_SLUG = `help-guide-demo-${RUN_ID}`;
const COURSE_EXCERPT = "Demo course used only to capture real screenshots for the /help guide.";

function log(msg: string) {
  console.log(`[capture] ${msg}`);
}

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
  log(
    `captured ${group}/${id}.png${spotSource ? ` (${capturedSpots[`${LOCALE}/${group}/${id}`]?.length ?? 0} spots)` : ""}`,
  );
}

function serializeImageSpots(spots: Record<string, ImageSpot[]>): string {
  const keys = Object.keys(spots).sort();
  const body = keys
    .map((key) => {
      const rects = spots[key]
        .map(
          (s) =>
            `{ x: ${s.x.toFixed(4)}, y: ${s.y.toFixed(4)}, w: ${s.w.toFixed(4)}, h: ${s.h.toFixed(4)} }`,
        )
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

/**
 * Reads the currently-committed IMAGE_SPOTS so a single-locale run only
 * replaces its OWN locale's keys — capturedSpots holds only this run's
 * locale, so writing it out unmerged would silently erase every other
 * locale's spotlight data (e.g. an `en` run deleting all `vi` entries).
 */
async function loadExistingSpots(): Promise<Record<string, ImageSpot[]>> {
  if (!fs.existsSync(IMAGE_SPOTS_FILE)) return {};
  const mod = (await import(pathToFileURL(IMAGE_SPOTS_FILE).href)) as {
    IMAGE_SPOTS?: Record<string, ImageSpot[]>;
  };
  return mod.IMAGE_SPOTS ?? {};
}

async function writeManifests() {
  const existingSpots = await loadExistingSpots();
  const mergedSpots = { ...existingSpots, ...capturedSpots };
  fs.writeFileSync(IMAGE_SPOTS_FILE, serializeImageSpots(mergedSpots));
  log(
    `wrote ${Object.keys(mergedSpots).length} spot entries to ${path.relative(process.cwd(), IMAGE_SPOTS_FILE)} (${Object.keys(capturedSpots).length} from this run)`,
  );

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

function readDbUrl(): string {
  const env = fs.readFileSync(".env.local", "utf8");
  const url = env
    .match(/^DATABASE_URL=(.*)$/m)?.[1]
    ?.trim()
    .replace(/^"|"$/g, "");
  if (!url) throw new Error("DATABASE_URL not found in .env.local");
  return url;
}

function extractVerificationLink(email: string): string | null {
  if (!fs.existsSync(SERVER_LOG)) return null;
  const raw = fs.readFileSync(SERVER_LOG, "utf8");

  // Dev server: structured JSON lines, one console call per line.
  const jsonLines = raw.trim().split("\n");
  const isJsonLog = jsonLines.length > 0 && jsonLines[0].trim().startsWith("{");
  if (isJsonLog) {
    for (let i = jsonLines.length - 1; i >= 0; i--) {
      let entry: { message?: string };
      try {
        entry = JSON.parse(jsonLines[i]);
      } catch {
        continue;
      }
      const msg = entry.message ?? "";
      if (msg.includes(`To:      ${email}`) && msg.includes("verify-email")) {
        const match = msg.match(/https?:\/\/[^\s"'<>)\\]+verify-email[^\s"'<>)\\]+/);
        if (match) return match[0];
      }
    }
    return null;
  }

  // Production server: raw stdout, console.info prints multi-line text directly.
  const blocks = raw.split("EMAIL (console provider)");
  for (let i = blocks.length - 1; i >= 1; i--) {
    const block = blocks[i];
    if (block.includes(`To:      ${email}`)) {
      const match = block.match(/https?:\/\/[^\s"'<>)]+verify-email[^\s"'<>)]+/);
      if (match) return match[0];
    }
  }
  return null;
}

async function waitForVerificationLink(email: string, timeoutMs = 20000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const link = extractVerificationLink(email);
    if (link) return link;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Verification link for ${email} not found in dev log within ${timeoutMs}ms`);
}

async function upgradeToUltra(email: string) {
  const adapter = new PrismaPg({ connectionString: readDbUrl() });
  const prisma = new PrismaClient({ adapter });
  // `email` is no longer a standalone unique (re-scoped to the composite
  // `tenant_email`, P1a) — updateMany takes a non-unique filter.
  await prisma.user.updateMany({
    where: { email },
    data: { tier: "ultra", tierExpiresAt: new Date("2099-01-01") },
  });
  await prisma.$disconnect();
  log(`upgraded ${email} to ultra (dev-only direct write, no real purchase)`);
}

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

/**
 * Better Auth caches `{ session, user }` at sign-in (see
 * `src/lib/session-cache.ts`'s doc comment) and only refreshes it when the
 * user is mutated *through* Better Auth — a direct Prisma write like
 * `upgradeToUltra` never touches that cache, so the active session keeps
 * returning tier="free" until a fresh sign-in. Simplest fix from outside the
 * server process: clear cookies and log back in.
 */
async function reLogin(page: Page, context: BrowserContext) {
  await context.clearCookies();
  await context.addCookies([{ name: "locale", value: LOCALE, domain: "localhost", path: "/" }]);
  await page.goto(`${BASE_URL}/login`);
  await page.getByLabel(t("common.email")).fill(TEACHER_EMAIL);
  await page.getByRole("textbox", { name: t("common.password") }).fill(TEACHER_PASSWORD);
  await page.getByRole("button", { name: t("common.signIn"), exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15000 });
}

async function signUpAndVerify(page: Page) {
  log(`signing up ${TEACHER_EMAIL}`);
  await page.goto(`${BASE_URL}/signup`);
  await page.getByLabel(t("common.name")).fill(TEACHER_NAME);
  await page.getByLabel(t("common.email")).fill(TEACHER_EMAIL);
  await page.getByRole("textbox", { name: t("common.password") }).fill(TEACHER_PASSWORD);
  await page.getByRole("radio", { name: t("auth.signup.teacher") }).check();
  await page.getByRole("button", { name: t("common.signUp") }).click();
  await page.waitForURL(/\/verify-email/, { timeout: 15000 });

  const link = await waitForVerificationLink(TEACHER_EMAIL);
  log(`found verification link, visiting it`);
  await page.goto(link);
  await page.waitForURL((url) => !url.pathname.startsWith("/verify-email"), { timeout: 15000 });
}

async function createDemoCourse(page: Page) {
  log(`creating demo course "${COURSE_TITLE}"`);
  await page.goto(`${BASE_URL}/teach`);
  await shot(page, "getStarted", "teach-dashboard");

  await page.getByRole("button", { name: t("teach.createCourse.button") }).click();
  await shot(page, "getStarted", "create-course-dialog");

  await page.getByLabel(t("teach.fields.title")).fill(COURSE_TITLE);
  await page.getByLabel(t("teach.fields.slug")).fill(COURSE_SLUG);
  await page.getByLabel(t("teach.fields.excerpt")).fill(COURSE_EXCERPT);
  await shot(page, "getStarted", "create-course-basics");

  await page.getByRole("button", { name: t("teach.createCourse.submit"), exact: true }).click();
  await page.waitForURL(/\/teach\/courses\//, { timeout: 15000 });
  log(`course created at ${page.url()}`);
}

/** Runs `fn`; logs and continues on failure so one broken section doesn't lose earlier captures. */
async function section(name: string, fn: () => Promise<void>) {
  try {
    log(`--- section: ${name} ---`);
    await fn();
  } catch (err) {
    console.error(
      `[capture] section "${name}" FAILED, continuing:`,
      err instanceof Error ? err.message : err,
    );
  }
}

async function captureAuthoring(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await shot(page, "authoring", "course-content-panel");

  // A brand-new course has zero modules, so the trigger is the onboarding
  // empty-state's "Add your first module" CTA, not the (not-yet-rendered)
  // "Add module" ghost button that only appears once a module exists.
  await page.getByRole("button", { name: t("teach.onboarding.cta") }).click();
  await page.getByLabel(t("teach.fields.title")).fill("Getting started");
  await shot(page, "authoring", "add-module-dialog");
  // ModuleDialog's confirm button is "Save" (LessonDialog's is "Add" — different components).
  await page.getByRole("button", { name: t("common.save"), exact: true }).click();
  await page.waitForTimeout(800);

  await page
    .getByRole("button", { name: t("teach.lesson.add"), exact: true })
    .first()
    .click();
  await page.getByLabel(t("teach.fields.title")).fill("Welcome to the course");
  await shot(page, "authoring", "choose-lesson-type");
  // Each lesson-type card is role="radio" (a custom radio group), not a button.
  await page
    .getByRole("radio", { name: t("teach.lessonType.reading.label"), exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: t("teach.lesson.addSubmit"), exact: true }).click();
  await page.waitForTimeout(1000);

  // Open the reading lesson to capture the block editor toolbar. The lesson
  // row's edit link is icon-only (opacity:0 until the row is hovered) and
  // carries no accessible name — target it by href pattern instead, after
  // hovering the row (by its title text) to reveal it.
  await openLastLesson(page, "Welcome to the course");
  await shot(page, "authoring", "block-editor-toolbar");
}

/** `lessonType` is a lowercase key into `teach.lessonType.*.label` (e.g. "quiz", "assignment"). */
async function addLesson(page: Page, courseUrl: string, title: string, lessonType: string) {
  await page.goto(courseUrl);
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: t("teach.lesson.add"), exact: true })
    .first()
    .click();
  await page.getByLabel(t("teach.fields.title")).fill(title);
  await page
    .getByRole("radio", { name: t(`teach.lessonType.${lessonType}.label`), exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: t("teach.lesson.addSubmit"), exact: true }).click();
  await page.waitForTimeout(1000);
}

/**
 * Hovers the row with this exact lesson title, then opens it via its
 * (hover-revealed) edit link, scoped to that row specifically.
 *
 * Once help-demo-seed.ts adds more modules/lessons after the demo course's
 * original module, those seeded lessons sort later in the DOM — so grabbing
 * the *page-wide* last `a[href*="/teach/lessons/"]` (the original approach)
 * silently opens whichever lesson happens to render last, not this one. A
 * "div" containing both the title text and an edit link nested inside it
 * resolves, in DOM/document order, from outermost ancestor to innermost row
 * — `.last()` on that doubly-filtered locator is therefore the tightest
 * (correct) row, not an arbitrary one.
 */
async function openLastLesson(page: Page, title: string) {
  const row = page
    .locator("div")
    .filter({ has: page.getByText(title, { exact: true }) })
    .filter({ has: page.locator('a[href*="/teach/lessons/"]') })
    .last();
  await row.hover();
  await row.locator('a[href*="/teach/lessons/"]').click({ force: true });
  await page.waitForURL(/\/teach\/lessons\//, { timeout: 15000 });
}

/**
 * Creates the QUIZ-type lesson via the real UI. Split out from `captureQuiz`
 * so it can run BEFORE seedHelpDemoData — seedQuizContent looks this lesson
 * up by type and adds real questions to it, so `captureQuiz`'s own
 * screenshots (run after seeding) show a populated editor instead of "0 câu
 * hỏi" (0 questions).
 */
async function setupQuizLesson(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Check your understanding", "quiz");
}

/** Run after seedHelpDemoData so the quiz/bank screenshots show real seeded content. */
async function captureQuiz(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await openLastLesson(page, "Check your understanding");
  // The question list loads via a client-side fetch after mount (MUI
  // CircularProgress, implicit role="progressbar") — now that seeding adds 6
  // real questions here, that fetch takes longer than shot()'s flat 400ms
  // wait, so the plain screenshot below would otherwise land mid-spinner.
  await page
    .getByRole("progressbar")
    .waitFor({ state: "hidden", timeout: 10000 })
    .catch(() => {});
  await shot(page, "quiz", "quiz-lesson-editor");

  const addQuestion = page
    .getByRole("button", { name: t("teach.quiz.addQuestion"), exact: false })
    .first();
  if (await addQuestion.isVisible().catch(() => false)) {
    await addQuestion.click();
    await shot(page, "quiz", "question-type-picker");

    const typeSelect = page.getByLabel(t("teach.quiz.questionType"));
    if (await typeSelect.isVisible().catch(() => false)) {
      await typeSelect.click();
      await shot(page, "quiz", "question-type-menu", page.getByRole("listbox"));
      await page.keyboard.press("Escape");
    }
  }

  // Exam settings (time limit / random pool / shuffle) — only rendered for
  // non-video quiz lessons, which this one is.
  const examSettings = page.getByText(t("teach.quiz.exam.title"), { exact: true });
  if (await examSettings.isVisible().catch(() => false)) {
    await examSettings.scrollIntoViewIfNeeded();
    await shot(page, "quiz", "exam-settings", examSettings);
  }

  const fromBank = page.getByRole("button", { name: t("teach.quiz.fromBank.button") });
  if (await fromBank.isVisible().catch(() => false)) {
    await fromBank.click();
    await shot(page, "quiz", "bank-picker-dialog", page.getByRole("dialog"));
    await page.keyboard.press("Escape");
  }
}

/** Run after seedHelpDemoData so the bank list shows the 20 seeded questions, not an empty state. */
async function captureQuestionBank(page: Page) {
  await page.goto(`${BASE_URL}/teach/questions`);
  await shot(page, "quiz", "question-bank-list");

  const newQuestion = page.getByRole("button", { name: t("teach.bank.newQuestion") });
  await newQuestion.click();
  await shot(page, "quiz", "question-bank-editor", page.getByRole("dialog"));
  await page.keyboard.press("Escape");

  const importDocx = page.getByRole("button", { name: t("teach.bank.importDocx") });
  if (await importDocx.isVisible().catch(() => false)) {
    await shot(page, "quiz", "question-bank-import", importDocx);
  }
}

/**
 * Creates the ASSIGNMENT-type lesson via the real UI. Split out from
 * `captureGrading` so it can run BEFORE seedHelpDemoData — seedSubmissions
 * looks this lesson up by type and adds real submissions to it, so
 * `captureGrading`'s own submissions-list screenshot (run after seeding)
 * shows real rows instead of a loading skeleton.
 */
async function setupAssignmentLesson(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Practice assignment", "assignment");
}

/** Run after seedHelpDemoData so the submissions list shows real seeded rows. */
async function captureGrading(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await openLastLesson(page, "Practice assignment");
  await shot(page, "grading", "assignment-lesson-editor");

  const viewSubmissions = page.getByRole("link", { name: t("teach.assignment.viewSubmissions") });
  if (await viewSubmissions.isVisible().catch(() => false)) {
    await viewSubmissions.click();
    await page.waitForURL(/\/teach\/lessons\/.*\/submissions/, { timeout: 15000 });
    // ModernTable renders a skeleton (no distinguishing ARIA role) until its
    // client-side fetch resolves; the plain fetch has no artificial delay, so
    // a generous fixed wait clears it reliably without a role-based hook.
    await page.waitForTimeout(2000);
    await shot(page, "grading", "submissions-list");
  }
}

/** Run after seedHelpDemoData so real submission rows exist to click into and grade. */
async function captureGradingDetail(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await openLastLesson(page, "Practice assignment");
  const viewSubmissions = page.getByRole("link", { name: t("teach.assignment.viewSubmissions") });
  await viewSubmissions.click();
  await page.waitForURL(/\/teach\/lessons\/.*\/submissions/, { timeout: 15000 });

  const firstRow = page.getByRole("row").nth(1); // row 0 is the header
  await firstRow.click();
  await shot(page, "grading", "grade-submission-drawer");

  // page.goBack() would only return to the assignment lesson editor
  // (/teach/lessons/<id>), one step short of the course editor toolbar
  // (/teach/courses/<id>) where the Gradebook link actually lives —
  // navigate there directly instead of relying on history depth.
  await page.goto(courseUrl);
  const gradebookLink = page.getByRole("link", { name: t("teach.gradebook.link"), exact: true });
  await gradebookLink.click();
  await page.waitForURL(/\/gradebook/, { timeout: 15000 });
  await shot(page, "grading", "gradebook");
}

/** Escapes regex metacharacters so a translated UI string can be used as a literal alternative. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function captureClassroom(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: t("teach.classroom.title"), exact: true }).click();
  await shot(page, "classroom", "announcements-tab");

  const emailToggle = page.getByRole("checkbox", {
    name: t("teach.classroom.announcements.emailToggle"),
  });
  if (await emailToggle.isVisible().catch(() => false)) {
    await shot(page, "classroom", "announcement-composer", emailToggle);
  }

  // The drawer's tab strip is a ModernTabs (MUI ToggleButtonGroup), so each
  // "tab" is really role=button, not role=tab.
  await page
    .getByRole("button", { name: t("teach.classroom.coTeachers.title"), exact: true })
    .click();
  await shot(page, "classroom", "co-teachers-tab");

  const inviteButton = page.getByRole("button", { name: t("teach.classroom.coTeachers.invite") });
  if (await inviteButton.isVisible().catch(() => false)) {
    await shot(page, "classroom", "co-teacher-invite-form", inviteButton);
  }

  await page
    .getByRole("button", { name: t("teach.classroom.liveSessions.title"), exact: true })
    .click();
  await shot(page, "classroom", "live-sessions-tab");

  const scheduleButtonName = new RegExp(
    `${escapeRegExp(t("teach.classroom.liveSessions.add"))}|${escapeRegExp(t("teach.classroom.liveSessions.save"))}`,
  );
  const scheduleButton = page.getByRole("button", { name: scheduleButtonName });
  if (await scheduleButton.isVisible().catch(() => false)) {
    await shot(page, "classroom", "live-session-form", scheduleButton);
  }
}

async function captureCertificates(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: t("certs.sectionTitle"), exact: false }).click();
  await shot(page, "certificates", "certificate-settings-drawer");

  await page.getByText(t("certs.issued"), { exact: true }).scrollIntoViewIfNeeded();
  await shot(page, "certificates", "issued-certificates-list");

  const requestRevoke = page.getByRole("button", { name: t("certs.requestRevoke") }).first();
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

async function captureAppearance(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: t("teach.course.settings"), exact: true }).click();
  const appearanceHeading = page.getByText(t("teach.course.sectionAppearance"), { exact: true });
  await appearanceHeading.scrollIntoViewIfNeeded();
  await shot(page, "appearance", "accent-color-picker");

  // Close the drawer before opening the avatar menu.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  // The avatar's IconButton has no accessible name (only a MUI Tooltip title,
  // which isn't exposed as an ARIA name) — click the Avatar element itself;
  // the click bubbles up to the wrapping IconButton either way.
  await page.locator(".MuiAvatar-root").first().click();
  await shot(page, "appearance", "theme-skin-menu");
}

/** The course-background picker lives in the PLAYER (learner view), not the teach-side settings — CourseSettingsDialog.tsx, gated on the owner's customize_appearance tier. */
async function captureAppearanceBackground(page: Page, courseSlug: string) {
  await page.goto(`${BASE_URL}/courses/${courseSlug}/learn?preview=1`);
  await page.waitForTimeout(800);

  // The gear icon itself has no accessible name (Tooltip only, no aria-label)
  // — "last button with an svg on the page" is too fragile (many icon
  // buttons exist in the player header/nav). PlayerShell.tsx renders it as
  // the IconButton immediately following the Focus Mode button, which DOES
  // carry an aria-label — anchor off that instead.
  await page
    .getByRole("button", { name: t("courses.player.focusMode") })
    .locator("xpath=following-sibling::button[1]")
    .click();
  await shot(page, "appearance", "course-settings-dialog", page.getByRole("dialog"));

  const imageMode = page.getByRole("button", { name: t("courses.settings.bgImage"), exact: true });
  if (await imageMode.isVisible().catch(() => false)) {
    await imageMode.click();
    await shot(page, "appearance", "background-image-mode");
  }
}

async function captureBilling(page: Page) {
  await page.goto(`${BASE_URL}/pricing`);
  await shot(page, "billing", "pricing-page");

  await page.goto(`${BASE_URL}/upgrade?plan=premium`);
  await page.waitForTimeout(800);
  await shot(page, "billing", "upgrade-review");

  await page.goto(`${BASE_URL}/account/subscription`);
  await shot(page, "billing", "subscription-status");

  const transactionHistory = page.getByText(t("account.payment.historyTitle"), { exact: true });
  if (await transactionHistory.isVisible().catch(() => false)) {
    await transactionHistory.scrollIntoViewIfNeeded();
    await shot(page, "billing", "transaction-history");
  }
}

async function captureBackup(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: t("teach.backup.sectionTitle"), exact: false }).click();
  await shot(page, "backup", "backup-restore-drawer");

  const downloadButton = page.getByRole("button", { name: t("teach.backup.download") });
  if (await downloadButton.isVisible().catch(() => false)) {
    await shot(page, "backup", "download-button", downloadButton);
  }
}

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
  let certificateCode: string | undefined;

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
    // Scaffold the quiz + assignment lessons via the real UI — seedHelpDemoData
    // looks these up by type and needs them to already exist. Their POPULATED
    // screenshots are captured further below, after seeding.
    await section("quiz setup", () => setupQuizLesson(page, courseUrl));
    await section("grading setup", () => setupAssignmentLesson(page, courseUrl));

    await section("seed demo data", async () => {
      const adapter = new PrismaPg({ connectionString: readDbUrl() });
      const prisma = new PrismaClient({ adapter });
      // email re-scoped to composite tenant_email (P1a) — findFirstOrThrow by email.
      const teacher = await prisma.user.findFirstOrThrow({ where: { email: TEACHER_EMAIL } });
      const result = await seedHelpDemoData(prisma, {
        runId: RUN_ID,
        teacherId: teacher.id,
        teacherName: TEACHER_NAME,
        courseId,
      });
      certificateCode = result.certificateCode;
      await prisma.$disconnect();
    });

    await section("quiz", () => captureQuiz(page, courseUrl));
    await section("question bank", () => captureQuestionBank(page));
    await section("grading", () => captureGrading(page, courseUrl));
    await section("grading detail", () => captureGradingDetail(page, courseUrl));
    await section("classroom", () => captureClassroom(page, courseUrl));
    await section("certificates", () => captureCertificates(page, courseUrl));
    await section("certificate verify page", async () => {
      if (!certificateCode) throw new Error("certificateCode was not set by the seed step");
      await captureCertificateVerify(page, certificateCode);
    });
    await section("appearance", () => captureAppearance(page, courseUrl));
    await section("appearance background", () => captureAppearanceBackground(page, COURSE_SLUG));
    await section("billing", () => captureBilling(page));
    await section("backup", () => captureBackup(page, courseUrl));

    await writeManifests();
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

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
