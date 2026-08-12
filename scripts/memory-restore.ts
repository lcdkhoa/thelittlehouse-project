/**
 * memory-restore — giải nén snapshot memory từ repo về thư mục memory của Claude
 * Code trên máy hiện tại. Cặp với `scripts/memory-pack.ts`. (D-385)
 *
 *   npm run memory:restore
 *   npm run memory:restore -- --dry-run
 *   npm run memory:restore -- --target "C:\\path\\to\\memory"
 *
 * ─── VÌ SAO CÓ NHỮNG CHỖ TRÔNG NHƯ THỪA ────────────────────────────────────
 *
 * - **Không bao giờ ghi đè lên memory đang có.** Máy mới có thể đã kịp ghi vài
 *   memory trước khi bạn nhớ ra phải restore. Thư mục đích không rỗng ⇒ đổi tên
 *   nó sang `memory.bak-<stamp>` rồi giải nén vào chỗ trống: đích đúng bằng
 *   snapshot (không phải bản trộn nửa nạc nửa mỡ), mà không mất gì.
 * - **Chặn tên entry lạ TRƯỚC khi tạo thư mục.** Kiểm sau thì đã kịp ghi. Lưu ý
 *   ĐÃ ĐO (đừng suy lại): jszip tự triệt `..` nên vector kinh điển không tới
 *   được đây; thứ nó GIỮ NGUYÊN là đường dẫn tuyệt đối (`/etc/passwd`,
 *   `C:\x.md`) — chi tiết trong `assertSafeEntryNames`.
 * - **`--target`.** Đường dẫn đích suy từ quy ước đặt tên thư mục dự án của
 *   Claude Code. Quy ước đó là của công cụ, không phải của repo này — nếu nó
 *   đổi, cờ này là đường thoát để không phải sửa code lúc đang cần dùng.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertSafeEntryNames,
  formatStamp,
  pickBackupDirPath,
  readZip,
  resolveMemoryDir,
  sha256,
  type MemoryManifest,
} from "./memory-archive";
import { BACKUP_DIR_NAME, MANIFEST_NAME, ZIP_NAME } from "./memory-pack";

export type RestoreOptions = {
  repoDir: string;
  homeDir: string;
  targetOverride?: string;
  dryRun: boolean;
  now: Date;
  log: (message: string) => void;
};

export type RestoreResult = {
  status: "restored" | "dry-run";
  targetDir: string;
  backupDir: string | null;
  fileCount: number;
};

export async function restoreMemory(opts: RestoreOptions): Promise<RestoreResult> {
  const zipPath = path.join(opts.repoDir, BACKUP_DIR_NAME, ZIP_NAME);
  if (!existsSync(zipPath)) {
    throw new Error(
      `Không thấy ${zipPath}\n` +
        "Snapshot chưa có trong repo này. Ở máy cũ chạy `npm run memory:pack` rồi push, " +
        "sau đó pull ở máy này.",
    );
  }

  const zip = await readFile(zipPath);
  const manifestPath = path.join(opts.repoDir, BACKUP_DIR_NAME, MANIFEST_NAME);
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as MemoryManifest;
    if (manifest.zipSha256 !== sha256(zip)) {
      // Không dừng: zip vẫn đọc được thì nội dung vẫn dùng được. Nhưng phải nói
      // ra — lệch nghĩa là zip bị sửa/hỏng sau khi manifest được ghi.
      opts.log("⚠ sha256 của zip LỆCH so với manifest.json — snapshot có thể đã bị sửa hoặc hỏng.");
    }
    opts.log(`Snapshot gói lúc ${manifest.packedAt} (${manifest.fileCount} file).`);
  }

  const entries = await readZip(zip);
  assertSafeEntryNames(entries.map((e) => e.name));
  if (!entries.some((e) => e.name === "MEMORY.md")) {
    opts.log("⚠ Snapshot KHÔNG có MEMORY.md — đó là mục lục phiên sau nạp đầu tiên, kiểm lại.");
  }

  const targetDir = opts.targetOverride ?? resolveMemoryDir(opts.repoDir, opts.homeDir);
  const existingCount = existsSync(targetDir) ? (await readdir(targetDir)).length : 0;
  const backupDir =
    existingCount > 0 ? pickBackupDirPath(targetDir, formatStamp(opts.now), existsSync) : null;

  opts.log(`${entries.length} file → ${targetDir}`);
  if (backupDir) opts.log(`  memory đang có (${existingCount} mục) sẽ dời sang ${backupDir}`);

  if (opts.dryRun) {
    opts.log("(chạy thử) Không ghi gì. Bỏ --dry-run để giải nén thật.");
    return { status: "dry-run", targetDir, backupDir, fileCount: entries.length };
  }

  if (backupDir) await rename(targetDir, backupDir);
  await mkdir(targetDir, { recursive: true });
  for (const entry of entries) {
    const dest = path.join(targetDir, ...entry.name.split("/"));
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, entry.data);
  }

  opts.log(`✓ Đã giải nén ${entries.length} file memory.`);
  if (backupDir) opts.log(`  Bản cũ giữ ở ${backupDir} — xoá tay khi đã chắc.`);
  return { status: "restored", targetDir, backupDir, fileCount: entries.length };
}

function argValue(argv: string[], flag: string): string | undefined {
  const at = argv.indexOf(flag);
  if (at === -1) return undefined;
  const value = argv[at + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} cần một đường dẫn đi kèm.`);
  return value;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  await restoreMemory({
    repoDir: process.cwd(),
    homeDir: homedir(),
    targetOverride: argValue(argv, "--target"),
    dryRun: argv.includes("--dry-run"),
    now: new Date(),
    log: (m) => console.log(m),
  });
}

// Chỉ chạy khi gọi trực tiếp bằng tsx; import từ test thì không tự thi hành.
const entry = process.argv[1];
if (entry && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((err) => {
    console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
