/**
 * Công cụ xử lý diff do OrcaRouter trả về (D-475). Output của model là DỮ LIỆU KHÔNG TIN ĐƯỢC:
 * khung diff hay hỏng, và đường dẫn trong `+++ b/<path>` có thể trỏ ra ngoài repo.
 *
 * - `normalizeDiff` — bóc diff khỏi câu trả lời (digest, rào markdown), thêm dòng `diff --git`
 *   khi model KHÔNG viết, giữ nguyên khi model ĐÃ viết (bug 1 của bản D-455 cũ), điền header `@@`
 *   trống của file mới. Chỉ sửa KHUNG, không đổi một dòng +/-/context nào.
 * - `splitDiff` / `mergeDiff` — tách theo loại file, gộp nhiều khối cùng một file.
 * - `planApply` — dự phòng khi `git apply` từ chối: tìm khối cũ theo NGUYÊN VĂN (bắt buộc khớp
 *   DUY NHẤT), rồi theo khoảng trắng hai đầu, rồi (với `trim`) cắt bớt dòng context. Kiểm tra hết
 *   mọi file TRƯỚC khi ghi file nào; mọi đường dẫn đi qua `resolveRepoPath` (bug 2 của D-455).
 */
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

export type DiffHunk = { header: string; lines: string[] };
export type DiffFile =
  | { kind: "create"; path: string; hunks: DiffHunk[] }
  | { kind: "modify"; path: string; hunks: DiffHunk[] }
  | { kind: "delete"; path: string };

export type PlannedWrite = { path: string; abs: string; content: string; created: boolean };
export type ApplyPlan = {
  writes: PlannedWrite[];
  deletes: { path: string; abs: string }[];
  notes: string[];
};

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;

const toLines = (text: string) => text.replace(/\r\n/g, "\n").split("\n");

/** `a/src/x.ts\t2024-01-01` ⇒ `src/x.ts`; `/dev/null` giữ nguyên. */
function headerPath(raw: string): string {
  const p = raw.split("\t")[0].trim();
  if (p === "/dev/null") return p;
  return p.replace(/^[ab]\//, "");
}

/** `--- X` + `+++ Y` + `@@…` — cần cả dòng `@@` để không nhầm dòng xoá `-- comment` (SQL). */
function isFileHeader(lines: string[], i: number): boolean {
  return (
    lines[i].startsWith("--- ") &&
    (lines[i + 1] ?? "").startsWith("+++ ") &&
    (lines[i + 2] ?? "").startsWith("@@")
  );
}

export function normalizeDiff(raw: string): { text: string; files: number } {
  const lines = toLines(raw).filter((l) => !l.startsWith("```"));
  const out: string[] = [];
  // Đã gặp `diff --git` mà chưa gặp cặp `---`/`+++` của nó ⇒ model tự viết khung git, đừng chèn.
  let gitHeaderOpen = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("diff --git ")) {
      out.push(l);
      gitHeaderOpen = true;
      continue;
    }
    if (isFileHeader(lines, i)) {
      const from = headerPath(l.slice(4));
      const to = headerPath(lines[i + 1].slice(4));
      if (!gitHeaderOpen) {
        const target = to === "/dev/null" ? from : to;
        out.push(`diff --git a/${target} b/${target}`);
        if (from === "/dev/null") out.push("new file mode 100644");
        if (to === "/dev/null") out.push("deleted file mode 100644");
      }
      gitHeaderOpen = false;
      out.push(l, lines[i + 1]);
      i++;
      // File MỚI có `@@` trống ⇒ `git apply` tạo file RỖNG mà không báo lỗi (gặp 2026-11-09).
      if (from === "/dev/null" && !HUNK_HEADER.test(lines[i + 1] ?? "")) {
        let n = 0;
        for (
          let k = i + 2;
          k < lines.length && !lines[k].startsWith("diff --git ") && !isFileHeader(lines, k);
          k++
        )
          if (lines[k].startsWith("+")) n++;
        out.push(`@@ -0,0 +1,${n} @@`);
        i++;
      }
      continue;
    }
    out.push(l);
  }
  const first = out.findIndex((l) => l.startsWith("diff --git "));
  if (first < 0)
    throw new Error("Không thấy diff nào trong câu trả lời (không có cặp ---/+++/@@).");
  const body = out.slice(first);
  return {
    text: body.join("\n").replace(/\n*$/, "\n"),
    files: body.filter((l) => l.startsWith("diff --git ")).length,
  };
}

function splitBlocks(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/(?=^diff --git )/m)
    .filter((p) => p.startsWith("diff --git "));
}

/** Phần trước hunk đầu — chỉ đọc header ở đây, không để dòng nội dung đánh lừa. */
function blockHeader(block: string): string {
  const at = block.search(/^@@/m);
  return at < 0 ? block : block.slice(0, at);
}

export function splitDiff(text: string): { created: string; deleted: string[]; modified: string } {
  const created: string[] = [];
  const deleted: string[] = [];
  const modified: string[] = [];
  for (const block of splitBlocks(text)) {
    const head = blockHeader(block);
    if (/^new file mode/m.test(head) || /^--- \/dev\/null/m.test(head)) created.push(block);
    else if (/^deleted file mode/m.test(head) || /^\+\+\+ \/dev\/null/m.test(head))
      deleted.push(block.match(/^diff --git a\/(\S+)/)?.[1] ?? "");
    else modified.push(block);
  }
  return { created: created.join(""), deleted, modified: modified.join("") };
}

export function mergeDiff(text: string): { text: string; files: number } {
  const order: string[] = [];
  const map = new Map<string, { head: string; hunks: string[] }>();
  for (const block of splitBlocks(text)) {
    const key = block.split("\n")[0];
    const head = blockHeader(block);
    const hunks = block.slice(head.length);
    if (!map.has(key)) {
      map.set(key, { head, hunks: [] });
      order.push(key);
    }
    if (hunks) map.get(key)!.hunks.push(hunks.endsWith("\n") ? hunks : `${hunks}\n`);
  }
  return {
    text: order.map((k) => map.get(k)!.head + map.get(k)!.hunks.join("")).join(""),
    files: order.length,
  };
}

/** Đọc diff ĐÃ normalize. Trong hunk, `--- `/`+++ ` là NỘI DUNG; chỉ `diff --git` mở file mới. */
export function parseDiff(text: string): DiffFile[] {
  const lines = toLines(text);
  const files: DiffFile[] = [];
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i++;
  if (i < lines.length && !lines[i].startsWith("diff --git "))
    throw new Error(
      `Diff chưa normalize (dòng ${i + 1} không phải "diff --git"). Chạy "orca normalize" trước.`,
    );

  while (i < lines.length) {
    if (lines[i].trim() === "") {
      i++;
      continue;
    }
    const start = i;
    i++;
    let from: string | undefined;
    let to: string | undefined;
    while (i < lines.length && !lines[i].startsWith("@@") && !lines[i].startsWith("diff --git ")) {
      const l = lines[i];
      if (/^(rename|copy) (from|to) |^similarity index |^GIT binary patch|^Binary files /.test(l))
        throw new Error(`${lines[start]}: đổi tên/nhị phân không hỗ trợ — dùng git apply.`);
      if (l.startsWith("--- ")) from = headerPath(l.slice(4));
      else if (l.startsWith("+++ ")) to = headerPath(l.slice(4));
      i++;
    }
    if (!from || !to) throw new Error(`${lines[start]}: thiếu dòng ---/+++.`);
    const hunks: DiffHunk[] = [];
    while (i < lines.length && !lines[i].startsWith("diff --git ")) {
      const l = lines[i];
      if (l.startsWith("@@")) hunks.push({ header: l, lines: [] });
      else if (l.startsWith("\\")) {
        // "\ No newline at end of file" — bỏ qua.
      } else if (hunks.length === 0)
        throw new Error(`Dòng ${i + 1}: nội dung trước hunk đầu: ${l.slice(0, 60)}`);
      else if (l === "")
        hunks.at(-1)!.lines.push(" "); // model hay bỏ dấu cách của dòng context trống
      else if (l[0] === " " || l[0] === "+" || l[0] === "-") hunks.at(-1)!.lines.push(l);
      else throw new Error(`Dòng ${i + 1} không hợp lệ trong hunk: ${l.slice(0, 60)}`);
      i++;
    }
    // Dòng context trống ở CUỐI hunk thường là dòng trống cuối câu trả lời ⇒ bỏ.
    for (const h of hunks) while (h.lines.at(-1) === " ") h.lines.pop();

    if (from === "/dev/null" && to === "/dev/null")
      throw new Error(`${lines[start]}: cả hai phía là /dev/null.`);
    if (from === "/dev/null") files.push({ kind: "create", path: to, hunks });
    else if (to === "/dev/null") files.push({ kind: "delete", path: from });
    else if (from !== to) throw new Error(`${lines[start]}: đổi tên ${from} → ${to} không hỗ trợ.`);
    else files.push({ kind: "modify", path: to, hunks });
  }
  return files;
}

const DENIED_SEGMENTS = new Set([".git", "node_modules"]);
const DENIED_FILES = new Set([".mcp.json", ".claude/settings.json", ".claude/settings.local.json"]);

/**
 * Đường dẫn tương đối trong repo ⇒ đường dẫn tuyệt đối, hoặc NÉM. Chặn: tuyệt đối, `..` ra ngoài,
 * symlink trỏ ra ngoài, `.git/`, `node_modules/`, `.env*`, khoá (`*.pem`, `*.key`) và file cấu
 * hình quyền của agent. So không phân biệt hoa thường (NTFS).
 */
export function resolveRepoPath(root: string, rel: string): string {
  const raw = rel.trim();
  if (!raw) throw new Error("Đường dẫn rỗng.");
  if (path.isAbsolute(raw) || path.win32.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw))
    throw new Error(`Từ chối đường dẫn tuyệt đối: ${raw}`);
  const norm = path.posix.normalize(raw.replace(/\\/g, "/"));
  if (norm === ".." || norm.startsWith("../"))
    throw new Error(`Từ chối đường dẫn ra ngoài repo: ${raw}`);
  const lower = norm.toLowerCase();
  const segs = lower.split("/");
  const base = segs.at(-1) ?? "";
  if (segs.some((s) => DENIED_SEGMENTS.has(s)))
    throw new Error(`Từ chối đường dẫn được bảo vệ: ${raw}`);
  if (base.startsWith(".env") || /\.(pem|key)$/.test(base) || DENIED_FILES.has(lower))
    throw new Error(`Từ chối file nhạy cảm: ${raw}`);

  const rootReal = realpathSync(root);
  const abs = path.resolve(rootReal, norm);
  // Symlink: đi lên tới tổ tiên đầu tiên có thật, realpath của nó phải còn nằm trong repo.
  let probe = abs;
  while (!existsSync(probe)) probe = path.dirname(probe);
  const inside = path.relative(rootReal, realpathSync(probe));
  if (inside.startsWith("..") || path.isAbsolute(inside))
    throw new Error(`Từ chối đường dẫn đi qua symlink ra ngoài repo: ${raw}`);
  return abs;
}

function findAll(
  fileLines: string[],
  old: string[],
  from: number,
  eq: (a: string, b: string) => boolean,
): number[] {
  const hits: number[] = [];
  for (let s = from; s + old.length <= fileLines.length; s++) {
    let ok = true;
    for (let k = 0; k < old.length; k++)
      if (!eq(fileLines[s + k], old[k])) {
        ok = false;
        break;
      }
    if (ok) hits.push(s);
  }
  return hits;
}

/** Khớp theo khoảng trắng hai đầu vẫn giữ dòng context GỐC của file, chỉ lấy dòng `+` từ model. */
function replacement(fileLines: string[], at: number, hunkLines: string[]): string[] {
  const out: string[] = [];
  let k = at;
  for (const l of hunkLines) {
    if (l[0] === "+") out.push(l.slice(1));
    else if (l[0] === "-") k++;
    else out.push(fileLines[k++]);
  }
  return out;
}

type ReadText = (abs: string) => string;

export function planApply(
  text: string,
  opts: { root: string; trim: boolean; readText: ReadText; exists: (abs: string) => boolean },
): ApplyPlan {
  const files = parseDiff(text);
  const seen = new Set<string>();
  const plan: ApplyPlan = { writes: [], deletes: [], notes: [] };
  for (const f of files) {
    const abs = resolveRepoPath(opts.root, f.path);
    const key = abs.toLowerCase();
    if (seen.has(key)) throw new Error(`${f.path}: xuất hiện nhiều lần — chạy "orca merge" trước.`);
    seen.add(key);

    if (f.kind === "delete") {
      if (!opts.exists(abs)) throw new Error(`${f.path}: file cần xoá không tồn tại.`);
      plan.deletes.push({ path: f.path, abs });
      continue;
    }
    if (f.kind === "create") {
      if (opts.exists(abs)) throw new Error(`${f.path}: file mới đã tồn tại.`);
      const body = f.hunks.flatMap((h) =>
        h.lines.filter((l) => l[0] === "+").map((l) => l.slice(1)),
      );
      plan.writes.push({ path: f.path, abs, content: `${body.join("\n")}\n`, created: true });
      continue;
    }
    if (!opts.exists(abs)) throw new Error(`${f.path}: file cần sửa không tồn tại.`);
    const raw = opts.readText(abs);
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    let fl = raw.replace(/\r\n/g, "\n").split("\n");
    let from = 0;
    f.hunks.forEach((h, idx) => {
      const lines = [...h.lines];
      const label = `${f.path} hunk #${idx + 1}`;
      const oldOf = (ls: string[]) => ls.filter((l) => l[0] !== "+").map((l) => l.slice(1));
      if (oldOf(lines).length === 0)
        throw new Error(`${label}: không có dòng context/xoá — không định vị được.`);

      let hits = findAll(fl, oldOf(lines), from, (a, b) => a === b);
      if (hits.length === 0) {
        hits = findAll(fl, oldOf(lines), from, (a, b) => a.trim() === b.trim());
        if (hits.length === 1)
          plan.notes.push(`${label}: khớp sau khi bỏ khoảng trắng hai đầu — chạy prettier.`);
      }
      let trimmed = 0;
      while (opts.trim && hits.length !== 1) {
        if (lines.at(-1)?.[0] === " ") lines.pop();
        else if (lines[0]?.[0] === " ") lines.shift();
        else break;
        trimmed++;
        if (oldOf(lines).length === 0) break;
        hits = findAll(fl, oldOf(lines), from, (a, b) => a === b);
      }
      if (hits.length !== 1 || oldOf(lines).length === 0)
        throw new Error(
          `${label}: ${hits.length} chỗ khớp (cần đúng 1). Dòng cũ đầu tiên: ${JSON.stringify(oldOf(h.lines)[0])}`,
        );
      if (trimmed) plan.notes.push(`${label}: đã cắt ${trimmed} dòng context.`);
      const at = hits[0];
      const neu = replacement(fl, at, lines);
      fl = [...fl.slice(0, at), ...neu, ...fl.slice(at + oldOf(lines).length)];
      from = at + neu.length;
    });
    plan.writes.push({ path: f.path, abs, content: fl.join(eol), created: false });
  }
  return plan;
}
