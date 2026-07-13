/**
 * One-off screenshot capture pipeline for the /help teacher guide (Plan 3 of the
 * 2026-07-13 help-guide MDX redesign). NOT part of the e2e/CI suite — run manually
 * with `npx tsx scripts/capture-help-screenshots.ts` against a local dev server.
 *
 * What it does:
 * 1. Signs up one throwaway teacher account through the real /signup UI.
 * 2. Reads the verification link from the dev server's console-provider log
 *    (.next/dev/logs/next-development.log) instead of a real inbox.
 * 3. Visits the link (autoSignInAfterVerification=true creates a session).
 * 4. Sets that one account's tier to "ultra" directly via Prisma so every
 *    gated screen renders unlocked, not an upsell card — this is dev-only
 *    seed data, not a simulated purchase.
 * 5. Builds one demo course with enough real content to screenshot the
 *    authoring/quiz/grading/classroom/certificates/appearance/backup flows.
 * 6. Screenshots each reachable UI state into public/images/help/<group>/<id>.png.
 *
 * Known gaps (left as the dashed placeholder in the MDX, not captured here):
 * a completed VietQR payment (needs the bank webhook / manual admin confirm),
 * MoMo/VNPay (hidden pending business registration), a second account
 * accepting a co-teacher invite, an admin approving/rejecting a certificate
 * revocation request, and a restored-backup diff (would require deleting
 * content first, too destructive for a demo course we keep around).
 */
import fs from "fs";
import path from "path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL ?? "http://localhost:3001";
// The dev server (`next dev`) writes structured JSON lines to
// `.next/dev/logs/next-development.log`; a production server (`next start`,
// used here so screenshots don't carry the dev-mode "Issues" badge) has no
// such file — point this at wherever that process's stdout was redirected.
const SERVER_LOG = process.env.HELP_SCREENSHOT_LOG_PATH
  ?? path.join(process.cwd(), ".next/dev/logs/next-development.log");
const OUT_DIR = path.join(process.cwd(), "public/images/help");

const RUN_ID = Date.now();
const TEACHER_EMAIL = `help-guide-demo+${RUN_ID}@littlehouse.local`;
const TEACHER_PASSWORD = "HelpGuideDemo!2026";
const TEACHER_NAME = "Help Guide Demo";
const COURSE_TITLE = "Help Guide Demo Course";
const COURSE_SLUG = `help-guide-demo-${RUN_ID}`;
const COURSE_EXCERPT = "Demo course used only to capture real screenshots for the /help guide.";

function log(msg: string) {
  console.log(`[capture] ${msg}`);
}

async function shot(page: Page, group: string, id: string) {
  const dir = path.join(OUT_DIR, group);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.png`);
  // Let MUI's label-float / dialog-entrance CSS transitions finish so the
  // capture doesn't land mid-animation (floating labels overlapping values).
  await page.waitForTimeout(400);
  await page.screenshot({ path: file });
  log(`captured ${group}/${id}.png`);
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
  await prisma.user.update({
    where: { email },
    data: { tier: "ultra", tierExpiresAt: new Date("2099-01-01") },
  });
  await prisma.$disconnect();
  log(`upgraded ${email} to ultra (dev-only direct write, no real purchase)`);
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
  await context.addCookies([{ name: "locale", value: "en", domain: "localhost", path: "/" }]);
  await page.goto(`${BASE_URL}/login`);
  await page.getByLabel("Email").fill(TEACHER_EMAIL);
  await page.getByRole("textbox", { name: "Password" }).fill(TEACHER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15000 });
}

async function signUpAndVerify(page: Page) {
  log(`signing up ${TEACHER_EMAIL}`);
  await page.goto(`${BASE_URL}/signup`);
  await page.getByLabel("Full name").fill(TEACHER_NAME);
  await page.getByLabel("Email").fill(TEACHER_EMAIL);
  await page.getByRole("textbox", { name: "Password" }).fill(TEACHER_PASSWORD);
  await page.getByRole("radio", { name: "Teacher" }).check();
  await page.getByRole("button", { name: "Sign up" }).click();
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

  await page.getByRole("button", { name: "Create course" }).click();
  await shot(page, "getStarted", "create-course-dialog");

  await page.getByLabel("Title").fill(COURSE_TITLE);
  await page.getByLabel("Slug").fill(COURSE_SLUG);
  await page.getByLabel("Short description").fill(COURSE_EXCERPT);
  await shot(page, "getStarted", "create-course-basics");

  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.waitForURL(/\/teach\/courses\//, { timeout: 15000 });
  log(`course created at ${page.url()}`);
}

/** Runs `fn`; logs and continues on failure so one broken section doesn't lose earlier captures. */
async function section(name: string, fn: () => Promise<void>) {
  try {
    log(`--- section: ${name} ---`);
    await fn();
  } catch (err) {
    console.error(`[capture] section "${name}" FAILED, continuing:`, err instanceof Error ? err.message : err);
  }
}

async function captureAuthoring(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await shot(page, "authoring", "course-content-panel");

  // A brand-new course has zero modules, so the trigger is the onboarding
  // empty-state's "Add your first module" CTA, not the (not-yet-rendered)
  // "Add module" ghost button that only appears once a module exists.
  await page.getByRole("button", { name: "Add your first module" }).click();
  await page.getByLabel("Title").fill("Getting started");
  await shot(page, "authoring", "add-module-dialog");
  // ModuleDialog's confirm button is "Save" (LessonDialog's is "Add" — different components).
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(800);

  await page.getByRole("button", { name: "Add lesson", exact: true }).first().click();
  await page.getByLabel("Title").fill("Welcome to the course");
  await shot(page, "authoring", "choose-lesson-type");
  // Each lesson-type card is role="radio" (a custom radio group), not a button.
  await page.getByRole("radio", { name: "Reading", exact: false }).first().click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForTimeout(1000);

  // Open the reading lesson to capture the block editor toolbar. The lesson
  // row's edit link is icon-only (opacity:0 until the row is hovered) and
  // carries no accessible name — target it by href pattern instead, after
  // hovering the row (by its title text) to reveal it.
  await openLastLesson(page, "Welcome to the course");
  await shot(page, "authoring", "block-editor-toolbar");
}

async function addLesson(page: Page, courseUrl: string, title: string, type: string) {
  await page.goto(courseUrl);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Add lesson", exact: true }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("radio", { name: type, exact: false }).first().click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForTimeout(1000);
}

/** Hovers the row with this exact lesson title, then opens it via its (hover-revealed) edit link. */
async function openLastLesson(page: Page, title: string) {
  // The title also appears in the read-only "Course outline" summary panel,
  // so this matches twice — the tree row (the one we want to hover) is first.
  await page.getByText(title, { exact: true }).first().hover();
  await page.locator('a[href*="/teach/lessons/"]').last().click({ force: true });
  await page.waitForURL(/\/teach\/lessons\//, { timeout: 15000 });
}

async function captureQuiz(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Check your understanding", "Quiz");
  await page.goto(courseUrl);
  await openLastLesson(page, "Check your understanding");
  await shot(page, "quiz", "quiz-lesson-editor");

  const addQuestion = page.getByRole("button", { name: "Add question", exact: false }).first();
  if (await addQuestion.isVisible().catch(() => false)) {
    await addQuestion.click();
    await shot(page, "quiz", "question-type-picker");
  }
}

async function captureGrading(page: Page, courseUrl: string) {
  await addLesson(page, courseUrl, "Practice assignment", "Assignment");
  await page.goto(courseUrl);
  await openLastLesson(page, "Practice assignment");
  await shot(page, "grading", "assignment-lesson-editor");
}

async function captureClassroom(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Classroom", exact: true }).click();
  await shot(page, "classroom", "announcements-tab");

  // The drawer's tab strip is a ModernTabs (MUI ToggleButtonGroup), so each
  // "tab" is really role=button, not role=tab.
  await page.getByRole("button", { name: "Co-teachers", exact: true }).click();
  await shot(page, "classroom", "co-teachers-tab");

  await page.getByRole("button", { name: "Live sessions", exact: true }).click();
  await shot(page, "classroom", "live-sessions-tab");
}

async function captureCertificates(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Completion certificate", exact: false }).click();
  await shot(page, "certificates", "certificate-settings-drawer");
}

async function captureAppearance(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const appearanceHeading = page.getByText("Course appearance", { exact: true });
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

async function captureBilling(page: Page) {
  await page.goto(`${BASE_URL}/pricing`);
  await shot(page, "billing", "pricing-page");

  await page.goto(`${BASE_URL}/upgrade?plan=premium`);
  await page.waitForTimeout(800);
  await shot(page, "billing", "upgrade-review");
}

async function captureBackup(page: Page, courseUrl: string) {
  await page.goto(courseUrl);
  await page.getByRole("button", { name: "Backup & Restore", exact: false }).click();
  await shot(page, "backup", "backup-restore-drawer");
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await context.addCookies([
    { name: "locale", value: "en", domain: "localhost", path: "/" },
  ]);
  const page = await context.newPage();

  try {
    await signUpAndVerify(page);
    await upgradeToUltra(TEACHER_EMAIL);
    // A page reload is NOT enough — Better Auth's session cache only refreshes
    // on a fresh sign-in (see reLogin's doc comment).
    await reLogin(page, context);
    await createDemoCourse(page);
    const courseUrl = page.url();
    log(`teacher account: ${TEACHER_EMAIL}`);
    log(`course URL: ${courseUrl}`);

    await section("authoring", () => captureAuthoring(page, courseUrl));
    await section("quiz", () => captureQuiz(page, courseUrl));
    await section("grading", () => captureGrading(page, courseUrl));
    await section("classroom", () => captureClassroom(page, courseUrl));
    await section("certificates", () => captureCertificates(page, courseUrl));
    await section("appearance", () => captureAppearance(page, courseUrl));
    await section("billing", () => captureBilling(page));
    await section("backup", () => captureBackup(page, courseUrl));

    log("pipeline complete");
  } finally {
    await context.storageState({ path: path.join(process.cwd(), "tmp-help-screenshot-state.json") });
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
