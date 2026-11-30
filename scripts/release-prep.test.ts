import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveMemoryDir } from "./memory-archive";
import { releasePrep } from "./release-prep";

/** Git THẬT trong thư mục tạm (cùng lý do với memory-pack.test.ts): bằng chứng là `git log`. */
const git = (repo: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

async function fixture() {
  const repoDir = await mkdtemp(path.join(tmpdir(), "rel-repo-"));
  const homeDir = await mkdtemp(path.join(tmpdir(), "rel-home-"));
  git(repoDir, "init", "-q", "-b", "master");
  git(repoDir, "config", "core.autocrlf", "false");
  git(repoDir, "config", "user.name", "lcdkhoa");
  git(repoDir, "config", "user.email", "lcdkhoa@hotmail.com");
  await writeFile(path.join(repoDir, "README.md"), "repo\n");
  git(repoDir, "add", "-A");
  git(repoDir, "commit", "-q", "-m", "init");
  const memoryDir = resolveMemoryDir(repoDir, homeDir);
  await mkdir(memoryDir, { recursive: true });
  await writeFile(path.join(memoryDir, "MEMORY.md"), "# Mục lục\n", "utf8");
  const logs: string[] = [];
  let tick = 0;
  return {
    repoDir,
    memoryDir,
    logs,
    commits: () => Number(git(repoDir, "rev-list", "--count", "HEAD")),
    // `now` đổi mỗi lần chạy như đời thật — cùng một `now` sẽ che bug "ghi lại vô điều kiện".
    run: () =>
      releasePrep({
        repoDir,
        homeDir,
        now: new Date(Date.UTC(2026, 10, 30, 9, tick++)),
        log: (m) => logs.push(m),
      }),
  };
}

describe("releasePrep", () => {
  it("trên master: commit ảnh chụp memory và in bước merge → tag → push", async () => {
    const f = await fixture();
    const r = await f.run();
    expect(r.committed).toBe(true);
    expect(f.commits()).toBe(2);
    expect(git(f.repoDir, "show", "--name-only", "--format=", "HEAD").split("\n").sort()).toEqual([
      ".memory-backup/manifest.json",
      ".memory-backup/memory.zip",
    ]);
    const out = f.logs.join("\n");
    expect(out).toContain("git checkout deploy/oracle && git merge master");
    expect(out).toMatch(/git push origin master deploy\/oracle prod-v/);
  });

  it("chạy lại khi memory không đổi ⇒ không commit thêm, vẫn in các bước", async () => {
    const f = await fixture();
    await f.run();
    f.logs.length = 0;
    const r = await f.run();
    expect(r.committed).toBe(false);
    expect(f.commits()).toBe(2);
    expect(f.logs.join("\n")).toMatch(/đã khớp memory hiện tại[\s\S]*git push origin/);
  });

  it("memory đổi sau lần trước ⇒ commit ảnh chụp mới", async () => {
    const f = await fixture();
    await f.run();
    await writeFile(path.join(f.memoryDir, "moi.md"), "fact mới\n", "utf8");
    expect((await f.run()).committed).toBe(true);
    expect(f.commits()).toBe(3);
  });

  it.each(["feat/x", "deploy/oracle"])("ở nhánh %s ⇒ ném, không ghi gì", async (branch) => {
    const f = await fixture();
    git(f.repoDir, "checkout", "-q", "-b", branch);
    await expect(f.run()).rejects.toThrow(/Phát hành đi từ master/);
    expect(existsSync(path.join(f.repoDir, ".memory-backup"))).toBe(false);
    expect(f.commits()).toBe(1);
  });

  it("HEAD rời ⇒ ném", async () => {
    const f = await fixture();
    git(f.repoDir, "checkout", "-q", "--detach");
    await expect(f.run()).rejects.toThrow(/HEAD rời/);
  });
});
