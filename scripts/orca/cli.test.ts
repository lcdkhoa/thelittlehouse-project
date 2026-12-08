import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runCli, type CliDeps } from "./cli";

const FIX = path.join(__dirname, "fixtures");
const KEY = "sk-orca-CLI-TEST-abcdef123456";
const tmp = () => realpathSync(mkdtempSync(path.join(tmpdir(), "orca-cli-")));

function deps(cwd: string, over: Partial<CliDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const d: CliDeps = {
    cwd,
    env: { ORCAROUTER_API_KEY: KEY },
    homeDir: tmp(),
    log: (m) => out.push(m),
    warn: (m) => err.push(m),
    ...over,
  };
  return { d, out, err };
}

const sseFetch = (bytes: Buffer) =>
  vi.fn(
    async () => new Response(new Blob([new Uint8Array(bytes)]).stream(), { status: 200 }),
  ) as unknown as typeof fetch;

describe("orca call", () => {
  it("luồng thật ⇒ ghi câu trả lời, in tóm tắt không có khoá, thoát 0", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "a.ts"), "x\n");
    writeFileSync(path.join(repo, "brief.md"), "Do it");
    const { d, out, err } = deps(repo, {
      fetchImpl: sseFetch(readFileSync(path.join(FIX, "sse-stop.txt"))),
    });
    expect(await runCli(["call", "brief.md", "out.md", "a.ts"], d)).toBe(0);
    expect(readFileSync(path.join(repo, "out.md"), "utf8")).toBe("OK diff");
    expect(JSON.parse(out[0])).toMatchObject({ finish: "stop", keySource: "env", outChars: 7 });
    expect([...out, ...err].join()).not.toContain(KEY);
  });

  it("finish `length` ⇒ thoát 5 (không coi là xong)", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B");
    const { d, err } = deps(repo, {
      fetchImpl: sseFetch(readFileSync(path.join(FIX, "sse-length.txt"))),
    });
    expect(await runCli(["call", "brief.md", "out.md", "new.ts"], d)).toBe(5);
    expect(err.join()).toMatch(/max_tokens/);
  });

  it("dừng bình thường nhưng 0 chữ ⇒ thoát 6", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B");
    const sse = Buffer.from(
      'data: {"choices":[{"delta":{"reasoning":"hmm"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    );
    const { d } = deps(repo, { fetchImpl: sseFetch(sse) });
    expect(await runCli(["call", "brief.md", "out.md", "new.ts"], d)).toBe(6);
  });

  it.each([
    ["không có finish_reason", 'data: {"choices":[{"delta":{"content":"half"}}]}\n\n'],
    [
      "content_filter",
      'data: {"choices":[{"delta":{"content":"x"},"finish_reason":"content_filter"}]}\n\n',
    ],
  ])("%s ⇒ thoát 7, vẫn ghi phần đã nhận", async (_label, sse) => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B");
    const { d, err } = deps(repo, { fetchImpl: sseFetch(Buffer.from(sse)) });
    expect(await runCli(["call", "brief.md", "out.md", "new.ts"], d)).toBe(7);
    expect(readFileSync(path.join(repo, "out.md"), "utf8").length).toBeGreaterThan(0);
    expect(err.join()).toMatch(/finish_reason/);
  });

  it("brief/out tương đối theo INIT_CWD (thư mục người gọi), file repo theo gốc repo", async () => {
    const repo = tmp();
    const caller = tmp();
    writeFileSync(path.join(caller, "brief.md"), "B");
    writeFileSync(path.join(repo, "a.ts"), "x\n");
    const fetchImpl = sseFetch(readFileSync(path.join(FIX, "sse-stop.txt")));
    const { d } = deps(repo, { fetchImpl, env: { ORCAROUTER_API_KEY: KEY, INIT_CWD: caller } });
    expect(await runCli(["call", "brief.md", "out.md", "a.ts"], d)).toBe(0);
    expect(readFileSync(path.join(caller, "out.md"), "utf8")).toBe("OK diff");
    expect(existsSync(path.join(repo, "out.md"))).toBe(false);
  });

  it("từ chối gửi .env.local — không gọi mạng", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B");
    writeFileSync(path.join(repo, ".env.local"), "SECRET=1");
    const fetchImpl = sseFetch(Buffer.from(""));
    const { d, err } = deps(repo, { fetchImpl });
    expect(await runCli(["call", "brief.md", "out.md", ".env.local"], d)).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(err.join()).toMatch(/nhạy cảm/);
  });

  it("ORCA_MAX_TOKENS sai ⇒ thoát 1 trước khi gọi mạng", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B");
    const fetchImpl = sseFetch(Buffer.from(""));
    const { d } = deps(repo, { fetchImpl, env: { ORCAROUTER_API_KEY: KEY, ORCA_MAX_TOKENS: "0" } });
    expect(await runCli(["call", "brief.md", "out.md", "a.ts"], d)).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("prompt quá dài với model free ⇒ cảnh báo nhưng vẫn gọi", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "brief.md"), "B".repeat(140_000));
    const { d, err } = deps(repo, {
      fetchImpl: sseFetch(readFileSync(path.join(FIX, "sse-stop.txt"))),
    });
    expect(await runCli(["call", "brief.md", "out.md", "a.ts"], d)).toBe(0);
    expect(err.join()).toMatch(/gói free/);
  });
});

describe("orca normalize / split / merge / apply — chuỗi việc thật", () => {
  it("normalize câu trả lời thật ⇒ split ⇒ apply --check không ghi gì, apply thì ghi", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "out.md"), readFileSync(path.join(FIX, "model-plain-diff.txt")));
    const { d, out } = deps(repo);
    expect(await runCli(["normalize", "out.md", "n.diff"], d)).toBe(0);
    expect(out.at(-1)).toBe("files: 3");
    expect(await runCli(["split", "n.diff", "parts"], d)).toBe(0);
    expect(out.at(-1)).toBe("new=1 del=0 mod=2");
    expect(readFileSync(path.join(repo, "parts", "new.diff"), "utf8")).toContain("migration.sql");

    const sql = "prisma/migrations/20261125120000_resync_backfilled_versions/migration.sql";
    expect(await runCli(["apply", "parts/new.diff", "--check"], d)).toBe(0);
    expect(existsSync(path.join(repo, sql))).toBe(false);
    expect(await runCli(["apply", "parts/new.diff"], d)).toBe(0);
    const body = readFileSync(path.join(repo, sql), "utf8");
    expect(body.split("\n")).toHaveLength(46); // @@ -0,0 +1,45 @@ + dòng cuối
    expect(body.startsWith("-- Migration 20261124120000_research_capture")).toBe(true);
  });

  it("apply nhiều file: file sau hỏng ⇒ KHÔNG ghi file trước (kiểm hết rồi mới ghi)", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "a.ts"), "a\n");
    writeFileSync(path.join(repo, "b.ts"), "b\n");
    const diff =
      "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@\n-a\n+A\ndiff --git a/b.ts b/b.ts\n--- a/b.ts\n+++ b/b.ts\n@@\n-NOPE\n+B\n";
    writeFileSync(path.join(repo, "x.diff"), diff);
    const { d } = deps(repo);
    expect(await runCli(["apply", "x.diff"], d)).toBe(1);
    expect(readFileSync(path.join(repo, "a.ts"), "utf8")).toBe("a\n");
  });

  it("apply xoá file", async () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "gone.ts"), "x\n");
    writeFileSync(
      path.join(repo, "x.diff"),
      "diff --git a/gone.ts b/gone.ts\n--- a/gone.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n",
    );
    const { d, out } = deps(repo);
    expect(await runCli(["apply", "x.diff"], d)).toBe(0);
    expect(existsSync(path.join(repo, "gone.ts"))).toBe(false);
    expect(out).toContain("DELETED gone.ts");
  });

  it("normalize báo số dòng văn xuôi đã bỏ (controller phải thấy, không bỏ im lặng)", async () => {
    const repo = tmp();
    writeFileSync(
      path.join(repo, "o.md"),
      "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n\nDone.\n- Ran tests\n",
    );
    const { d, out } = deps(repo);
    expect(await runCli(["normalize", "o.md", "n.diff"], d)).toBe(0);
    // "Done." + "- Ran tests" + dòng trống cuối file
    expect(out.at(-1)).toBe("files: 1, bỏ 3 dòng văn xuôi ngoài hunk");
  });

  it("merge gộp khối trùng", async () => {
    const repo = tmp();
    const blk = (n: number) =>
      `diff --git a/m.ts b/m.ts\n--- a/m.ts\n+++ b/m.ts\n@@ -${n} +${n} @@\n-a\n+b\n`;
    writeFileSync(path.join(repo, "x.diff"), blk(1) + blk(9));
    const { d, out } = deps(repo);
    expect(await runCli(["merge", "x.diff", "y.diff"], d)).toBe(0);
    expect(out.at(-1)).toBe("files=1");
    expect(readFileSync(path.join(repo, "y.diff"), "utf8").match(/^diff --git/gm)).toHaveLength(1);
  });
});

describe("cú pháp", () => {
  it.each([
    [[]],
    [["nope"]],
    [["call", "b.md"]],
    [["apply", "x.diff", "--force"]],
    [["normalize", "a"]],
    [["split", "a"]],
    [["merge", "a"]],
  ])("%j ⇒ thoát 2 + hướng dẫn", async (argv) => {
    const { d, out, err } = deps(tmp());
    expect(await runCli(argv, d)).toBe(2);
    expect([...out, ...err].join()).toMatch(/npm run orca/);
  });
  it("help ⇒ thoát 0", async () => {
    const { d, out } = deps(tmp());
    expect(await runCli(["help"], d)).toBe(0);
    expect(out[0]).toMatch(/npm run orca/);
  });
});
