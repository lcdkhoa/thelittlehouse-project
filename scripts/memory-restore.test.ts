import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildZip, buildManifest, resolveMemoryDir } from "./memory-archive";
import { restoreMemory } from "./memory-restore";

/**
 * Điều phải chứng minh: nội dung trong repo về tới thư mục memory của máy MỚI
 * nguyên byte, memory đang có ở máy đó không bị xoá mất, và một zip có entry
 * `../` không ghi được ra ngoài thư mục đích.
 */

const ENTRIES = [
  { name: "MEMORY.md", data: Buffer.from("# Mục lục\n- [Bo góc](a.md)\n", "utf8") },
  { name: "a.md", data: Buffer.from("nội dung tiếng Việt — em dash\n", "utf8") },
  { name: "sub/b.md", data: Buffer.from("lồng một cấp\n", "utf8") },
];

async function fixture(entries = ENTRIES, opts: { withManifest?: boolean } = {}) {
  const repoDir = await mkdtemp(path.join(tmpdir(), "mem-repo-"));
  const homeDir = await mkdtemp(path.join(tmpdir(), "mem-home-"));
  const backupDir = path.join(repoDir, ".memory-backup");
  await mkdir(backupDir, { recursive: true });
  const zip = await buildZip(entries);
  await writeFile(path.join(backupDir, "memory.zip"), zip);
  if (opts.withManifest !== false) {
    await writeFile(
      path.join(backupDir, "manifest.json"),
      JSON.stringify(buildManifest(entries, zip, new Date(Date.UTC(2026, 7, 13))), null, 2),
    );
  }
  const logs: string[] = [];
  return {
    repoDir,
    homeDir,
    backupDir,
    logs,
    targetDir: resolveMemoryDir(repoDir, homeDir),
    run: (over: Partial<Parameters<typeof restoreMemory>[0]> = {}) =>
      restoreMemory({
        repoDir,
        homeDir,
        dryRun: false,
        now: new Date(Date.UTC(2026, 7, 13, 9, 5, 3)),
        log: (m) => logs.push(m),
        ...over,
      }),
  };
}

describe("restoreMemory", () => {
  it("giải nén vào <home>/.claude/projects/<slug>/memory, nguyên byte, giữ cấu trúc lồng", async () => {
    const f = await fixture();

    const result = await f.run();

    expect(result.status).toBe("restored");
    expect(result.targetDir).toBe(f.targetDir);
    expect(result.fileCount).toBe(3);
    expect((await readdir(f.targetDir)).sort()).toEqual(["MEMORY.md", "a.md", "sub"]);
    for (const entry of ENTRIES) {
      const written = await readFile(path.join(f.targetDir, ...entry.name.split("/")));
      expect(written.equals(entry.data)).toBe(true);
    }
  });

  it("thư mục đích đã có file ⇒ đổi tên sang .bak-<stamp>, không mất gì", async () => {
    const f = await fixture();
    await mkdir(f.targetDir, { recursive: true });
    await writeFile(path.join(f.targetDir, "ghi-o-may-nay.md"), "memory của máy mới\n", "utf8");

    const result = await f.run();

    expect(result.backupDir).toBe(`${f.targetDir}.bak-20260813-090503`);
    // File cũ còn nguyên trong bản backup...
    expect(await readFile(path.join(result.backupDir!, "ghi-o-may-nay.md"), "utf8")).toBe(
      "memory của máy mới\n",
    );
    // ...và KHÔNG lẫn vào thư mục đích: đích đúng bằng snapshot, không phải bản trộn.
    expect((await readdir(f.targetDir)).sort()).toEqual(["MEMORY.md", "a.md", "sub"]);
  });

  it("thư mục đích tồn tại nhưng RỖNG ⇒ không tạo backup vô nghĩa", async () => {
    const f = await fixture();
    await mkdir(f.targetDir, { recursive: true });

    const result = await f.run();

    expect(result.backupDir).toBeNull();
    expect(existsSync(`${f.targetDir}.bak-20260813-090503`)).toBe(false);
  });

  it("zip có entry đường dẫn TUYỆT ĐỐI ⇒ ném và KHÔNG tạo thư mục đích", async () => {
    // Vector này là thứ ĐO ĐƯỢC là còn sống: jszip 3.10.1 giữ nguyên tên
    // "/etc/passwd" qua cả ghi và đọc (khác với "../x" mà nó tự triệt).
    const f = await fixture([{ name: "/etc/passwd", data: Buffer.from("x") }], {
      withManifest: false,
    });

    await expect(f.run()).rejects.toThrow(/không an toàn/i);
    expect(existsSync(f.targetDir)).toBe(false);
  });

  it('entry "../evil.md" bị jszip triệt thành "evil.md" ⇒ nằm TRONG đích, không thoát ra ngoài', async () => {
    // Ghi lại hành vi đã đo, để phiên sau đừng tưởng guard chặn được vector này:
    // nó không bao giờ tới guard. Điều phải giữ là "không có gì ghi ra ngoài đích".
    const f = await fixture([{ name: "../evil.md", data: Buffer.from("x") }], {
      withManifest: false,
    });

    const result = await f.run();

    expect(await readdir(result.targetDir)).toEqual(["evil.md"]);
    expect(existsSync(path.join(f.homeDir, "evil.md"))).toBe(false);
    expect(existsSync(path.join(path.dirname(result.targetDir), "evil.md"))).toBe(false);
  });

  it("thiếu zip trong repo ⇒ ném, và thông báo chỉ ra lệnh phải chạy", async () => {
    const f = await fixture();
    const bare = await mkdtemp(path.join(tmpdir(), "mem-bare-"));

    await expect(f.run({ repoDir: bare })).rejects.toThrow(/memory:pack/);
  });

  it("sha256 lệch manifest ⇒ vẫn giải nén nhưng có cảnh báo trong log", async () => {
    const f = await fixture();
    const manifest = JSON.parse(await readFile(path.join(f.backupDir, "manifest.json"), "utf8"));
    manifest.zipSha256 = "0".repeat(64);
    await writeFile(path.join(f.backupDir, "manifest.json"), JSON.stringify(manifest));

    const result = await f.run();

    expect(result.status).toBe("restored");
    expect(f.logs.join("\n")).toMatch(/sha256|lệch/i);
  });

  it("thiếu MEMORY.md trong snapshot ⇒ cảnh báo (mục lục là thứ phiên sau nạp đầu tiên)", async () => {
    const f = await fixture([{ name: "a.md", data: Buffer.from("x") }], { withManifest: false });

    await f.run();

    expect(f.logs.join("\n")).toMatch(/MEMORY\.md/);
  });

  it("--target ghi đè đường dẫn suy ra (cứu khi quy ước slug đổi)", async () => {
    const f = await fixture();
    const custom = path.join(await mkdtemp(path.join(tmpdir(), "mem-custom-")), "memory");

    const result = await f.run({ targetOverride: custom });

    expect(result.targetDir).toBe(custom);
    expect(existsSync(path.join(custom, "MEMORY.md"))).toBe(true);
    expect(existsSync(f.targetDir)).toBe(false);
  });

  it("dryRun ⇒ không ghi gì, nhưng báo đúng đích và số file", async () => {
    const f = await fixture();

    const result = await f.run({ dryRun: true });

    expect(result.status).toBe("dry-run");
    expect(result.fileCount).toBe(3);
    expect(existsSync(f.targetDir)).toBe(false);
  });
});
