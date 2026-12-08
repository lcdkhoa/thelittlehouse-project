/**
 * release-prep — bước BẮT BUỘC trước khi đánh tag deploy (D-475): gói memory vào repo trên
 * `master` để máy khác `npm run memory:restore` là có memory mới nhất, rồi in các bước phát hành.
 *
 *   npm run release:prep
 *
 * Vì sao chạy trên `master` mà không phải lúc đã đứng ở `deploy/oracle`: tag nằm trên commit merge
 * của `deploy/oracle`, nhưng nhánh `deploy/*` chỉ nhận merge từ `master` (CLAUDE.md) — commit ảnh
 * chụp phải vào `master` TRƯỚC, rồi đi theo lượt merge sang. `memory-pack` cũng tự chặn `deploy/*`.
 *
 * Ghi memory của phiên (Decision Log, memory) TRƯỚC khi chạy: ảnh chụp là ảnh lúc chạy.
 */
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packMemory, type PackResult } from "./memory-pack";

export const RELEASE_BRANCH = "master";

export type ReleasePrepOptions = {
  repoDir: string;
  homeDir: string;
  now: Date;
  log: (message: string) => void;
};

function currentBranch(repoDir: string): string {
  const run = spawnSync("git", ["branch", "--show-current"], { cwd: repoDir, encoding: "utf8" });
  if (run.error) throw run.error;
  return (run.stdout ?? "").trim();
}

export async function releasePrep(opts: ReleasePrepOptions): Promise<PackResult> {
  const branch = currentBranch(opts.repoDir);
  if (branch !== RELEASE_BRANCH) {
    throw new Error(
      `Đang ở "${branch || "(HEAD rời)"}". Phát hành đi từ ${RELEASE_BRANCH}: ` +
        `merge nhánh việc vào ${RELEASE_BRANCH}, checkout ${RELEASE_BRANCH}, rồi chạy lại.`,
    );
  }
  const result = await packMemory({ ...opts, commit: true, dryRun: false });
  opts.log(
    result.committed
      ? "✓ Ảnh chụp memory đã vào master."
      : "✓ Ảnh chụp memory trong master đã khớp memory hiện tại.",
  );
  opts.log(
    [
      "",
      "Các bước tiếp theo (tag chỉ deploy khi đã PUSH):",
      "  git checkout deploy/oracle && git merge master",
      '  git tag -a prod-vX.Y.Z-YYYY -m "<tóm tắt>"',
      "  git push origin master deploy/oracle prod-vX.Y.Z-YYYY",
      "  git checkout master",
    ].join("\n"),
  );
  return result;
}

const entry = process.argv[1];
if (entry && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url))) {
  releasePrep({
    repoDir: process.cwd(),
    homeDir: homedir(),
    now: new Date(),
    log: (m) => console.log(m),
  }).catch((err) => {
    console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
