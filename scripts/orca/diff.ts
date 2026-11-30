/**
 * Công cụ xử lý diff do OrcaRouter trả về (D-475). Output của model là DỮ LIỆU KHÔNG TIN ĐƯỢC:
 * khung diff hay hỏng, và đường dẫn trong `+++ b/<path>` có thể trỏ ra ngoài repo hoặc vào file
 * được bảo vệ.
 *
 * - `normalizeDiff` — bóc diff khỏi câu trả lời (digest, rào markdown, văn xuôi giữa/cuối), thêm
 *   dòng `diff --git` khi model KHÔNG viết, giữ nguyên khi model ĐÃ viết (bug 1 của D-455), điền
 *   header `@@` trống của file mới, và **ném nếu có đường dẫn bị cấm** — vì đường chính sau bước
 *   này là `git apply`, vốn ghi được `.env.local` hay `.claude/settings.local.json` (review vòng 1).
 * - `splitDiff` / `mergeDiff` — tách theo loại file, gộp nhiều khối cùng một file.
 * - `planApply` — dự phòng khi `git apply` từ chối. Kiểm tra hết mọi file TRƯỚC khi ghi file nào.
 * - `assertSafeRelPath` / `resolveRepoPath` — cổng đường dẫn chung cho đọc (gửi đi) và ghi.
 */
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";

export type DiffHunk = { header: string; lines: string[] };
export type DiffFile =
  | { kind: "create"; path: string; hunks: DiffHunk[] }
  | { kind: "modify"; path: string; hunks: DiffHunk[] }
  | { kind: "delete"; path: string; hunks: DiffHunk[] };

export type PlannedWrite = { path: string; abs: string; content: string; created: boolean };
export type ApplyPlan = {
  writes: PlannedWrite[];
  deletes: { path: string; abs: string }[];
  notes: string[];
};

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/;

const toLines = (text: string) => text.replace(/\r\n/g, "\n").split("\n");

// ─── Cổng đường dẫn ──────────────────────────────────────────────────────────

/**
 * Allowlist ASCII cho TỪNG đoạn đường dẫn (đo 2026-11-30: repo chỉ dùng `[A-Za-z0-9_.-@[]]`; thêm
 * `()` cho route group của Next). Allowlist chứ không denylist vì NTFS có alias nằm DƯỚI phép so
 * chuỗi: `.git::$INDEX_ALLOCATION`, `settings.json::$DATA` (stream), `GIT~1` (tên 8.3) — review
 * vòng 1 đã ghi được `.git/hooks/pre-commit` bằng chúng.
 */
const SAFE_SEGMENT = /^[A-Za-z0-9_.\-@[\]()]+$/;
const SHORT_NAME = /~\d/;
const DEVICE_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
const DENIED_SEGMENTS = new Set([".git", "node_modules"]);
const DENIED_FILES = new Set([".mcp.json", ".claude/settings.json", ".claude/settings.local.json"]);

/** Kiểm thuần chuỗi (không chạm đĩa). Trả đường dẫn POSIX đã chuẩn hoá, hoặc NÉM. */
export function assertSafeRelPath(rel: string): string {
  const raw = rel.trim();
  if (!raw) throw new Error("Đường dẫn rỗng.");
  if (path.isAbsolute(raw) || path.win32.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw))
    throw new Error(`Từ chối đường dẫn tuyệt đối: ${raw}`);
  const norm = path.posix.normalize(raw.replace(/\\/g, "/"));
  if (norm === ".." || norm.startsWith("../"))
    throw new Error(`Từ chối đường dẫn ra ngoài repo: ${raw}`);
  const segs = norm.split("/");
  for (const s of segs)
    if (!SAFE_SEGMENT.test(s) || s.endsWith(".") || SHORT_NAME.test(s) || DEVICE_NAME.test(s))
      throw new Error(
        `Từ chối tên không an toàn "${s}" trong ${raw} (chỉ nhận A-Z a-z 0-9 _ . - @ [ ] ( ); ` +
          "không `:`, không `~số`, không chấm cuối). File hợp lệ có tên lạ ⇒ áp tay sau khi đọc diff.",
      );
  const lower = norm.toLowerCase();
  const lowerSegs = lower.split("/");
  const base = lowerSegs.at(-1) ?? "";
  if (lowerSegs.some((s) => DENIED_SEGMENTS.has(s)))
    throw new Error(`Từ chối đường dẫn được bảo vệ: ${raw}`);
  if (base.startsWith(".env") || /\.(pem|key)$/.test(base) || DENIED_FILES.has(lower))
    throw new Error(`Từ chối file nhạy cảm: ${raw}`);
  return norm;
}

/**
 * `assertSafeRelPath` + kiểm đĩa: tổ tiên gần nhất có thật (kể cả symlink hỏng — `lstat`) phải có
 * realpath nằm trong repo. Symlink hỏng thì `realpath` ném ⇒ từ chối (nếu không, `writeFileSync`
 * sẽ đi theo link ra ngoài).
 */
export function resolveRepoPath(root: string, rel: string): string {
  const norm = assertSafeRelPath(rel);
  const rootReal = realpathSync(root);
  const abs = path.resolve(rootReal, norm);
  let probe = abs;
  while (!lstatSync(probe, { throwIfNoEntry: false })) probe = path.dirname(probe);
  let real: string;
  try {
    real = realpathSync(probe);
  } catch {
    throw new Error(`Từ chối đường dẫn đi qua symlink hỏng: ${rel}`);
  }
  const inside = path.relative(rootReal, real);
  if (inside.startsWith("..") || path.isAbsolute(inside))
    throw new Error(`Từ chối đường dẫn đi qua symlink ra ngoài repo: ${rel}`);
  return abs;
}

// ─── normalize ───────────────────────────────────────────────────────────────

/** `a/src/x.ts\t2024-01-01` ⇒ `src/x.ts`; `/dev/null` giữ nguyên. */
function headerPath(raw: string): string {
  const p = raw.split("\t")[0].trim();
  if (p === "/dev/null") return p;
  return p.replace(/^[ab]\//, "");
}

/** `diff --git a/X b/Y` ⇒ [X, Y]. Tên có dấu cách / ngoặc kép thì regex không khớp ⇒ ném. */
function gitHeaderPaths(line: string): [string, string] {
  const m = line.match(/^diff --git (\S+) (\S+)\s*$/);
  if (!m) throw new Error(`Không đọc được header: ${line.slice(0, 120)}`);
  return [headerPath(m[1]), headerPath(m[2])];
}

/** `--- X` + `+++ Y` + `@@…` — cần cả dòng `@@` để không nhầm dòng xoá `-- comment` (SQL). */
function isFileHeader(lines: string[], i: number): boolean {
  return (
    lines[i].startsWith("--- ") &&
    (lines[i + 1] ?? "").startsWith("+++ ") &&
    (lines[i + 2] ?? "").startsWith("@@")
  );
}

/** Dòng hợp lệ của khung git, ngoài thân hunk. */
/** Dòng khung git được giữ (không mang đường dẫn). */
const GIT_META = /^(index |new file mode|deleted file mode)/;
/**
 * Khung git mà `git apply` dùng làm ĐÍCH ghi mà không qua `---`/`+++` (`rename to .env.local`,
 * `copy to .claude/settings.local.json` — review vòng 2 tái hiện được), cộng đổi mode / nhị phân.
 * `orca apply` vốn không hỗ trợ ⇒ ném luôn, cần thì owner áp tay.
 */
const UNSUPPORTED_META =
  /^(old mode|new mode|similarity index|dissimilarity index|rename (from|to)|copy (from|to)|Binary files|GIT binary patch)/;

const checkPath = (p: string) => {
  if (p !== "/dev/null") assertSafeRelPath(p);
};
/**
 * Header VIẾT LẠI về dạng chuẩn từ đường dẫn đã kiểm: `git apply -p1` bỏ thành phần đầu của BẤT KỲ
 * đường dẫn nào, nên `--- q/.mcp.json` sẽ ghi `.mcp.json` trong khi phép kiểm thấy `q/.mcp.json`.
 * Viết lại thành `a/q/.mcp.json` ⇒ thứ được kiểm và thứ được ghi là MỘT (review vòng 2, RC-A).
 */
const side = (prefix: "a" | "b", p: string) => (p === "/dev/null" ? p : `${prefix}/${p}`);

export function normalizeDiff(raw: string): { text: string; files: number; dropped: number } {
  // Bỏ rào markdown, nhưng nhớ chỗ có rào: rào đóng cũng là một vách ngăn như dòng trống, văn
  // xuôi ngay sau nó không "dính liền hunk" (review vòng 3, N4).
  const lines: string[] = [];
  const afterFence: boolean[] = [];
  let fence = false;
  for (const l of toLines(raw)) {
    if (l.startsWith("```")) {
      fence = true;
      continue;
    }
    lines.push(l);
    afterFence.push(fence);
    fence = false;
  }
  const out: string[] = [];
  // `diff --git` model tự viết mà chưa gặp cặp `---`/`+++` của nó ⇒ đừng chèn thêm header.
  let openGit: [string, string] | null = null;
  // Hunk có header đếm được: còn bao nhiêu dòng cũ/mới. Hết ⇒ văn xuôi phía sau có thể bỏ.
  let oldLeft = 0;
  let newLeft = 0;
  // Header `@@` trần (không đếm được) ⇒ KHÔNG BAO GIỜ bỏ dòng: để parse/git apply báo lỗi to
  // thay vì áp nửa hunk (review vòng 2, RC-B).
  let bareHunk = false;
  let prose = false;
  let proseAfterBlank = false;
  let seenDiff = false;
  let dropped = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (UNSUPPORTED_META.test(l))
      throw new Error(
        `Dòng ${i + 1}: "${l.slice(0, 60)}" — đổi tên/sao chép/đổi mode/nhị phân không hỗ trợ (git apply ghi theo đích của nó mà không qua cổng đường dẫn). Áp tay sau khi đọc diff.`,
      );
    if (l.startsWith("diff --git ")) {
      openGit = gitHeaderPaths(l);
      openGit.forEach(checkPath);
      if (openGit[0] !== openGit[1])
        throw new Error(
          `Dòng ${i + 1}: hai phía khác tên (${openGit[0]} → ${openGit[1]}) — đổi tên không hỗ trợ.`,
        );
      out.push(`diff --git ${side("a", openGit[0])} ${side("b", openGit[1])}`);
      seenDiff = true;
      prose = bareHunk = false;
      oldLeft = newLeft = 0;
      continue;
    }
    if (isFileHeader(lines, i)) {
      const from = headerPath(l.slice(4));
      const to = headerPath(lines[i + 1].slice(4));
      checkPath(from);
      checkPath(to);
      // `--- a/x` + `+++ b/y` ⇒ git apply ĐỔI TÊN x thành y (xoá x, ghi đè y) không báo gì — model gõ
      // nhầm `.ts`/`.tsx` là đủ (review vòng 3, N1).
      if (from !== "/dev/null" && to !== "/dev/null" && from !== to)
        throw new Error(`Dòng ${i + 1}: --- ${from} khác +++ ${to} — đổi tên không hỗ trợ.`);
      const target = to === "/dev/null" ? from : to;
      if (!openGit || !openGit.includes(target)) {
        out.push(`diff --git a/${target} b/${target}`);
        if (from === "/dev/null") out.push("new file mode 100644");
        if (to === "/dev/null") out.push("deleted file mode 100644");
      }
      openGit = null;
      prose = bareHunk = false;
      seenDiff = true;
      out.push(`--- ${side("a", from)}`, `+++ ${side("b", to)}`);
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
        oldLeft = 0;
        newLeft = n;
      }
      continue;
    }
    if (l.startsWith("@@")) {
      const m = l.match(HUNK_HEADER);
      oldLeft = m ? Number(m[2] ?? 1) : 0;
      newLeft = m ? Number(m[3] ?? 1) : 0;
      bareHunk = !m;
      prose = false;
      out.push(l);
      continue;
    }
    if (oldLeft > 0 || newLeft > 0) {
      // Trong hunk đếm được: giữ nguyên mọi dòng (kể cả dòng lạ — để git apply báo lỗi to).
      if (l === "" || l[0] === " ") {
        oldLeft--;
        newLeft--;
      } else if (l[0] === "-") oldLeft--;
      else if (l[0] === "+") newLeft--;
      out.push(l);
      continue;
    }
    if (bareHunk) {
      out.push(l);
      continue;
    }
    // Sau hunk đếm được đã đủ dòng: dòng không thuộc khung diff là văn xuôi ⇒ bỏ nó và mọi dòng
    // sau nó tới header kế tiếp (gồm cả gạch đầu dòng `- Ran tests`, vốn trông như dòng xoá).
    if (!prose && seenDiff && l !== "" && !GIT_META.test(l) && !/^[ +\-\\]/.test(l)) {
      prose = true;
      proseAfterBlank = (lines[i - 1] ?? "") === "" || afterFence[i];
    }
    if (prose) {
      // Dòng bắt đầu bằng MỘT dấu cách là dòng context; văn xuôi/digest không có dạng đó. Gặp nó
      // trong đoạn bị bỏ ⇒ đang cắt mất phần sau của hunk (review vòng 3, N5) ⇒ ném.
      if (/^ /.test(l))
        throw new Error(
          `Dòng ${i + 1}: đoạn văn xuôi bị bỏ lại chứa dòng context (${JSON.stringify(l.slice(0, 60))}) — số dòng @@ có thể sai. Sửa diff tay rồi chạy lại.`,
        );
      // Văn xuôi DÍNH LIỀN hunk (không có dòng trống ngăn) mà sau nó còn dòng diff ⇒ nhiều khả năng
      // là số dòng `@@` sai + một dòng context thiếu dấu cách. Bỏ đi là áp nửa hunk ⇒ ném.
      if (!proseAfterBlank && /^[ +-]/.test(l))
        throw new Error(
          `Dòng ${i + 1}: dòng lạ dính liền hunk mà sau nó còn dòng diff (${JSON.stringify(l.slice(0, 60))}) — số dòng @@ có thể sai. Sửa diff tay rồi chạy lại.`,
        );
      dropped++;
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
    dropped,
  };
}

// ─── split / merge ───────────────────────────────────────────────────────────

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

// ─── parse + apply ───────────────────────────────────────────────────────────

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
    else if (to === "/dev/null") files.push({ kind: "delete", path: from, hunks });
    else if (from !== to) throw new Error(`${lines[start]}: đổi tên ${from} → ${to} không hỗ trợ.`);
    else files.push({ kind: "modify", path: to, hunks });
  }
  return files;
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

/** Dòng bắt đầu (0-based) mà header `@@ -N` khai, hoặc `undefined` nếu header hỏng. */
function headerStart(h: DiffHunk): number | undefined {
  const m = h.header.match(HUNK_HEADER);
  return m ? Math.max(0, Number(m[1]) - 1) : undefined;
}

/**
 * Chọn một chỗ khớp. Một chỗ ⇒ lấy. Nhiều chỗ ⇒ chỉ chọn khi header `@@ -N` đọc được và có đúng
 * một chỗ GẦN NHẤT với dòng nó khai (cộng độ lệch của các hunk trước) — như git apply.
 */
function pick(hits: number[], expected: number | undefined): number | undefined {
  if (hits.length === 1) return hits[0];
  if (hits.length === 0 || expected === undefined) return undefined;
  const dist = hits.map((h) => Math.abs(h - expected));
  const best = Math.min(...dist);
  return dist.filter((d) => d === best).length === 1 ? hits[dist.indexOf(best)] : undefined;
}

type ReadText = (abs: string) => string;

const fileLinesOf = (raw: string) => {
  const ls = raw.replace(/\r\n/g, "\n").split("\n");
  if (ls.at(-1) === "") ls.pop();
  return ls;
};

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
      // Chỉ xoá khi các dòng `-` đúng là nội dung file — chặn xoá nhầm file theo một diff sai.
      const removed = f.hunks.flatMap((h) => h.lines.map((l) => l.slice(1)));
      if (removed.join("\n") !== fileLinesOf(opts.readText(abs)).join("\n"))
        throw new Error(`${f.path}: nội dung trong diff xoá không khớp file — không xoá.`);
      plan.deletes.push({ path: f.path, abs });
      continue;
    }
    if (f.kind === "create") {
      if (opts.exists(abs)) throw new Error(`${f.path}: file mới đã tồn tại.`);
      const body = f.hunks.flatMap((h) =>
        h.lines.map((l) => {
          if (l[0] === "+") return l.slice(1);
          // Dòng trống thiếu `+` (model hay làm) vẫn là dòng trống của file mới — đừng làm rơi.
          if (l[0] === " " && l.slice(1).trim() === "") return "";
          throw new Error(`${f.path}: file mới có dòng không phải "+": ${l.slice(0, 60)}`);
        }),
      );
      plan.writes.push({ path: f.path, abs, content: `${body.join("\n")}\n`, created: true });
      continue;
    }
    if (!opts.exists(abs)) throw new Error(`${f.path}: file cần sửa không tồn tại.`);
    const raw = opts.readText(abs);
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    let fl = raw.replace(/\r\n/g, "\n").split("\n");
    // Header đọc được hết ⇒ áp theo thứ tự dòng (model hay xếp hunk lộn xộn).
    const ordered = f.hunks.every((h) => headerStart(h) !== undefined)
      ? [...f.hunks].sort((a, b) => headerStart(a)! - headerStart(b)!)
      : f.hunks;
    let from = 0;
    let delta = 0;
    ordered.forEach((h) => {
      const lines = [...h.lines];
      const label = `${f.path} hunk ${h.header.trim() || "@@"} (#${f.hunks.indexOf(h) + 1})`;
      const oldOf = (ls: string[]) => ls.filter((l) => l[0] !== "+").map((l) => l.slice(1));
      if (oldOf(lines).length === 0)
        throw new Error(`${label}: không có dòng context/xoá — không định vị được.`);
      const declared = headerStart(h);
      const expected = declared === undefined ? undefined : declared + delta;

      let hits = findAll(fl, oldOf(lines), from, (a, b) => a === b);
      let at = pick(hits, expected);
      if (at === undefined && hits.length === 0) {
        hits = findAll(fl, oldOf(lines), from, (a, b) => a.trim() === b.trim());
        at = pick(hits, expected);
        if (at !== undefined)
          plan.notes.push(`${label}: khớp sau khi bỏ khoảng trắng hai đầu — chạy prettier.`);
      }
      let trimmed = 0;
      while (opts.trim && at === undefined) {
        if (lines.at(-1)?.[0] === " ") lines.pop();
        else if (lines[0]?.[0] === " ") lines.shift();
        else break;
        trimmed++;
        if (oldOf(lines).length === 0) break;
        hits = findAll(fl, oldOf(lines), from, (a, b) => a === b);
        at = pick(hits, expected);
      }
      if (at === undefined || oldOf(lines).length === 0)
        throw new Error(
          `${label}: ${hits.length} chỗ khớp (cần đúng 1). Dòng cũ đầu tiên: ${JSON.stringify(oldOf(h.lines)[0])}`,
        );
      if (hits.length > 1)
        plan.notes.push(`${label}: ${hits.length} chỗ khớp, chọn theo số dòng @@.`);
      if (trimmed) plan.notes.push(`${label}: đã cắt ${trimmed} dòng context.`);
      const oldLen = oldOf(lines).length;
      const neu = replacement(fl, at, lines);
      fl = [...fl.slice(0, at), ...neu, ...fl.slice(at + oldLen)];
      from = at + neu.length;
      delta += neu.length - oldLen;
    });
    plan.writes.push({ path: f.path, abs, content: fl.join(eol), created: false });
  }
  return plan;
}
