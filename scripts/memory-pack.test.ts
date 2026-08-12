import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveMemoryDir } from "./memory-archive";
import { packMemory } from "./memory-pack";

/**
 * Test chạy GIT THẬT trong thư mục tạm chứ không mock: việc duy nhất script này
 * làm là "ghi 2 file rồi tạo một commit", nên bằng chứng phải là `git log` nói
 * gì — assert lời gọi mock thì không chứng minh được commit có thật.
 *
 * Điều đắt nhất phải chứng minh: chạy lại khi memory KHÔNG đổi thì KHÔNG sinh
 * commit thứ hai. Đó là toàn bộ lý do zip phải tất định.
 */

const git = (repo: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

async function fixture(files: Record<string, string> = { "MEMORY.md": "# Mục lục\n" }) {
  const repoDir = await mkdtemp(path.join(tmpdir(), "mem-repo-"));
  const homeDir = await mkdtemp(path.join(tmpdir(), "mem-home-"));
  git(repoDir, "init", "-q", "-b", "master");
  git(repoDir, "config", "core.autocrlf", "false"); // tránh rác "LF will be replaced by CRLF"
  git(repoDir, "config", "user.name", "lcdkhoa");
  git(repoDir, "config", "user.email", "lcdkhoa@hotmail.com");
  await writeFile(path.join(repoDir, "README.md"), "repo\n");
  git(repoDir, "add", "-A");
  git(repoDir, "commit", "-q", "-m", "init");

  const memoryDir = resolveMemoryDir(repoDir, homeDir);
  await mkdir(memoryDir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(memoryDir, name), body, "utf8");
  }
  const logs: string[] = [];
  return {
    repoDir,
    homeDir,
    memoryDir,
    logs,
    zipPath: path.join(repoDir, ".memory-backup", "memory.zip"),
    manifestPath: path.join(repoDir, ".memory-backup", "manifest.json"),
    commitCount: () => Number(git(repoDir, "rev-list", "--count", "HEAD")),
    run: (over: Partial<Parameters<typeof packMemory>[0]> = {}) =>
      packMemory({
        repoDir,
        homeDir,
        commit: true,
        dryRun: false,
        now: new Date(Date.UTC(2026, 7, 13, 9, 0, 0)),
        log: (m) => logs.push(m),
        ...over,
      }),
  };
}

describe("packMemory", () => {
  it("gói memory, ghi zip + manifest và commit với tác giả lcdkhoa", async () => {
    const f = await fixture({ "MEMORY.md": "# Mục lục\n", "a.md": "ghi chú có dấu\n" });

    const result = await f.run();

    expect(result.status).toBe("packed");
    expect(existsSync(f.zipPath)).toBe(true);
    expect(JSON.parse(await readFile(f.manifestPath, "utf8")).fileCount).toBe(2);
    expect(f.commitCount()).toBe(2);
    expect(git(f.repoDir, "log", "-1", "--format=%an <%ae>")).toBe("lcdkhoa <lcdkhoa@hotmail.com>");
    // Commit phải chứa CẢ HAI file — thiếu manifest thì git diff không đọc được gì.
    expect(git(f.repoDir, "show", "--name-only", "--format=", "HEAD").split("\n").sort()).toEqual([
      ".memory-backup/manifest.json",
      ".memory-backup/memory.zip",
    ]);
  });

  it("KHÔNG lùa việc đang staged của người dùng vào commit ảnh chụp", async () => {
    // `git commit` không có pathspec commit MỌI thứ đang staged. Chạy memory:pack
    // giữa lúc đang dở việc thì việc đó bị commit kèm, dưới một message nói về
    // memory — sai lịch sử mà không có gì báo.
    const f = await fixture();
    await writeFile(path.join(f.repoDir, "dang-lam-do.txt"), "việc chưa xong\n", "utf8");
    git(f.repoDir, "add", "dang-lam-do.txt");

    await f.run();

    expect(git(f.repoDir, "show", "--name-only", "--format=", "HEAD").split("\n").sort()).toEqual([
      ".memory-backup/manifest.json",
      ".memory-backup/memory.zip",
    ]);
    // ...và việc kia vẫn còn staged, chưa bị lấy đi.
    expect(git(f.repoDir, "diff", "--cached", "--name-only")).toBe("dang-lam-do.txt");
  });

  it("KHÔNG có trailer Co-Authored-By (luật repo)", async () => {
    const f = await fixture();
    await f.run();
    expect(git(f.repoDir, "log", "-1", "--format=%B")).not.toMatch(/Co-Authored-By/i);
  });

  it("chạy lại khi memory không đổi ⇒ 'unchanged', KHÔNG sinh commit thứ hai", async () => {
    const f = await fixture();
    await f.run();
    const before = f.commitCount();

    // `now` KHÁC lần đầu — đây là điểm test này dễ xanh rỗng: manifest mang
    // `packedAt`, nên nếu script ghi lại file vô điều kiện thì lần chạy thứ hai
    // vẫn sinh diff và vẫn commit. Truyền cùng một `now` sẽ che mất chính cái đó.
    const again = await f.run({ now: new Date(Date.UTC(2026, 7, 14, 10, 30, 0)) });

    expect(again.status).toBe("unchanged");
    expect(f.commitCount()).toBe(before);
  });

  it("memory đổi ⇒ commit mới và manifest cập nhật", async () => {
    const f = await fixture();
    await f.run();
    await writeFile(path.join(f.memoryDir, "moi.md"), "memory mới ghi\n", "utf8");

    const result = await f.run();

    expect(result.status).toBe("packed");
    expect(f.commitCount()).toBe(3);
    const manifest = JSON.parse(await readFile(f.manifestPath, "utf8"));
    expect(manifest.files.map((x: { name: string }) => x.name)).toEqual(["MEMORY.md", "moi.md"]);
  });

  it("thiếu thư mục memory ⇒ ném, không ghi file nào", async () => {
    const f = await fixture();
    const empty = await mkdtemp(path.join(tmpdir(), "mem-nohome-"));

    await expect(f.run({ homeDir: empty })).rejects.toThrow(/không thấy thư mục memory/i);
    expect(existsSync(f.zipPath)).toBe(false);
  });

  it("thư mục memory rỗng ⇒ ném, để zip rỗng không đè mất snapshot cũ", async () => {
    const f = await fixture({});

    await expect(f.run()).rejects.toThrow(/rỗng/i);
    expect(existsSync(f.zipPath)).toBe(false);
  });

  it("đang ở nhánh deploy/* ⇒ ném và KHÔNG ghi gì (nhánh deploy là bất khả xâm phạm)", async () => {
    const f = await fixture();
    git(f.repoDir, "checkout", "-q", "-b", "deploy/oracle");

    await expect(f.run()).rejects.toThrow(/deploy/);
    expect(existsSync(f.zipPath)).toBe(false);
    expect(f.commitCount()).toBe(1);
  });

  it("nhánh deploy/* vẫn gói được khi không commit — chỉ commit mới bị cấm", async () => {
    const f = await fixture();
    git(f.repoDir, "checkout", "-q", "-b", "deploy/oracle");

    const result = await f.run({ commit: false });

    expect(result.status).toBe("packed");
    expect(existsSync(f.zipPath)).toBe(true);
    expect(f.commitCount()).toBe(1);
  });

  it("commit: false ⇒ ghi file nhưng không commit", async () => {
    const f = await fixture();

    await f.run({ commit: false });

    expect(existsSync(f.zipPath)).toBe(true);
    expect(f.commitCount()).toBe(1);
    expect(git(f.repoDir, "status", "--porcelain")).toContain(".memory-backup/");
  });

  it("dryRun ⇒ không ghi file, không commit, nhưng vẫn báo số file sẽ gói", async () => {
    const f = await fixture({ "MEMORY.md": "x\n", "a.md": "y\n" });

    const result = await f.run({ dryRun: true });

    expect(result.status).toBe("dry-run");
    expect(result.manifest?.fileCount).toBe(2);
    expect(existsSync(f.zipPath)).toBe(false);
    expect(f.commitCount()).toBe(1);
  });

  it("HEAD rời (detached) ⇒ từ chối commit thay vì commit vào hư không", async () => {
    const f = await fixture();
    git(f.repoDir, "checkout", "-q", "--detach", "HEAD");

    await expect(f.run()).rejects.toThrow(/HEAD/i);
  });
});
