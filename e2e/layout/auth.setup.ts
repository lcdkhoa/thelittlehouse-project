import { mkdirSync } from "node:fs";
import { test as setup } from "@playwright/test";
import { loginStudent } from "./measure";

/**
 * Đăng nhập MỘT LẦN cho mỗi vai (teacher / student / admin) cho toàn bộ suite layout.
 *
 * Better Auth giới hạn `/sign-in/email` tối đa 5 lần / 60 giây (`src/lib/auth-server.ts:235`).
 * Lưu `storageState` vào `e2e/.auth/<role>.json` giúp mọi spec layout dùng lại cookie
 * phiên mà không chạm ngưỡng rate-limit (chỉ 3 lần đăng nhập cho cả lượt chạy).
 */
const AUTH_DIR = "e2e/.auth";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Thiếu biến môi trường ${name}. BẮT BUỘC để đăng nhập khi chạy cổng bất biến layout (D-393).`,
    );
  }
  return value;
}

async function saveRoleAuth(
  browser: Parameters<Parameters<typeof setup>[1]>[0]["browser"],
  role: "teacher" | "student" | "admin",
  emailEnv: string,
  passwordEnv: string,
) {
  const email = requireEnv(emailEnv);
  const password = requireEnv(passwordEnv);
  mkdirSync(AUTH_DIR, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await loginStudent(page, email, password);
    await context.storageState({ path: `${AUTH_DIR}/${role}.json` });
  } finally {
    await context.close();
  }
}

setup("authenticate teacher", async ({ browser }) => {
  await saveRoleAuth(browser, "teacher", "TEACHER_EMAIL", "TEACHER_PASSWORD");
});

setup("authenticate student", async ({ browser }) => {
  await saveRoleAuth(browser, "student", "STUDENT_EMAIL", "STUDENT_PASSWORD");
});

setup("authenticate admin", async ({ browser }) => {
  await saveRoleAuth(browser, "admin", "ADMIN_EMAIL", "ADMIN_PASSWORD");
});
