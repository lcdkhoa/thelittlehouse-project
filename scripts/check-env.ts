/**
 * `npm run check:env` — soát một file env theo `src/lib/env-requirements.ts`.
 *
 * Ra đời cùng D-401: production thiếu `NEXT_PUBLIC_APP_URL` và chỉ lộ ra khi
 * khách bấm thanh toán. Script này cho phép soát TRƯỚC khi đánh tag.
 *
 * Dùng:  npm run check:env             (soát .env.local)
 *        npm run check:env -- .env.x   (soát file khác)
 *
 * Mã thoát: 1 khi thiếu biến CRITICAL, 0 khi chỉ thiếu biến mức feature.
 *
 * CỐ Ý đọc FILE chứ không đọc `process.env`: cái cần soát là nội dung file sẽ
 * được nạp vào container, không phải môi trường của máy đang chạy script. Vì
 * vậy `NODE_ENV` cũng lấy từ file — một file production phải bị soát theo luật
 * production dù chạy trên máy dev.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkEnv, formatEnvReport, type EnvLike } from "../src/lib/env-requirements";

/** Bộ phân tích tối thiểu, đủ cho khuôn `.env.sample` của repo. */
export function parseEnvFile(content: string): EnvLike {
  const env: EnvLike = {};
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const withoutExport = line.startsWith("export ") ? line.slice("export ".length) : line;
    const eq = withoutExport.indexOf("=");
    if (eq === -1) continue;
    const key = withoutExport.slice(0, eq).trim();
    let value = withoutExport.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (key) env[key] = value;
  }
  return env;
}

/**
 * @returns mã thoát: 1 nếu thiếu biến critical, 0 nếu không.
 */
export function runCheckEnvFile(
  content: string,
  label: string,
  write: (line: string) => void = console.log,
): number {
  const env = parseEnvFile(content);
  // Build-time: script này không soát được bundle, nên truyền chính file vào —
  // phần chênh build/runtime do /api/health và log container lo (D-401).
  const result = checkEnv(env, env);

  if (result.ok) {
    write(`[check:env] ${label}: cấu hình đủ.`);
    return 0;
  }

  write(`[check:env] ${label}: thiếu ${result.missing.length} mục.`);
  write(formatEnvReport(result));

  if (result.missingCritical.length > 0) {
    write(`[check:env] ${result.missingCritical.length} mục CRITICAL — sửa trước khi deploy.`);
    return 1;
  }
  write("[check:env] Chỉ thiếu mục mức feature — deploy được, nhưng tính năng đó tắt.");
  return 0;
}

function main(): void {
  const file = process.argv[2] ?? ".env.local";
  const path = resolve(process.cwd(), file);
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    console.error(`[check:env] Không đọc được ${path}`);
    process.exit(1);
  }
  process.exit(runCheckEnvFile(content, file));
}

// Chỉ chạy khi được gọi trực tiếp — import từ test KHÔNG được thoát tiến trình.
if (process.argv[1]?.replace(/\\/g, "/").includes("scripts/check-env")) main();
