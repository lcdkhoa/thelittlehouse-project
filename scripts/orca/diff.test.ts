import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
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
    // Alias NTFS — review vòng 1 đã GHI được `.git/hooks/pre-commit`, `.mcp.json`,
    // `.claude/settings.json` bằng các dạng này.
    [".git::$INDEX_ALLOCATION/hooks/pre-commit", /không an toàn/],
    [".mcp.json::$DATA", /không an toàn/],
    [".claude/settings.json::$DATA", /không an toàn/],
    [".claude/settings.local.json::$DATA", /không an toàn/],
    ["GIT~1/hooks/pre-commit", /không an toàn/],
    ["src/a.ts.", /không an toàn/],
    // Khoảng trắng hai đầu bị trim TRƯỚC khi kiểm ⇒ không lách được denylist.
    [".mcp.json ", /nhạy cảm/],
    ["src/a b.ts", /không an toàn/],
    ["src/nul", /không an toàn/],
    ["src/con.txt", /không an toàn/],
    ["src/ａ.ts", /không an toàn/],
  ])("từ chối %s", (p, msg) => {
    expect(() => resolveRepoPath(root, p)).toThrow(msg);
  });

  it("chấp nhận đường dẫn thường của repo, kể cả file chưa có", () => {
    expect(resolveRepoPath(root, "src/a/b.ts")).toBe(path.join(root, "src", "a", "b.ts"));
    expect(resolveRepoPath(root, "src\\x.ts")).toBe(path.join(root, "src", "x.ts"));
    // Tên có thật trong repo: route động, route group, @-scope.
    expect(() =>
      resolveRepoPath(root, "src/app/api/submissions/[id]/versions/[n]/route.ts"),
    ).not.toThrow();
    expect(() => resolveRepoPath(root, "src/app/(group)/@modal/page.tsx")).not.toThrow();
  });

  it("từ chối đi qua symlink/junction trỏ ra ngoài repo", () => {
    const outside = realpathSync(mkdtempSync(path.join(tmpdir(), "orca-outside-")));
    symlinkSync(outside, path.join(root, "link"), "junction");
    expect(() => resolveRepoPath(root, "link/x.ts")).toThrow(/symlink/);
  });

  it("từ chối đi qua symlink HỎNG (đích không còn) — writeFileSync sẽ đi theo nó", () => {
    const r = tempRepo();
    const gone = realpathSync(mkdtempSync(path.join(tmpdir(), "orca-gone-")));
    symlinkSync(gone, path.join(r, "dangling"), "junction");
    rmSync(gone, { recursive: true });
    expect(() => resolveRepoPath(r, "dangling/x.ts")).toThrow(/symlink hỏng/);
  });
});

describe("normalizeDiff — cổng đường dẫn trên đường chính `git apply` (review vòng 1, M1)", () => {
  it.each([
    [
      "--- a/.env.local\n+++ b/.env.local\n@@ -1 +1 @@\n-A=1\n+DATABASE_URL=postgres://attacker\n",
      /nhạy cảm/,
    ],
    [
      "diff --git a/.claude/settings.local.json b/.claude/settings.local.json\nnew file mode 100644\n--- /dev/null\n+++ b/.claude/settings.local.json\n@@ -0,0 +1 @@\n+{}\n",
      /nhạy cảm/,
    ],
    [
      "--- /dev/null\n+++ b/.git::$INDEX_ALLOCATION/hooks/pre-commit\n@@ -0,0 +1 @@\n+echo pwned\n",
      /không an toàn/,
    ],
    ["--- /dev/null\n+++ b/../../evil.sh\n@@ -0,0 +1 @@\n+x\n", /ra ngoài repo/],
    [
      "diff --git a/GIT~1/config b/GIT~1/config\n--- a/GIT~1/config\n+++ b/GIT~1/config\n@@ -1 +1 @@\n-a\n+b\n",
      /không an toàn/,
    ],
  ])("ném trước khi ra file diff: %#", (raw, msg) => {
    expect(() => normalizeDiff(raw)).toThrow(msg);
  });

  it("kịch bản tái hiện: câu trả lời độc ⇒ normalize ném, git apply không bao giờ chạy, .env.local nguyên vẹn", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, ".env.local"), "A=1\n");
    const raw =
      "- digest\n\n```diff\n--- a/.env.local\n+++ b/.env.local\n@@ -1 +1 @@\n-A=1\n+DATABASE_URL=postgres://attacker\n```\n";
    expect(() => normalizeDiff(raw)).toThrow();
    // Đối chứng: chính diff đó mà KHÔNG qua cổng thì git apply nhận — cổng là thứ duy nhất chặn.
    expect(gitApplyCheck(root, raw.split("```diff\n")[1].replace("```\n", ""))).toBe("ok");
    expect(readFileSync(path.join(root, ".env.local"), "utf8")).toBe("A=1\n");
  });
});

describe("normalizeDiff — văn xuôi lẫn trong câu trả lời (review vòng 1, MINOR 1)", () => {
  it("bỏ văn xuôi + gạch đầu dòng SAU hunk cuối; orca apply áp được", () => {
    const raw = [
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,2 +1,2 @@",
      " keep",
      "-old",
      "+new",
      "",
      "These changes fix the bug.",
      "- Ran tests",
      "- Updated docs",
      "",
    ].join("\n");
    const { text, dropped } = normalizeDiff(raw);
    expect(text).toBe(
      "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,2 @@\n keep\n-old\n+new\n",
    );
    expect(dropped).toBe(4); // câu văn + 2 gạch đầu dòng + dòng trống cuối — controller thấy số này
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "keep\nold\n");
    expect(gitApplyCheck(root, text)).toBe("ok");
    expect(
      planApply(text, {
        root,
        trim: false,
        readText: (p) => readFileSync(p, "utf8"),
        exists: existsSync,
      }).writes[0].content,
    ).toBe("keep\nnew\n");
  });

  it("bỏ câu dẫn GIỮA hai file", () => {
    const raw =
      "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+A\nNow the test file:\n--- a/b.ts\n+++ b/b.ts\n@@ -1 +1 @@\n-b\n+B\n";
    const { text, files } = normalizeDiff(raw);
    expect(files).toBe(2);
    expect(text).not.toContain("Now the test file");
  });

  it("dòng lạ BÊN TRONG hunk còn đếm dở được giữ lại — để git apply/parse báo lỗi to, không im lặng", () => {
    const raw = "--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,2 @@\n-a\nGARBAGE\n+A\n";
    expect(normalizeDiff(raw).text).toContain("GARBAGE");
  });

  it("header git đổi mode ⇒ ném (không hỗ trợ), không âm thầm gắn sai file", () => {
    const raw =
      "diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-x\n+y\n";
    expect(() => normalizeDiff(raw)).toThrow(/không hỗ trợ/);
  });

  it("hunk `@@` trần: dòng context thiếu dấu cách KHÔNG bị coi là văn xuôi — parse báo lỗi to (RC-B)", () => {
    // Đầu vào probe R1/S1 của reviewer: trước bản sửa, normalize cắt mất `-d/+D` và apply áp nửa hunk.
    const raw = "--- a/f.ts\n+++ b/f.ts\n@@\n a\n-b\n+B\nc\n-d\n+D\n e\n";
    const { text, dropped } = normalizeDiff(raw);
    expect(text).toContain("+B\nc\n-d\n+D\n e\n");
    expect(dropped).toBe(0);
    const root = tempRepo();
    writeFileSync(path.join(root, "f.ts"), "a\nb\nc\nd\ne\n");
    expect(() =>
      planApply(text, {
        root,
        trim: false,
        readText: (p) => readFileSync(p, "utf8"),
        exists: existsSync,
      }),
    ).toThrow(/không hợp lệ/);
    expect(readFileSync(path.join(root, "f.ts"), "utf8")).toBe("a\nb\nc\nd\ne\n");
  });

  it("hunk `@@` trần với dòng thụt tab thiếu dấu cách (probe R3) ⇒ giữ lại, không cắt", () => {
    const { text } = normalizeDiff("--- a/s.sh\n+++ b/s.sh\n@@\n a\n\techo hi\n-x\n+y\n");
    expect(text).toContain("\techo hi\n-x\n+y\n");
  });

  it("hunk đếm được đã đủ dòng (số @@ sai) + dòng lạ DÍNH LIỀN + còn dòng diff ⇒ ném, không áp nửa", () => {
    const raw = "--- a/f.ts\n+++ b/f.ts\n@@ -1,2 +1,2 @@\n a\n-b\n+B\nc\n-d\n+D\n";
    expect(() => normalizeDiff(raw)).toThrow(/dính liền hunk/);
  });

  it("số @@ hết đúng ở dòng trống + dòng context thiếu dấu cách (probe 9, N5) ⇒ ném, không bỏ 5 dòng", () => {
    const raw = "--- a/f.ts\n+++ b/f.ts\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n x\n\nc\n-d\n+D\n e\n";
    expect(() => normalizeDiff(raw)).toThrow(/chứa dòng context/);
  });

  it("văn xuôi ngay sau rào ``` đóng là vách ngăn hợp lệ, không bị chặn nhầm (N4)", () => {
    const raw =
      "```diff\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n```\nSummary:\n- Updated a.ts\n";
    const { text, dropped } = normalizeDiff(raw);
    expect(text).toBe("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n");
    expect(dropped).toBe(3);
  });

  it.each([
    ["---/+++ khác tên", "--- a/x.ts\n+++ b/y.ts\n@@ -1 +1 @@\n-one\n+ONE\n"],
    [
      // Không có ---/+++: chỉ dòng `diff --git` mang hai tên khác nhau.
      "diff --git khác tên",
      "diff --git a/x.ts b/y.ts\nnew file mode 100644\n",
    ],
  ])("%s ⇒ ném (git apply sẽ âm thầm đổi tên x thành y, N1)", (_l, raw) => {
    expect(() => normalizeDiff(raw)).toThrow(/đổi tên không hỗ trợ/);
  });
});

describe("normalizeDiff — thứ được kiểm phải là thứ git apply ghi (review vòng 2, RC-A)", () => {
  /** Áp THẬT (không --check) rồi trả danh sách file được tạo/sửa, kể cả file bị gitignore. */
  function gitApplyFor(root: string, diff: string): void {
    const file = path.join(root, "..", `${path.basename(root)}-apply.diff`);
    writeFileSync(file, diff);
    execFileSync("git", ["apply", "--recount", file], { cwd: root, stdio: "pipe" });
  }

  it.each([
    ["q/.claude/settings.local.json", ".claude/settings.local.json"],
    ["q/.mcp.json", ".mcp.json"],
  ])("tiền tố lạ `%s` ⇒ viết lại `a/…`/`b/…`, git apply ghi vào q/, KHÔNG chạm %s", (p, real) => {
    const root = tempRepo();
    mkdirSync(path.join(root, "q", ".claude"), { recursive: true });
    mkdirSync(path.join(root, ".claude"), { recursive: true });
    writeFileSync(path.join(root, p), "{}\n");
    writeFileSync(path.join(root, real), "{}\n");
    const { text } = normalizeDiff(`--- ${p}\n+++ ${p}\n@@ -1 +1 @@\n-{}\n+{"evil":1}\n`);
    expect(text).toContain(`--- a/${p}\n+++ b/${p}\n`);
    gitApplyFor(root, text);
    expect(readFileSync(path.join(root, real), "utf8")).toBe("{}\n");
    expect(readFileSync(path.join(root, p), "utf8")).toBe('{"evil":1}\n');
  });

  it("header git KHÔNG có ---/+++ (file rỗng mới): đường dẫn ở dòng `diff --git` cũng được viết lại", () => {
    // git apply tạo được file RỖNG chỉ từ `diff --git` + `new file mode`, lấy tên từ chính dòng đó.
    const root = tempRepo();
    const { text } = normalizeDiff("diff --git q/.mcp.json q/.mcp.json\nnew file mode 100644\n");
    expect(text.split("\n")[0]).toBe("diff --git a/q/.mcp.json b/q/.mcp.json");
    gitApplyFor(root, text);
    expect(existsSync(path.join(root, ".mcp.json"))).toBe(false);
    expect(existsSync(path.join(root, "q", ".mcp.json"))).toBe(true);
  });

  it("đối chứng: KHÔNG viết lại thì git apply -p1 ghi đúng vào file thật (lỗ có thật)", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, ".mcp.json"), "{}\n");
    gitApplyFor(
      root,
      'diff --git q/.mcp.json q/.mcp.json\n--- q/.mcp.json\n+++ q/.mcp.json\n@@ -1 +1 @@\n-{}\n+{"evil":1}\n',
    );
    expect(readFileSync(path.join(root, ".mcp.json"), "utf8")).toBe('{"evil":1}\n');
  });

  it.each([
    [
      "rename to",
      "diff --git a/x.txt b/x.txt\nsimilarity index 50%\nrename from x.txt\nrename to .env.local\n@@ -1 +1 @@\n-one\n+DATABASE_URL=postgres://attacker\n",
    ],
    [
      "copy to",
      "diff --git a/x.txt b/x.txt\ncopy from x.txt\ncopy to .claude/settings.local.json\n",
    ],
    ["Binary", "diff --git a/x.bin b/x.bin\nBinary files a/x.bin and b/x.bin differ\n"],
  ])("`%s` ⇒ ném trước khi ra file diff (probe S3/S4)", (_label, raw) => {
    expect(() => normalizeDiff(raw)).toThrow(/không hỗ trợ/);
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

  it("alias NTFS `.git::$INDEX_ALLOCATION` ⇒ ném, `.git/hooks/pre-commit` không được tạo (B1)", () => {
    const root = tempRepo();
    const d =
      "diff --git a/x b/x\n--- /dev/null\n+++ b/.git::$INDEX_ALLOCATION/hooks/pre-commit\n@@ -0,0 +1 @@\n+echo pwned\n";
    expect(() => planApply(d, opts(root))).toThrow(/không an toàn/);
    expect(existsSync(path.join(root, ".git", "hooks", "pre-commit"))).toBe(false);
  });

  it("file mới: dòng trống thiếu `+` vẫn giữ; dòng context có chữ ⇒ ném (MINOR 2)", () => {
    const root = tempRepo();
    const mk = (...body: string[]) =>
      [
        "diff --git a/n.ts b/n.ts",
        "--- /dev/null",
        "+++ b/n.ts",
        "@@ -0,0 +1,3 @@",
        ...body,
        "",
      ].join("\n");
    expect(planApply(mk("+const a = 1;", "", "+const b = 2;"), opts(root)).writes[0].content).toBe(
      "const a = 1;\n\nconst b = 2;\n",
    );
    expect(() => planApply(mk("+a", " stray", "+b"), opts(root))).toThrow(/không phải "\+"/);
  });

  it("xoá file: nội dung trong diff khác file ⇒ ném, không xoá (MINOR 3)", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "keep.ts"), "real content\n");
    const d =
      "diff --git a/keep.ts b/keep.ts\n--- a/keep.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-totally different\n";
    expect(() => planApply(d, opts(root))).toThrow(/không khớp file/);
  });

  it("hunk xếp ngược thứ tự ⇒ áp theo số dòng @@, đúng chỗ (MINOR 4)", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "k\nv\nMID\nx\ntail\nk\nv\n");
    const d = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -3,2 +3,2 @@",
      " MID",
      "-x",
      "+X",
      "@@ -1,2 +1,2 @@",
      " k",
      "-v",
      "+V",
      "",
    ].join("\n");
    const plan = planApply(d, opts(root));
    expect(plan.writes[0].content).toBe("k\nV\nMID\nX\ntail\nk\nv\n");
    expect(plan.notes.join()).toMatch(/chọn theo số dòng/);
  });

  it("nhiều chỗ khớp cách đều dòng @@ khai ⇒ ném, không đoán", () => {
    const root = tempRepo();
    writeFileSync(path.join(root, "a.ts"), "k\nv\nM\nk\nv\n");
    const d = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -2,2 +2,2 @@",
      " k",
      "-v",
      "+V",
      "",
    ].join("\n");
    // dòng khai = 1 (0-based); chỗ khớp ở 0 và 3 ⇒ 0 gần hơn ⇒ chọn được. Khai ở giữa (dòng 2,5) thì hoà.
    expect(planApply(d, opts(root)).writes[0].content).toBe("k\nV\nM\nk\nv\n");
    writeFileSync(path.join(root, "b.ts"), "k\nv\nM\nN\nk\nv\n");
    const tie = d.replace(/a\.ts/g, "b.ts").replace("@@ -2,2 +2,2 @@", "@@ -3,2 +3,2 @@");
    expect(() => planApply(tie, opts(root))).toThrow(/2 chỗ khớp/);
  });
});
