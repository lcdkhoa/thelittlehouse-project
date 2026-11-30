import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeDiff, normalizeDiff, parseDiff, planApply, resolveRepoPath, splitDiff } from "./diff";

/**
 * Bản D-455 có 80 test xanh mà không test nào đỏ được vì input tự dựng. Ở đây khung diff lấy từ
 * câu trả lời THẬT của OrcaRouter (`fixtures/model-*.txt`), và trọng tài là `git apply` thật —
 * không phải parser của chính file đang test.
 */

const FIX = path.join(__dirname, "fixtures");
const fixture = (name: string) => readFileSync(path.join(FIX, name), "utf8");

function tempRepo(): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "orca-diff-")));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: dir });
  return dir;
}

/** Dựng file gốc từ phía CŨ của từng hunk, đặt đúng số dòng `@@ -a`, chỗ trống điền dòng giả. */
function seedBaseFiles(root: string, normalized: string): void {
  for (const block of normalized.split(/(?=^diff --git )/m)) {
    const to = block.match(/^\+\+\+ b\/(.+)$/m)?.[1];
    if (!to || /^--- \/dev\/null/m.test(block)) continue;
    const lines: string[] = [];
    for (const hunk of block.split(/(?=^@@ )/m).slice(1)) {
      const start = Number(hunk.match(/^@@ -(\d+)/)![1]);
      while (lines.length < start - 1) lines.push(`// filler ${lines.length + 1}`);
      const body = hunk.replace(/\n+$/, "").split("\n").slice(1);
      for (const l of body) {
        // Dòng trống trần (model bỏ dấu cách) là context trống — git apply cũng hiểu vậy.
        if (l.startsWith("-") || l.startsWith(" ")) lines.push(l.slice(1));
        else if (l === "") lines.push("");
      }
    }
    // KHÔNG thêm dòng đuôi: hunk không có context phía sau thì git apply đòi nó khớp ở CUỐI file.
    mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
    writeFileSync(path.join(root, to), `${lines.join("\n")}\n`);
  }
}

function gitApplyCheck(root: string, diff: string): string {
  const file = path.join(root, "..", `${path.basename(root)}.diff`);
  writeFileSync(file, diff);
  try {
    execFileSync("git", ["apply", "--check", "--recount", file], { cwd: root, stdio: "pipe" });
    return "ok";
  } catch (err) {
    return String((err as { stderr?: Buffer }).stderr ?? err);
  }
}

describe("normalizeDiff — câu trả lời thật kiểu thường (không có `diff --git`)", () => {
  const raw = fixture("model-plain-diff.txt");

  it("bỏ digest + rào markdown, thêm `diff --git` cho từng file", () => {
    const { text, files } = normalizeDiff(raw);
    expect(files).toBe(3);
    expect(
      text.startsWith(
        "diff --git a/prisma/migrations/20261125120000_resync_backfilled_versions/migration.sql",
      ),
    ).toBe(true);
    expect(text).not.toContain("```");
    expect(text).not.toContain("**Fix 1**");
    expect(text.match(/^new file mode 100644$/gm)).toHaveLength(1);
  });

  it("git apply thật chấp nhận kết quả", () => {
    const root = tempRepo();
    const { text } = normalizeDiff(raw);
    seedBaseFiles(root, text);
    expect(gitApplyCheck(root, text)).toBe("ok");
  });

  it("không normalize thì git apply --recount từ chối (fixture thật sự cần bước này)", () => {
    const root = tempRepo();
    const { text } = normalizeDiff(raw);
    seedBaseFiles(root, text);
    const bare = raw
      .split("\n")
      .filter((l) => !l.startsWith("```"))
      .join("\n");
    expect(gitApplyCheck(root, bare.slice(bare.indexOf("--- /dev/null")))).not.toBe("ok");
  });
});

describe("normalizeDiff — câu trả lời thật kiểu git (đã có `diff --git` + `new file mode`)", () => {
  const raw = fixture("model-git-diff.txt");

  it("giữ nguyên header, không chèn thêm dòng `diff --git` (bug 1 của D-455)", () => {
    const { text, files } = normalizeDiff(raw);
    expect(files).toBe(raw.match(/^diff --git /gm)!.length);
    expect(text.match(/^new file mode/gm)).toHaveLength(1);
    expect(text.replace(/\n$/, "")).toBe(raw.replace(/\r\n/g, "\n").replace(/\n*$/, ""));
  });

  it("git apply thật chấp nhận kết quả", () => {
    const root = tempRepo();
    const { text } = normalizeDiff(raw);
    seedBaseFiles(root, text);
    expect(gitApplyCheck(root, text)).toBe("ok");
  });
});

describe("normalizeDiff — khung hỏng", () => {
  it("dòng xoá `-- x` + dòng thêm `++ y` liền nhau KHÔNG bị đọc thành header file", () => {
    const raw = [
      "--- a/q.sql",
      "+++ b/q.sql",
      "@@ -1,3 +1,3 @@",
      " SELECT 1;",
      "--- old comment",
      "+++ new",
      " SELECT 2;",
      "",
    ].join("\n");
    const { text, files } = normalizeDiff(raw);
    expect(files).toBe(1);
    expect(parseDiff(text)).toEqual([
      {
        kind: "modify",
        path: "q.sql",
        hunks: [
          {
            header: "@@ -1,3 +1,3 @@",
            lines: [" SELECT 1;", "--- old comment", "+++ new", " SELECT 2;"],
          },
        ],
      },
    ]);
  });

  it("file mới có `@@` trống ⇒ điền `@@ -0,0 +1,N @@`, git apply tạo file đủ dòng", () => {
    const raw = [
      "--- /dev/null",
      "+++ b/src/new.ts",
      "@@",
      "+a",
      "+b",
      "+c",
      "--- a/x.ts",
      "+++ b/x.ts",
      "@@ -1 +1 @@",
      "-x",
      "+y",
      "",
    ].join("\n");
    const { text } = normalizeDiff(raw);
    expect(text).toContain("+++ b/src/new.ts\n@@ -0,0 +1,3 @@\n+a\n+b\n+c\n");
    const root = tempRepo();
    writeFileSync(path.join(root, "x.ts"), "x\n");
    expect(gitApplyCheck(root, text)).toBe("ok");
  });

  it("file bị xoá ⇒ header lấy đường dẫn phía a/ và có `deleted file mode`", () => {
    const { text } = normalizeDiff("--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n");
    expect(text.split("\n").slice(0, 2)).toEqual([
      "diff --git a/old.ts b/old.ts",
      "deleted file mode 100644",
    ]);
  });

  it("đường dẫn có hậu tố tab-timestamp ⇒ bỏ hậu tố", () => {
    const { text } = normalizeDiff(
      "--- a/x.ts\t2026-01-01\n+++ b/x.ts\t2026-01-01\n@@ -1 +1 @@\n-x\n+y\n",
    );
    expect(text.split("\n")[0]).toBe("diff --git a/x.ts b/x.ts");
  });

  it("không có diff ⇒ ném, không ghi ra dòng cuối của digest", () => {
    expect(() => normalizeDiff("- digest only\n- no diff")).toThrow(/Không thấy diff/);
  });
});

describe("splitDiff / mergeDiff", () => {
  const diff = [
    "diff --git a/n.ts b/n.ts",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/n.ts",
    "@@ -0,0 +1 @@",
    "+n",
    "diff --git a/d.ts b/d.ts",
    "deleted file mode 100644",
    "--- a/d.ts",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-d",
    "diff --git a/m.ts b/m.ts",
    "--- a/m.ts",
    "+++ b/m.ts",
    "@@ -1 +1 @@",
    "-a",
    "+b",
    "diff --git a/m.ts b/m.ts",
    "--- a/m.ts",
    "+++ b/m.ts",
    "@@ -9 +9 @@",
    "-c",
    "+d",
    "",
  ].join("\n");

  it("tách theo loại, chỉ đọc header (dòng nội dung `--- /dev/null` không đánh lừa)", () => {
    const r = splitDiff(
      diff + "diff --git a/z.ts b/z.ts\n--- a/z.ts\n+++ b/z.ts\n@@ -1 +1 @@\n--- /dev/null\n+x\n",
    );
    expect(r.created).toContain("+++ b/n.ts");
    expect(r.deleted).toEqual(["d.ts"]);
    expect(r.modified.match(/^diff --git /gm)).toHaveLength(3);
    expect(r.modified).toContain("a/z.ts");
  });

  it("gộp hai khối cùng file thành một, giữ thứ tự hunk", () => {
    const r = mergeDiff(diff);
    expect(r.files).toBe(3);
    expect(r.text.match(/^diff --git a\/m\.ts/gm)).toHaveLength(1);
    expect(r.text).toContain("@@ -1 +1 @@\n-a\n+b\n@@ -9 +9 @@\n-c\n+d\n");
  });
});

describe("parseDiff", () => {
  it("từ chối diff chưa normalize", () => {
    expect(() => parseDiff("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n")).toThrow(/chưa normalize/);
  });
  it("từ chối đổi tên", () => {
    expect(() => parseDiff("diff --git a/x b/y\nrename from x\nrename to y\n")).toThrow(/đổi tên/);
    expect(() => parseDiff("diff --git a/x b/y\n--- a/x\n+++ b/y\n@@ -1 +1 @@\n-a\n+b\n")).toThrow(
      /đổi tên/,
    );
  });
  it("dòng lạ trong hunk ⇒ ném kèm số dòng", () => {
    expect(() =>
      parseDiff("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\nGARBAGE\n"),
    ).toThrow(/Dòng 6/);
  });
  it("thiếu ---/+++ ⇒ ném", () => {
    expect(() => parseDiff("diff --git a/x b/x\nindex 1..2\n")).toThrow(/thiếu dòng/);
  });
});

describe("resolveRepoPath — output của model là dữ liệu không tin được (bug 2 của D-455)", () => {
  const root = tempRepo();

  it.each([
    ["/etc/passwd", /tuyệt đối/],
    ["C:\\Windows\\x.txt", /tuyệt đối/],
    ["C:x.txt", /tuyệt đối/],
    ["../../evil.txt", /Từ chối đường dẫn ra ngoài repo/],
    ["src/../../evil.txt", /Từ chối đường dẫn ra ngoài repo/],
    [".git/hooks/pre-commit", /bảo vệ/],
    ["sub/.GIT/config", /bảo vệ/],
    ["node_modules/x/index.js", /bảo vệ/],
    [".env.local", /nhạy cảm/],
    ["src/.env", /nhạy cảm/],
    ["certs/server.PEM", /nhạy cảm/],
    [".claude/settings.json", /nhạy cảm/],
    [".Claude/Settings.Local.json", /nhạy cảm/],
    [".mcp.json", /nhạy cảm/],
    ["  ", /rỗng/],
  ])("từ chối %s", (p, msg) => {
    expect(() => resolveRepoPath(root, p)).toThrow(msg);
  });

  it("chấp nhận đường dẫn thường, kể cả file chưa có", () => {
    expect(resolveRepoPath(root, "src/a/b.ts")).toBe(path.join(root, "src", "a", "b.ts"));
    expect(resolveRepoPath(root, "src\\x.ts")).toBe(path.join(root, "src", "x.ts"));
  });

  it("từ chối đi qua symlink/junction trỏ ra ngoài repo", () => {
    const outside = realpathSync(mkdtempSync(path.join(tmpdir(), "orca-outside-")));
    symlinkSync(outside, path.join(root, "link"), "junction");
    expect(() => resolveRepoPath(root, "link/x.ts")).toThrow(/symlink/);
  });
});

describe("planApply", () => {
  const opts = (root: string, trim = false) => ({
    root,
    trim,
    readText: (abs: string) => readFileSync(abs, "utf8"),
    exists: existsSync,
  });
  const mod = (p: string, ...hunk: string[]) =>
    [`diff --git a/${p} b/${p}`, `--- a/${p}`, `+++ b/${p}`, "@@", ...hunk, ""].join("\n");

  it("khớp nguyên văn, giữ CRLF của file", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "one\r\ntwo\r\nthree\r\n");
    const plan = planApply(mod("a.ts", " one", "-two", "+TWO", " three"), opts(root));
    expect(plan.writes).toEqual([
      {
        path: "a.ts",
        abs: path.join(root, "a.ts"),
        content: "one\r\nTWO\r\nthree\r\n",
        created: false,
      },
    ]);
  });

  it("lệch thụt lề ⇒ khớp theo trim, GIỮ dòng context gốc, ghi chú chạy prettier", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "function f() {\n    const a = 1;\n    return a;\n}\n");
    const plan = planApply(
      mod("a.ts", " function f() {", "   const a = 1;", "-  return a;", "+  return a + 1;", " }"),
      opts(root),
    );
    // Dòng context `const a` giữ 4 dấu cách của FILE, không lấy 2 dấu cách của model.
    expect(plan.writes[0].content).toBe("function f() {\n    const a = 1;\n  return a + 1;\n}\n");
    expect(plan.notes.join()).toMatch(/prettier/);
  });

  it("khớp nhiều chỗ ⇒ ném; --trim cắt context để còn đúng 1", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "x\nb\ny\nb\nz\n");
    const d = mod("a.ts", " b", "+B", " WRONG");
    expect(() => planApply(d, opts(root))).toThrow(/0 chỗ khớp/);
    expect(() => planApply(d, opts(root, true))).toThrow(/2 chỗ khớp/);
    const plan = planApply(mod("a.ts", " y", " b", "+B", " WRONG"), opts(root, true));
    expect(plan.writes[0].content).toBe("x\nb\ny\nb\nB\nz\n");
    expect(plan.notes.join()).toMatch(/cắt 1 dòng/);
  });

  it("hunk sau chỉ tìm từ sau hunk trước (khối `k/v` phía trên không làm nó mơ hồ)", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "k\nv\nMARK\nx\nk\nv\n");
    const d = [
      `diff --git a/a.ts b/a.ts`,
      `--- a/a.ts`,
      `+++ b/a.ts`,
      "@@",
      " MARK",
      "-x",
      "+X",
      "@@",
      " k",
      "-v",
      "+2",
      "",
    ].join("\n");
    expect(planApply(d, opts(root)).writes[0].content).toBe("k\nv\nMARK\nX\nk\n2\n");
  });

  it("hunk chỉ có dòng thêm ⇒ ném (không định vị được)", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "a\n");
    expect(() => planApply(mod("a.ts", "+x"), opts(root))).toThrow(/không định vị/);
  });

  it("tạo / xoá / trùng file / file đã có", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "gone.ts"), "x\n");
    const create =
      "diff --git a/n/new.ts b/n/new.ts\n--- /dev/null\n+++ b/n/new.ts\n@@ -0,0 +1,2 @@\n+a\n+b\n";
    const del = "diff --git a/gone.ts b/gone.ts\n--- a/gone.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n";
    const plan = planApply(create + del, opts(root));
    expect(plan.writes).toEqual([
      { path: "n/new.ts", abs: path.join(root, "n", "new.ts"), content: "a\nb\n", created: true },
    ]);
    expect(plan.deletes).toEqual([{ path: "gone.ts", abs: path.join(root, "gone.ts") }]);
    expect(() => planApply(create + create, opts(root))).toThrow(/nhiều lần/);
    writeFileSync(path.join(root, "n.ts"), "");
    expect(() => planApply(create.replace(/n\/new\.ts/g, "n.ts"), opts(root))).toThrow(
      /đã tồn tại/,
    );
  });

  it("`+++ b/../../evil` ⇒ ném trước khi đọc/ghi gì", () => {
    const root = tempRepo();
    const d = "diff --git a/x b/x\n--- /dev/null\n+++ b/../../evil.txt\n@@ -0,0 +1 @@\n+pwned\n";
    expect(() => planApply(d, opts(root))).toThrow(/ra ngoài repo/);
  });
});
