/**
 * Nhắc chạy cổng bất biến layout khi ai đó đụng vào một file CHỊU LỰC (D-393).
 *
 * Vì sao cần: lớp lỗi này **không có** cổng tự động nào bắt được trước khi
 * deploy. vitest chạy trên jsdom, mà jsdom trả 0 cho mọi số đo layout — câu hỏi
 * quyết định ("phần tử nào THẬT SỰ cuộn?") không hỏi được ở đó. D-392 là bằng
 * chứng: 8240 test xanh trong khi trình phát hỏng hoàn toàn trên production.
 *
 * Gắn làm `Stop` hook của Claude Code. Nó **CẢNH BÁO, không chặn** — cùng lý do
 * với `check-new-files-have-tests.ts`: hook chặn sẽ bị tắt, và tắt rồi thì mất
 * sạch tín hiệu.
 *
 * Giới hạn phải biết: nó chỉ soi file **CHƯA COMMIT** (`git status --porcelain`).
 * Commit rồi thì hook không thấy nữa — đừng coi "im lặng" là bằng chứng cho
 * lịch sử.
 *
 * Chạy: npm run test:layout-guard   (thuần — không cần DB / env)
 */
import { execSync } from "node:child_process";

/**
 * File mà bề mặt KHÁC đang ngầm dựa vào để có chiều cao hoặc rãnh cuộn.
 *
 * Danh sách này không phải "file quan trọng" chung chung. Tiêu chí vào danh
 * sách: sửa nó có thể làm HỎNG LAYOUT CỦA MỘT TRANG KHÁC mà không có test nào
 * đỏ. `ClientWrapper` là ví dụ gốc — D-390 sửa nó cho chân trang, và làm chết
 * mọi rãnh cuộn của trình phát.
 */
export const LOAD_BEARING = [
  // Vỏ app: chuỗi chiều cao + rãnh cuộn dùng chung cho MỌI route.
  "src/components/ClientWrapper/index.tsx",
  "src/app/Providers.tsx",
  "src/app/layout.tsx",
  "src/app/fonts.ts",
  "src/styles/css/index.css",
  // Vị ngữ quyết định route nào được vỏ app đối xử khác đi.
  "src/lib/player-route.ts",
  "src/components/Header/visibility.ts",
  "src/components/Footer/visibility.ts",
  "src/components/Footer/index.tsx",
  // Trình phát: bề mặt duy nhất tự quản chiều cao, và có 3 rãnh cuộn lồng nhau.
  "src/app/courses/components/PlayerShell.tsx",
  "src/app/courses/components/LessonPane.tsx",
  "src/app/courses/components/PlayerRail.tsx",
  "src/app/courses/components/LessonSideRail.tsx",
  // Khung chia đôi full-viewport.
  "src/components/Auth/AuthShell.tsx",
  // Khung chuyên biệt và theme nền (đợt 1 "Lề vở", D-433; đợt 5c, 5c-1).
  "src/components/AppShell/TeachShell.tsx",
  "src/components/AppShell/LearnShell.tsx",
  "src/components/AppShell/AdminShell.tsx",
  "src/styles/theme.ts",
  // Khung trang chung (khung làm việc v2, 2026-11-14).
  "src/components/ModernAppPage/index.tsx",
  // Rail dùng chung (khung làm việc v2).
  "src/components/AppShell/rail/AppRail.tsx",
  "src/components/AppShell/ShellTopbar.tsx",
] as const;

/** Chuẩn hoá đường dẫn Windows → POSIX để so khớp. */
export function normalize(path: string): string {
  return path.replace(/\\/g, "/");
}

export function isLoadBearing(path: string): boolean {
  return (LOAD_BEARING as readonly string[]).includes(normalize(path));
}

export function touchedLoadBearing(paths: string[]): string[] {
  return paths.map(normalize).filter(isLoadBearing);
}

/** `git status --porcelain` → đường dẫn của mọi file đang thay đổi. */
export function changedPaths(porcelain: string): string[] {
  return (
    porcelain
      .split("\n")
      .map((line) => line.slice(3).trim().replace(/^"|"$/g, ""))
      // Đổi tên hiện dạng `cũ -> mới`; lấy vế đích.
      .map((p) => (p.includes(" -> ") ? p.split(" -> ")[1] : p))
      .filter(Boolean)
  );
}

export function report(touched: string[]): string {
  return [
    `\n⚠ Bạn vừa sửa ${touched.length} file CHỊU LỰC LAYOUT:`,
    ...touched.map((p) => `   • ${p}`),
    "",
    "  jsdom trả 0 cho mọi số đo layout ⇒ vitest KHÔNG chứng minh được gì ở đây.",
    "  Trước khi merge (CLAUDE.md → Bất biến layout):",
    "    1. npm run test:layout        (cần tài khoản STUDENT_* đã ghi danh khoá qa-layout)",
    "    2. Dán SỐ ĐO vào Decision Log, không viết 'đã kiểm, ổn'.",
    "    3. Test hình-dạng-vỏ nào ĐỎ ⇒ đi rà mọi bề mặt phụ thuộc,",
    "       KHÔNG sửa assertion cho khớp rồi đi tiếp (đúng cách D-392 lọt lưới).",
    "",
  ].join("\n");
}

function main() {
  const touched = touchedLoadBearing(
    changedPaths(execSync("git status --porcelain", { encoding: "utf8" })),
  );
  if (touched.length === 0) {
    console.log("✓ không đụng file chịu lực layout.");
    return;
  }
  console.warn(report(touched));
}

// `tsx scripts/check-layout-guard.ts` chạy main; import từ test thì không.
if (process.argv[1] && normalize(process.argv[1]).endsWith("scripts/check-layout-guard.ts")) {
  main();
}
