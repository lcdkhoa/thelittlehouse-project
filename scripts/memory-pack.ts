/**
 * memory-pack — gói memory của Claude Code (nằm NGOÀI repo) thành một zip commit
 * vào repo, để mang sang máy khác. Gỡ ra bằng `scripts/memory-restore.ts`. (D-385)
 *
 *   npm run memory:pack              # gói + commit
 *   npm run memory:pack -- --no-commit
 *   npm run memory:pack -- --dry-run
 *
 * ─── VÌ SAO CÓ NHỮNG CHỖ TRÔNG NHƯ THỪA ────────────────────────────────────
 *
 * - **Từ chối khi thư mục memory rỗng/không có.** Nếu cứ gói, một máy chưa có
 *   memory sẽ tạo zip rỗng rồi commit đè lên snapshot đang tốt trong repo — mất
 *   sạch, mà không có gì báo. Rỗng là bất thường, không phải "0 file".
 * - **So bytes trước khi ghi.** Zip tất định (xem `memory-archive.ts`) chỉ có
 *   giá trị nếu ở đây thật sự KHÔNG ghi lại khi nội dung không đổi: manifest
 *   mang `packedAt`, ghi lại là git thấy diff và mỗi lần chạy lại đẻ một commit
 *   rỗng nghĩa.
 * - **Chặn nhánh `deploy/*` TRƯỚC khi ghi.** Nhánh môi trường là bất khả xâm
 *   phạm (CLAUDE.md); kiểm sau khi ghi thì đã để lại rác trong working tree.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildManifest,
  buildZip,
  collectMemoryFiles,
  resolveMemoryDir,
  sha256,
  type MemoryManifest,
} from "./memory-archive";

export const BACKUP_DIR_NAME = ".memory-backup";
export const ZIP_NAME = "memory.zip";
export const MANIFEST_NAME = "manifest.json";

export type PackOptions = {
  repoDir: string;
  homeDir: string;
  commit: boolean;
  dryRun: boolean;
  now: Date;
  log: (message: string) => void;
};

export type PackResult = {
  status: "packed" | "unchanged" | "dry-run";
  zipPath: string;
  manifestPath: string;
  manifest?: MemoryManifest;
  committed: boolean;
};

function git(repoDir: string, args: string[]): { status: number; stdout: string } {
  const run = spawnSync("git", args, { cwd: repoDir, encoding: "utf8" });
  if (run.error) throw run.error;
  return { status: run.status ?? 1, stdout: (run.stdout ?? "").trim() };
}

/** Ném nếu commit ở đây là sai: nhánh môi trường, hoặc HEAD rời. */
function assertCommittableBranch(repoDir: string): void {
  const { stdout: branch } = git(repoDir, ["branch", "--show-current"]);
  if (branch === "") {
    throw new Error(
      "HEAD đang rời (detached) — commit ở đây sẽ không thuộc nhánh nào. " +
        "Checkout một nhánh trước, hoặc chạy với --no-commit.",
    );
  }
  if (branch.startsWith("deploy/")) {
    throw new Error(
      `Đang ở nhánh ${branch}. Nhánh deploy/* là bất khả xâm phạm — không commit lên đó. ` +
        "Chuyển sang master rồi chạy lại, hoặc dùng --no-commit.",
    );
  }
}

export async function packMemory(opts: PackOptions): Promise<PackResult> {
  const memoryDir = resolveMemoryDir(opts.repoDir, opts.homeDir);
  if (!existsSync(memoryDir)) {
    throw new Error(
      `Không thấy thư mục memory: ${memoryDir}\n` +
        "Đường dẫn được suy từ thư mục repo hiện tại — kiểm lại xem có đang chạy đúng repo không.",
    );
  }

  const entries = await collectMemoryFiles(memoryDir);
  if (entries.length === 0) {
    throw new Error(
      `Thư mục memory rỗng: ${memoryDir}\n` +
        "Từ chối gói: một zip rỗng commit vào repo sẽ đè mất snapshot đang tốt.",
    );
  }

  const zip = await buildZip(entries);
  const manifest = buildManifest(entries, zip, opts.now);
  const zipPath = path.join(opts.repoDir, BACKUP_DIR_NAME, ZIP_NAME);
  const manifestPath = path.join(opts.repoDir, BACKUP_DIR_NAME, MANIFEST_NAME);

  opts.log(
    `${manifest.fileCount} file memory, ${fmtKB(manifest.totalBytes)} → zip ${fmtKB(manifest.zipBytes)}`,
  );
  opts.log(`  nguồn: ${memoryDir}`);

  if (opts.dryRun) {
    opts.log("(chạy thử) Không ghi gì. Bỏ --dry-run để gói thật.");
    return { status: "dry-run", zipPath, manifestPath, manifest, committed: false };
  }

  if (opts.commit) assertCommittableBranch(opts.repoDir);

  // Ghi lại chỉ khi nội dung thật sự đổi — xem lý do ở đầu file.
  const existing = existsSync(zipPath) ? await readFile(zipPath) : null;
  const changed = !existing || sha256(existing) !== manifest.zipSha256;
  if (changed) {
    await mkdir(path.dirname(zipPath), { recursive: true });
    await writeFile(zipPath, zip);
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    opts.log(`✓ Đã ghi ${path.relative(opts.repoDir, zipPath)} + ${MANIFEST_NAME}`);
  } else {
    opts.log("Nội dung memory không đổi so với snapshot đang có — không ghi lại.");
  }

  if (!opts.commit) {
    opts.log("--no-commit: file đã nằm trong working tree, tự commit khi bạn muốn.");
    return {
      status: changed ? "packed" : "unchanged",
      zipPath,
      manifestPath,
      manifest,
      committed: false,
    };
  }

  // Chỉ định đúng HAI file, không `git add .memory-backup/`: thư mục đó còn có
  // README.md, và một sửa đổi ở đó không nên bị lùa vào commit ảnh chụp memory.
  const rel = [`${BACKUP_DIR_NAME}/${ZIP_NAME}`, `${BACKUP_DIR_NAME}/${MANIFEST_NAME}`];
  git(opts.repoDir, ["add", "--", ...rel]);
  // `--quiet` trả 0 khi KHÔNG có gì staged. Bao gồm cả trường hợp bytes không
  // đổi nhưng lần trước chạy --no-commit nên file còn chưa vào lịch sử.
  const nothingStaged =
    git(opts.repoDir, ["diff", "--cached", "--quiet", "--", ...rel]).status === 0;
  if (nothingStaged) {
    opts.log("Không có gì để commit — snapshot trong git đã khớp memory hiện tại.");
    return { status: "unchanged", zipPath, manifestPath, manifest, committed: false };
  }

  const message = `chore(memory): ảnh chụp memory — ${manifest.fileCount} file, ${fmtKB(manifest.zipBytes)}`;
  // `-- <pathspec>` là BẮT BUỘC, không phải cho gọn: `git commit` không có
  // pathspec commit MỌI thứ đang staged, nên chạy script này giữa lúc đang dở
  // việc sẽ lùa việc đó vào commit ảnh chụp memory — sai lịch sử, không ai báo.
  const commit = git(opts.repoDir, [
    "commit",
    "-q",
    "--author=lcdkhoa <lcdkhoa@hotmail.com>",
    "-m",
    message,
    "--",
    ...rel,
  ]);
  if (commit.status !== 0) throw new Error(`git commit thất bại: ${commit.stdout}`);
  opts.log(`✓ Đã commit: ${message}`);
  return { status: "packed", zipPath, manifestPath, manifest, committed: true };
}

function fmtKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(0)} KB`;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const result = await packMemory({
    repoDir: process.cwd(),
    homeDir: homedir(),
    commit: !argv.includes("--no-commit"),
    dryRun: argv.includes("--dry-run"),
    now: new Date(),
    log: (m) => console.log(m),
  });
  if (result.status !== "dry-run" && !result.committed && result.status === "packed") {
    console.log("Nhớ commit/push trước khi rời máy này.");
  }
}

// Chỉ chạy khi gọi trực tiếp bằng tsx; import từ test thì không tự thi hành
// (bẫy đã biết của repo: script tự chạy lúc import làm vitest báo "no tests").
const entry = process.argv[1];
if (entry && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((err) => {
    console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
