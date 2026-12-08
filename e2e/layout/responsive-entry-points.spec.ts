import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { gotoAndConfirm, loginStudent } from "./measure";

/**
 * Cổng đo HIỂN THỊ LỐI VÀO RESPONSIVE (390×844 vs 1440×900) trên trình duyệt thật (D-393).
 *
 * Quyết định của owner ngày 2026-12-08 (nâng cấp vitest 5 / jsdom 31):
 *   jsdom 31 khoá kích thước cửa sổ tại 1024×768 và bắt đầu đánh giá `@media`,
 *   nên unit test jsdom không còn chứng minh được nút/vùng chỉ-mobile có thật sự
 *   hiện trên điện thoại hay ẩn trên desktop (và ngược lại). Các unit test giữ
 *   `{ hidden: true }` để kiểm chứng hành vi và tên khả truy cập; phần hiển thị
 *   theo breakpoint chuyển về cổng trình duyệt thật này (`npm run test:layout`).
 *
 * Đòi hỏi biến môi trường:
 *   TEACHER_EMAIL / TEACHER_PASSWORD
 *   STUDENT_EMAIL / STUDENT_PASSWORD
 *   ADMIN_EMAIL / ADMIN_PASSWORD
 * Thiếu biến môi trường => THROW (test đỏ), tuyệt đối KHÔNG skip (D-393).
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Thiếu biến môi trường ${name}. BẮT BUỘC để kiểm chứng hiển thị responsive trên trình duyệt thật (D-393).`,
    );
  }
  return value;
}

async function login(page: Page, email: string, password: string) {
  await loginStudent(page, email, password);
}

async function logBox(label: string, locator: Locator) {
  const box = await locator.boundingBox();
  console.log(`[đo] ${label}`, box);
  return box;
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

test.describe("lối vào công khai (ẩn danh)", () => {
  test("1. global header (/courses): Mở menu hiện ở 390 + mở drawer, ẩn ở 1440; Khám phá ngược lại", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await gotoAndConfirm(page, "/courses", /^\/courses/);
      const mobileMenuBtn = page.getByRole("button", { name: /mở menu|open menu/i });
      const desktopExploreBtn = page.getByRole("button", { name: /khám phá|explore/i });

      await expect(mobileMenuBtn).toBeVisible();
      await logBox("header 390 mobileMenuBtn", mobileMenuBtn);
      // HeaderExploreMenu.tsx:63 dùng display: { xs: "none", md: "block" } (ẩn bằng CSS).
      await expect(desktopExploreBtn).toHaveCount(1);
      await expect(desktopExploreBtn).toBeHidden();

      await mobileMenuBtn.click();
      const drawer = page.getByRole("presentation");
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole("link", { name: /tiểu học|primary/i })).toBeVisible();

      await page.keyboard.press("Escape");
      // MUI Drawer unmount nội dung khi đóng (không giữ trong DOM).
      await expect(drawer).toHaveCount(0);

      await page.setViewportSize({ width: 1440, height: 900 });
      // HeaderMobileNav.tsx:44 dùng display: { xs: "inline-flex", md: "none" } (ẩn bằng CSS).
      await expect(mobileMenuBtn).toHaveCount(1);
      await expect(mobileMenuBtn).toBeHidden();
      await expect(desktopExploreBtn).toBeVisible();
      await logBox("header 1440 desktopExploreBtn", desktopExploreBtn);
    } finally {
      await context.close();
    }
  });

  test("2. /help: nút mở mục lục hiện ở 390 + ẩn ở 1440; thanh nav desktop ngược lại", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await gotoAndConfirm(page, "/help", /^\/help/);
      const mobileTrigger = page.getByRole("button", {
        name: /danh mục hướng dẫn|guide sections/i,
      });
      const desktopNav = page.getByRole("navigation", {
        name: /danh mục hướng dẫn|guide sections/i,
      });

      await expect(mobileTrigger).toBeVisible();
      await logBox("help 390 mobileTrigger", mobileTrigger);
      // HelpSidebarNav.tsx:32 dùng display: { xs: "none", md: "block" } (ẩn bằng CSS).
      await expect(desktopNav).toHaveCount(1);
      await expect(desktopNav).toBeHidden();

      await page.setViewportSize({ width: 1440, height: 900 });
      // HelpMobileNav.tsx:32 dùng display: { xs: "block", md: "none" } (ẩn bằng CSS).
      await expect(mobileTrigger).toHaveCount(1);
      await expect(mobileTrigger).toBeHidden();
      await expect(desktopNav).toBeVisible();
      await logBox("help 1440 desktopNav", desktopNav);
    } finally {
      await context.close();
    }
  });

  test("3. /pricing: bộ chọn so sánh 2 gói hiện ở 390 + ẩn ở 1440; cột gói cao nhất bảng rộng ngược lại", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await gotoAndConfirm(page, "/pricing", /^\/pricing/);
      const compareGroup = page.getByRole("group", {
        name: /so sánh hai gói|compare two plans/i,
      });
      // PricingTable.tsx:113-118 defaultPair chọn 2 gói rank thấp nhất; cột cuối
      // (`thead th[data-plan]`) là gói cao nhất (Ultra), bị ẩn dưới 720px bằng
      // CSS `& [data-plan="<id>"] { display: none }` (PricingTable.tsx:661-664).
      const lastPlanHeader = page.locator("thead th[data-plan]").last();

      await expect(compareGroup).toBeVisible();
      await logBox("pricing 390 compareGroup", compareGroup);
      await expect(lastPlanHeader).toHaveCount(1);
      await expect(lastPlanHeader).toBeHidden();

      await page.setViewportSize({ width: 1440, height: 900 });
      // PricingTable.tsx:618 dùng [theme.breakpoints.up(720)]: { display: "none" } (ẩn bằng CSS).
      await expect(compareGroup).toHaveCount(1);
      await expect(compareGroup).toBeHidden();
      await expect(lastPlanHeader).toBeVisible();
      await logBox("pricing 1440 lastPlanHeader", lastPlanHeader);
    } finally {
      await context.close();
    }
  });
});

test.describe("lối vào khung giáo viên & soạn bài", () => {
  let teacherContext: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = requireEnv("TEACHER_EMAIL");
    const password = requireEnv("TEACHER_PASSWORD");
    const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };
    teacherContext = await browser.newContext({ viewport });
    const page = await teacherContext.newPage();
    await login(page, email, password);
    await page.close();
  });

  test.afterAll(async () => {
    await teacherContext?.close();
  });

  test("4. TeachShell (/teach): shell-topbar-mobile hiện ở 390 + mở drawer, ẩn ở 1440; teach-rail ngược lại", async () => {
    const page = await teacherContext.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndConfirm(page, "/teach", /^\/teach/);

      const mobileTopbar = page.getByTestId("shell-topbar-mobile");
      const desktopRail = page.getByTestId("teach-rail");

      await expect(mobileTopbar).toBeVisible();
      await logBox("teach 390 mobileTopbar", mobileTopbar);
      // TeachShell.tsx:125 dùng display: { xs: "none", md: "flex" } (ẩn bằng CSS).
      await expect(desktopRail).toHaveCount(1);
      await expect(desktopRail).toBeHidden();

      await mobileTopbar.getByRole("button", { name: /mở menu|open menu/i }).click();
      const drawer = page.getByTestId("teach-rail-drawer");
      await expect(drawer).toBeVisible();
      await page.keyboard.press("Escape");
      // MUI Drawer unmount nội dung khi đóng.
      await expect(drawer).toHaveCount(0);

      await page.setViewportSize({ width: 1440, height: 900 });
      // ShellTopbar.tsx:49 dùng display: { xs: "flex", md: "none" } (ẩn bằng CSS).
      await expect(mobileTopbar).toHaveCount(1);
      await expect(mobileTopbar).toBeHidden();
      await expect(desktopRail).toBeVisible();
      await logBox("teach 1440 desktopRail", desktopRail);
    } finally {
      await page.close();
    }
  });

  test("7. LessonEditor (chỉ đọc): nút mục lục lg (aria-pressed) hiện ở 1440 + ẩn ở 390; nút mobile ngược lại", async () => {
    const page = await teacherContext.newPage();
    try {
      const lessonHref = await resolveFirstTeacherLessonHref(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoAndConfirm(page, lessonHref, new RegExp(`^${lessonHref.replace(/\//g, "\\/")}`));

      // Chỉ đọc — tuyệt đối không gõ vào trình soạn thảo (autosave ghi DB thật).
      const desktopOutlineBtn = page
        .locator(
          'button[aria-pressed][aria-label*="mục lục" i], button[aria-pressed][aria-label*="outline" i]',
        )
        .first();
      const mobileOutlineBtn = page
        .locator(
          'button:not([aria-pressed])[aria-label*="mục lục" i], button:not([aria-pressed])[aria-label*="outline" i]',
        )
        .first();

      await expect(desktopOutlineBtn).toBeVisible();
      await logBox("lesson-editor 1440 desktopOutlineBtn", desktopOutlineBtn);
      // LessonEditor.tsx:2100 dùng display: { xs: "inline-flex", lg: "none" } (ẩn bằng CSS).
      await expect(mobileOutlineBtn).toHaveCount(1);
      await expect(mobileOutlineBtn).toBeHidden();

      await page.setViewportSize({ width: 390, height: 844 });
      // LessonEditor.tsx:2087 dùng display: { xs: "none", lg: "inline-flex" } (ẩn bằng CSS).
      await expect(desktopOutlineBtn).toHaveCount(1);
      await expect(desktopOutlineBtn).toBeHidden();
      await expect(mobileOutlineBtn).toBeVisible();
      await logBox("lesson-editor 390 mobileOutlineBtn", mobileOutlineBtn);
    } finally {
      await page.close();
    }
  });
});

test.describe("lối vào khung quản trị", () => {
  let adminContext: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = requireEnv("ADMIN_EMAIL");
    const password = requireEnv("ADMIN_PASSWORD");
    const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };
    adminContext = await browser.newContext({ viewport });
    const page = await adminContext.newPage();
    await login(page, email, password);
    await page.close();
  });

  test.afterAll(async () => {
    await adminContext?.close();
  });

  test("5. AdminShell (/admin/users): shell-topbar-mobile hiện ở 390 + mở drawer, ẩn ở 1440; admin-rail ngược lại", async () => {
    const page = await adminContext.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndConfirm(page, "/admin/users", /^\/admin\/users/);

      const mobileTopbar = page.getByTestId("shell-topbar-mobile");
      const desktopRail = page.getByTestId("admin-rail");

      await expect(mobileTopbar).toBeVisible();
      await logBox("admin 390 mobileTopbar", mobileTopbar);
      // AdminShell.tsx:123 dùng display: { xs: "none", md: "flex" } (ẩn bằng CSS).
      await expect(desktopRail).toHaveCount(1);
      await expect(desktopRail).toBeHidden();

      await mobileTopbar.getByRole("button", { name: /mở menu|open menu/i }).click();
      const drawer = page.getByTestId("admin-rail-drawer");
      await expect(drawer).toBeVisible();
      await page.keyboard.press("Escape");
      // MUI Drawer unmount nội dung khi đóng.
      await expect(drawer).toHaveCount(0);

      await page.setViewportSize({ width: 1440, height: 900 });
      // ShellTopbar.tsx:49 dùng display: { xs: "flex", md: "none" } (ẩn bằng CSS).
      await expect(mobileTopbar).toHaveCount(1);
      await expect(mobileTopbar).toBeHidden();
      await expect(desktopRail).toBeVisible();
      await logBox("admin 1440 desktopRail", desktopRail);
    } finally {
      await page.close();
    }
  });
});

test.describe("lối vào khung học sinh", () => {
  let studentContext: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = requireEnv("STUDENT_EMAIL");
    const password = requireEnv("STUDENT_PASSWORD");
    const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };
    studentContext = await browser.newContext({ viewport });
    const page = await studentContext.newPage();
    await login(page, email, password);
    await page.close();
  });

  test.afterAll(async () => {
    await studentContext?.close();
  });

  test("6. LearnShell (/my-learning): shell-topbar-mobile hiện ở 390 + ẩn ở 1440; learn-rail ngược lại", async () => {
    const page = await studentContext.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndConfirm(page, "/my-learning", /^\/my-learning/);

      const mobileTopbar = page.getByTestId("shell-topbar-mobile");
      const desktopRail = page.getByTestId("learn-rail");

      await expect(mobileTopbar).toBeVisible();
      await logBox("learn 390 mobileTopbar", mobileTopbar);
      // LearnShell.tsx:213 dùng display: { xs: "none", md: "flex" } (ẩn bằng CSS).
      await expect(desktopRail).toHaveCount(1);
      await expect(desktopRail).toBeHidden();

      await page.setViewportSize({ width: 1440, height: 900 });
      // ShellTopbar.tsx:49 dùng display: { xs: "flex", md: "none" } (ẩn bằng CSS).
      await expect(mobileTopbar).toHaveCount(1);
      await expect(mobileTopbar).toBeHidden();
      await expect(desktopRail).toBeVisible();
      await logBox("learn 1440 desktopRail", desktopRail);
    } finally {
      await page.close();
    }
  });
});
