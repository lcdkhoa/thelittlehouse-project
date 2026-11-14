import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { gotoAndConfirm } from "./measure";

/**
 * Cổng đo KHUNG LÀM VIỆC V2 (Task 12 — workspace-v2 phase 1).
 *
 * Đòi hỏi biến môi trường:
 *   TEACHER_EMAIL / TEACHER_PASSWORD
 *   STUDENT_EMAIL / STUDENT_PASSWORD
 *   ADMIN_EMAIL / ADMIN_PASSWORD (cho describe "khung quản trị")
 * Thiếu biến môi trường => THROW (test đỏ), tuyệt đối KHÔNG skip (D-393).
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Thiếu biến môi trường ${name}. BẮT BUỘC để kiểm chứng bất biến layout khung làm việc v2 (D-393).`,
    );
  }
  return value;
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const emailInput = page.getByRole("textbox", { name: "Email" });
  await emailInput.waitFor({ state: "visible" });
  await expect(emailInput).toBeEditable();
  await emailInput.fill(email);

  const passwordInput = page.getByRole("textbox", { name: /mật khẩu|password/i });
  await expect(passwordInput).toBeEditable();
  await passwordInput.fill(password);

  const submitButton = page.locator('button[type="submit"]');
  await expect(submitButton).toBeEnabled();
  await submitButton.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.waitForLoadState("networkidle");
}

async function measureFrameMetrics(page: Page, railTestId: string) {
  return page.evaluate((tid) => {
    const h1 = document.querySelector("main h1") as HTMLElement | null;
    const main = document.querySelector('main[data-app-page="list"]') as HTMLElement | null;
    const rail = document.querySelector(`[data-testid="${tid}"]`) as HTMLElement | null;
    if (!h1) throw new Error("Không tìm thấy main h1");
    if (!main) throw new Error('Không tìm thấy main[data-app-page="list"]');
    if (!rail) throw new Error(`Không tìm thấy [data-testid="${tid}"]`);

    const h1Rect = h1.getBoundingClientRect();
    const mainRect = main.getBoundingClientRect();
    const railRect = rail.getBoundingClientRect();

    const contentAreaLeft = railRect.right;
    const contentAreaRight = window.innerWidth;
    const contentAreaCenter = (contentAreaLeft + contentAreaRight) / 2;
    const mainCenter = (mainRect.left + mainRect.right) / 2;

    return {
      h1Left: Math.round(h1Rect.left),
      h1Top: Math.round(h1Rect.top),
      mainWidth: Math.round(mainRect.width),
      centerDiff: Math.round(Math.abs(mainCenter - contentAreaCenter)),
    };
  }, railTestId);
}

async function resolveFirstTeacherCourseHref(page: Page): Promise<string> {
  await gotoAndConfirm(page, "/teach/courses", /^\/teach\/courses/);
  const href = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('main a[href^="/teach/courses/"]'));
    for (const a of links) {
      const h = a.getAttribute("href");
      if (h && /^\/teach\/courses\/[^/?#]+$/.test(h)) {
        return h;
      }
    }
    return null;
  });
  if (!href) {
    throw new Error(
      'Không tìm thấy link soạn khoá học đầu tiên trong /teach/courses (main a[href^="/teach/courses/"])',
    );
  }
  return href;
}

async function resolveFirstTeacherLessonHref(page: Page): Promise<string> {
  await gotoAndConfirm(page, "/teach/courses", /^\/teach\/courses/);
  const courseHrefs = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('main a[href^="/teach/courses/"]'));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const a of links) {
      const h = a.getAttribute("href");
      if (h && /^\/teach\/courses\/[^/?#]+$/.test(h) && !seen.has(h)) {
        seen.add(h);
        out.push(h);
      }
    }
    return out;
  });
  if (courseHrefs.length === 0) {
    throw new Error(
      'Không tìm thấy link soạn khoá học nào trong /teach/courses (main a[href^="/teach/courses/"])',
    );
  }
  for (const courseHref of courseHrefs) {
    await gotoAndConfirm(page, courseHref, new RegExp(`^${courseHref.replace(/\//g, "\\/")}`));
    const href = await page.evaluate(() => {
      const a = document.querySelector('a[href^="/teach/lessons/"]');
      return a?.getAttribute("href") ?? null;
    });
    if (href) {
      return href;
    }
  }
  throw new Error(
    `Không tìm thấy link bài học nào trong ${courseHrefs.length} khoá học đã duyệt (a[href^="/teach/lessons/"])`,
  );
}

async function assertNoHorizontalOverflow390(page: Page, path: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAndConfirm(page, path, new RegExp(`^${path.replace(/\//g, "\\/")}`));
  const metrics = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="app-scroll"]') as HTMLElement | null;
    if (!el) throw new Error("Không tìm thấy [data-testid='app-scroll']");
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
  });
  console.log(`[đo] 390px ${path}`, metrics);
  expect(
    metrics.scrollWidth,
    `app-scroll tràn ngang tại ${path}: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

test.describe("khung làm việc v2", () => {
  let teacherContext: BrowserContext;
  let studentContext: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const teacherEmail = requireEnv("TEACHER_EMAIL");
    const teacherPassword = requireEnv("TEACHER_PASSWORD");
    const studentEmail = requireEnv("STUDENT_EMAIL");
    const studentPassword = requireEnv("STUDENT_PASSWORD");

    const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };

    teacherContext = await browser.newContext({ viewport });
    const tPage = await teacherContext.newPage();
    await login(tPage, teacherEmail, teacherPassword);
    await tPage.close();

    studentContext = await browser.newContext({ viewport });
    const sPage = await studentContext.newPage();
    await login(sPage, studentEmail, studentPassword);
    await sPage.close();
  });

  test.afterAll(async () => {
    await teacherContext?.close();
    await studentContext?.close();
  });

  test("1440px: rail mở 248px, thu gọn 72px, reload giữ 72px và SSR trả data-rail=collapsed", async ({
    baseURL,
  }) => {
    const page = await teacherContext.newPage();
    try {
      const origin = baseURL ?? "http://localhost:3000";
      await teacherContext.addCookies([{ name: "lh_rail", value: "expanded", url: origin }]);

      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoAndConfirm(page, "/teach/courses", /^\/teach\/courses/);
      const rail = page.locator('[data-testid="teach-rail"]:visible').first();
      await rail.waitFor({ state: "visible" });

      const expandedWidth = await rail.evaluate((el) =>
        Math.round(el.getBoundingClientRect().width),
      );
      console.log("[đo] rail mở", expandedWidth);
      expect(Math.abs(expandedWidth - 248)).toBeLessThanOrEqual(1);

      await page.getByRole("button", { name: "Thu gọn" }).click();
      await page
        .locator('[data-testid="teach-rail"][data-rail="collapsed"]:visible')
        .first()
        .waitFor({ state: "visible" });
      await expect
        .poll(() => rail.evaluate((el) => Math.round(el.getBoundingClientRect().width)), {
          timeout: 3000,
        })
        .toBeLessThanOrEqual(73);

      const collapsedWidth = await rail.evaluate((el) =>
        Math.round(el.getBoundingClientRect().width),
      );
      console.log("[đo] rail thu gọn", collapsedWidth);
      expect(Math.abs(collapsedWidth - 72)).toBeLessThanOrEqual(1);

      await page.reload({ waitUntil: "networkidle" });
      await rail.waitFor({ state: "visible" });
      await expect
        .poll(() => rail.evaluate((el) => Math.round(el.getBoundingClientRect().width)), {
          timeout: 3000,
        })
        .toBeLessThanOrEqual(73);
      const reloadedWidth = await rail.evaluate((el) =>
        Math.round(el.getBoundingClientRect().width),
      );
      console.log("[đo] rail sau reload", reloadedWidth);
      expect(Math.abs(reloadedWidth - 72)).toBeLessThanOrEqual(1);

      const res = await page.request.get("/teach/courses");
      const html = await res.text();
      expect(html).toContain('data-rail="collapsed"');
    } finally {
      const origin = baseURL ?? "http://localhost:3000";
      await teacherContext.addCookies([{ name: "lh_rail", value: "expanded", url: origin }]);
      await page.close();
    }
  });

  test("1440px: h1 thẳng hàng ±1px và main[data-app-page=list] <= 1440 căn giữa (giáo viên + học sinh)", async () => {
    const tPage = await teacherContext.newPage();
    try {
      await tPage.setViewportSize({ width: 1440, height: 900 });
      const firstCourseHref = await resolveFirstTeacherCourseHref(tPage);
      const teacherPaths = [
        "/teach/courses",
        "/teach",
        firstCourseHref,
        "/teach/classroom",
        "/teach/questions",
      ];
      const teacherResults = [];
      for (const p of teacherPaths) {
        await gotoAndConfirm(tPage, p, new RegExp(`^${p.replace(/\//g, "\\/")}`));
        await tPage.locator("main h1").waitFor({ state: "visible" });
        const m = await measureFrameMetrics(tPage, "teach-rail");
        console.log(`[đo] teacher ${p}`, m);
        expect(m.mainWidth).toBeLessThanOrEqual(1440);
        expect(m.centerDiff).toBeLessThanOrEqual(1);
        teacherResults.push(m);
      }
      for (const m of teacherResults.slice(1)) {
        expect(Math.abs(m.h1Left - teacherResults[0].h1Left)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.h1Top - teacherResults[0].h1Top)).toBeLessThanOrEqual(1);
      }
    } finally {
      await tPage.close();
    }

    const sPage = await studentContext.newPage();
    try {
      await sPage.setViewportSize({ width: 1440, height: 900 });
      const studentPaths = [
        "/my-learning/schedule",
        "/my-learning/notes",
        "/my-learning/certificates",
      ];
      const studentResults = [];
      for (const p of studentPaths) {
        await gotoAndConfirm(sPage, p, new RegExp(`^${p.replace(/\//g, "\\/")}`));
        await sPage.locator("main h1").waitFor({ state: "visible" });
        const m = await measureFrameMetrics(sPage, "learn-rail");
        console.log(`[đo] student ${p}`, m);
        expect(m.mainWidth).toBeLessThanOrEqual(1440);
        expect(m.centerDiff).toBeLessThanOrEqual(1);
        studentResults.push(m);
      }
      for (const m of studentResults.slice(1)) {
        expect(Math.abs(m.h1Left - studentResults[0].h1Left)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.h1Top - studentResults[0].h1Top)).toBeLessThanOrEqual(1);
      }
    } finally {
      await sPage.close();
    }
  });

  test("390px: app-scroll không cuộn ngang ở /teach, /teach/courses, trang soạn khoá, /my-learning", async () => {
    const tPage = await teacherContext.newPage();
    try {
      const firstCourseHref = await resolveFirstTeacherCourseHref(tPage);
      await assertNoHorizontalOverflow390(tPage, "/teach");
      await assertNoHorizontalOverflow390(tPage, "/teach/courses");
      await assertNoHorizontalOverflow390(tPage, firstCourseHref);
    } finally {
      await tPage.close();
    }

    const sPage = await studentContext.newPage();
    try {
      await assertNoHorizontalOverflow390(sPage, "/my-learning");
    } finally {
      await sPage.close();
    }
  });

  test("1440px bàn soạn bài: rail thu gọn (không ghi cookie), giấy 960±1, Cấu hình 780±1, ẩn mục lục vẫn 960±1", async ({
    baseURL,
  }) => {
    const page = await teacherContext.newPage();
    const origin = baseURL ?? "http://localhost:3000";
    try {
      await teacherContext.addCookies([{ name: "lh_rail", value: "expanded", url: origin }]);
      await page.setViewportSize({ width: 1440, height: 900 });

      const lessonHref = await resolveFirstTeacherLessonHref(page);
      await gotoAndConfirm(page, lessonHref, /^\/teach\/lessons\//);

      const rail = page.locator('[data-testid="teach-rail"]:visible').first();
      await rail.waitFor({ state: "visible" });
      await expect(rail).toHaveAttribute("data-rail", "collapsed");

      const paper = page.locator('[data-testid="lesson-paper"]');
      await paper.waitFor({ state: "visible" });
      const paperWidth = await paper.evaluate((el) => Math.round(el.getBoundingClientRect().width));
      console.log("[đo] lesson-paper", paperWidth);
      expect(Math.abs(paperWidth - 960)).toBeLessThanOrEqual(1);

      const configBtn = page.locator('button[aria-haspopup="dialog"]:visible').first();
      await configBtn.click();
      const dialog = page.locator('[role="dialog"]').first();
      await dialog.waitFor({ state: "visible" });
      const dialogWidth = await dialog.evaluate((el) =>
        Math.round(el.getBoundingClientRect().width),
      );
      console.log("[đo] lesson-config-dialog", dialogWidth);
      expect(Math.abs(dialogWidth - 780)).toBeLessThanOrEqual(1);

      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      const toggleOutlineBtn = page
        .getByRole("button", { name: /mục lục|outline/i })
        .locator("visible=true")
        .first();
      await toggleOutlineBtn.click();
      const paperWidthAfterToggle = await paper.evaluate((el) =>
        Math.round(el.getBoundingClientRect().width),
      );
      console.log("[đo] lesson-paper sau ẩn mục lục", paperWidthAfterToggle);
      expect(Math.abs(paperWidthAfterToggle - 960)).toBeLessThanOrEqual(1);

      await gotoAndConfirm(page, "/teach/courses", /^\/teach\/courses/);
      await rail.waitFor({ state: "visible" });
      await expect(rail).toHaveAttribute("data-rail", "expanded");
    } finally {
      await teacherContext.addCookies([{ name: "lh_rail", value: "expanded", url: origin }]);
      await page.close();
    }
  });

  test("390px: app-scroll không cuộn ngang ở trang soạn bài", async () => {
    const page = await teacherContext.newPage();
    try {
      const lessonHref = await resolveFirstTeacherLessonHref(page);
      await assertNoHorizontalOverflow390(page, lessonHref);
    } finally {
      await page.close();
    }
  });

  test("390px bàn chấm: không cuộn ngang và có main[data-app-page=workbench]", async () => {
    const page = await teacherContext.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndConfirm(page, "/teach", /^\/teach/);
      const gradingHref = await page.evaluate(() => {
        const a = document.querySelector('a[href^="/teach/grading/"]');
        return a?.getAttribute("href") ?? null;
      });
      if (!gradingHref) {
        test.info().annotations.push({
          type: "skip-reason",
          description: "giáo viên test không có bài chờ chấm",
        });
        return;
      }
      await assertNoHorizontalOverflow390(page, gradingHref);
      await expect(page.locator('main[data-app-page="workbench"]')).toBeVisible();
    } finally {
      await page.close();
    }
  });
});

test.describe("nút đăng nhập (ẩn danh)", () => {
  test("1440px chưa đăng nhập: nút Đăng nhập và ô VI/EN thẳng hàng top/bottom ±1px", async ({
    browser,
  }) => {
    const anonContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await anonContext.newPage();
    try {
      await gotoAndConfirm(page, "/courses", /^\/courses/);
      const loginBtn = page.locator('header a[href="/login"]').first();
      const langGroup = page.locator('header [role="group"]').first();
      await loginBtn.waitFor({ state: "visible" });
      await langGroup.waitFor({ state: "visible" });

      const loginRect = await loginBtn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      const langRect = await langGroup.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      console.log("[đo] header anon login vs lang", { loginRect, langRect });

      expect(Math.abs(loginRect.top - langRect.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(loginRect.bottom - langRect.bottom)).toBeLessThanOrEqual(1);
    } finally {
      await anonContext.close();
    }
  });
});

test.describe("khung quản trị", () => {
  let adminContext: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const adminEmail = requireEnv("ADMIN_EMAIL");
    const adminPassword = requireEnv("ADMIN_PASSWORD");
    const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };

    adminContext = await browser.newContext({ viewport });
    const aPage = await adminContext.newPage();
    await login(aPage, adminEmail, adminPassword);
    await aPage.close();
  });

  test.afterAll(async () => {
    await adminContext?.close();
  });

  test("1440px: h1 thẳng hàng ±1px và main[data-app-page=list] <= 1440 căn giữa (admin)", async () => {
    const page = await adminContext.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      const adminPaths = ["/admin/users", "/admin/orders", "/admin/audits"];
      const results = [];
      for (const p of adminPaths) {
        await gotoAndConfirm(page, p, new RegExp(`^${p.replace(/\//g, "\\/")}`));
        await page.locator("main h1").waitFor({ state: "visible" });
        const m = await measureFrameMetrics(page, "admin-rail");
        console.log(`[đo] admin ${p}`, m);
        expect(m.mainWidth).toBeLessThanOrEqual(1440);
        expect(m.centerDiff).toBeLessThanOrEqual(1);
        results.push(m);
      }
      for (const m of results.slice(1)) {
        expect(Math.abs(m.h1Left - results[0].h1Left)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.h1Top - results[0].h1Top)).toBeLessThanOrEqual(1);
      }
    } finally {
      await page.close();
    }
  });

  test("390px: app-scroll không cuộn ngang ở /admin/users", async () => {
    const page = await adminContext.newPage();
    try {
      await assertNoHorizontalOverflow390(page, "/admin/users");
    } finally {
      await page.close();
    }
  });
});
