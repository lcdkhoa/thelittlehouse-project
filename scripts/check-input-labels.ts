/**
 * check-input-labels — cổng chống hồi quy cho Đ-7 (D-384).
 *
 * Nó đỏ khi xuất hiện một ô nhập MUI/Modern* mới mà KHÔNG có tên khả truy cập.
 * Lý do tồn tại: `placeholder` không phải tên (nó biến mất khi người dùng gõ), và
 * một `Typography` đặt cạnh ô cũng không phải tên (nó không nối với ô). Đ-7 đã
 * dọn 110 ô như vậy; cổng này giữ cho chúng không mọc lại.
 *
 * ─── GIỚI HẠN ĐÃ ĐO, ĐỌC TRƯỚC KHI TIN KẾT QUẢ ──────────────────────────────
 * Đây là bộ quét VĂN BẢN cân dấu ngoặc, KHÔNG phải parser AST. Trong đợt Đ-7,
 * bản quét đầu tiên báo 25 chỗ "thiếu tên" mà **17 chỗ là dương tính giả**. NĂM
 * lớp dương tính giả đó được xử lý tường minh dưới đây; gặp lớp thứ sáu thì THÊM
 * xử lý có comment, đừng nới cổng và đừng nhét bừa vào allowlist:
 *
 *  1. **Comment.** `MatchingField.tsx` và `PieBuilder.tsx` nhắc `<Select>` /
 *     `<Slider>` trong JSDoc. → `stripComments()`.
 *  2. **Tên lồng trong `slotProps` / `inputProps`.** MUI 9 đòi
 *     `slotProps={{ input: { "aria-label": … } }}` cho `SwitchBase`
 *     (Checkbox/Radio/Switch) vì `inputProps` bị bỏ qua ở đó — nhưng `Select`
 *     thì vẫn nhận `inputProps`. Cả hai dạng viết `"aria-label":` (dấu hai
 *     chấm), không phải `aria-label=`. → `NAME_PATTERNS` phủ cả hai.
 *  3. **Thẻ bọc `component="label"`.** `ChoiceOptionCard` và
 *     `QuizQuestionItem` bọc cả thẻ trong một `<label>`, nên input lấy tên từ
 *     NỘI DUNG thẻ. Không dò được bằng cân dấu ngoặc → `ALLOWLIST`.
 *  4. **Thân component.** `ModernTextField/index.tsx` nhận `label` từ caller qua
 *     spread. → `ALLOWLIST`.
 *  5. **`FormControlLabel` bọc ngoài.** `<FormControlLabel label="X"
 *     control={<Radio/>} />` — tên đến từ thẻ bọc. Bẫy: khuôn của repo này viết
 *     `control=` TRƯỚC `label=`, nên phải đọc CẢ thẻ, không chỉ phần trước.
 *     → `namedByWrappingFormControlLabel()`. Vẫn BẮT khi `label` rỗng.
 *
 * Cổng CỐ Ý không soi:
 *  - `RadioGroup` thiếu tên NHÓM khi các radio bên trong đã có tên. Đó là phát
 *    hiện nhẹ hơn (người dùng vẫn biết mình đang chọn gì), và Đ-7 không mở rộng
 *    sang nó. 4 chỗ đã đo, ghi trong `KNOWN_GROUP_DEBT`.
 *  - Prop đến từ spread (`{...props}`): regex không thấy spread. Đây là lý do
 *    con số "chỉ 5 ô có id" trong bản spec đầu của Đ-7 SAI — `fieldProps` cấp
 *    `id` ở 48 chỗ mà bản quét không thấy.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";

export type Finding = { path: string; line: number; tag: string };

/**
 * Thẻ được soi. Chỉ những thẻ mà "không có tên" là lỗi thực sự.
 *
 * `InputBase` và `input` thuần được THÊM sau khi /verify chạy app thật và bắt
 * được 3 ô vô danh mà bản đầu của cổng này bỏ qua: `HeaderSearchBar` (một
 * `<InputBase>`, xuất hiện ở MỌI trang) và hộp tìm kiếm catalog
 * (`CoursesIndexClient`, hai `<input>` thuần — desktop + mobile). Bản đầu chỉ
 * soi 6 thẻ nên nó báo "✓ mọi input có tên" trong khi hộp tìm kiếm dùng nhiều
 * nhất của sản phẩm không có tên — đúng kiểu xanh-rỗng mà cổng này tồn tại để
 * chặn.
 */
export const WATCHED_TAGS = [
  "ModernTextField",
  "TextField",
  "Select",
  "Slider",
  "Checkbox",
  "Radio",
  "InputBase",
  "input",
] as const;

/**
 * `<input>` KHÔNG cần tên: `type="hidden"` (không phải control), và
 * `type="file"` ẩn sau một nút bấm có nhãn riêng (khuôn phổ biến của repo:
 * `<input type="file" hidden>` + `<ModernButton>` mở nó). Với ca `file`, tên
 * nằm trên cái nút, không phải trên input.
 */
const EXEMPT_INPUT_TYPES = /type=\{?["']?(hidden|file)["']?\}?/;

/**
 * Mọi cách đặt tên được công nhận. `aria-label=` (JSX prop) và `"aria-label":`
 * (lồng trong slotProps/inputProps) là HAI dạng khác nhau — phải phủ cả hai.
 */
const NAME_PATTERNS = [
  /(^|[^A-Za-z-])label=/,
  /(^|[^A-Za-z-])aria-label=/,
  /(^|[^A-Za-z-])aria-labelledby=/,
  /"aria-label"\s*:/,
  /"aria-labelledby"\s*:/,
  /(^|[^A-Za-z-])labelId=/,
  // `slotProps={{ select: { labelId: … } }}` — dạng lồng dùng dấu HAI CHẤM.
  // Đây là cách DUY NHẤT nối nhãn cho một `select` (đo được: MUI dựng combobox
  // là `<div>` nên `<label htmlFor>` vô hiệu, và `slotProps.select`
  // `["aria-labelledby"]` thì bị bỏ qua hoàn toàn).
  /(^|[^A-Za-z"])labelId\s*:/,
];

/**
 * Site CỐ Ý không có tên trên chính thẻ. Mỗi dòng PHẢI có `why` nêu bằng chứng.
 * Đừng thêm dòng mới chỉ để làm cổng xanh.
 */
export const ALLOWLIST: { path: string; why: string }[] = [
  {
    path: "src/components/ModernTextField/index.tsx",
    why: "thân component: `label`/`aria-label` đến từ caller qua spread, không phải call site",
  },
  {
    path: "src/components/Auth/AuthTextField.tsx",
    why: "preset mỏng của ModernTextField: mọi prop đến từ caller",
  },
  {
    path: "src/app/courses/components/ChoiceOptionCard.tsx",
    why: 'thẻ bọc là `component="label"` nên input lấy tên từ NỘI DUNG thẻ; đã xác nhận bằng test đỏ-được (đổi label→div làm 3 test fail)',
  },
  {
    path: "src/app/courses/components/QuizQuestionItem.tsx",
    why: 'cùng khuôn ChoiceOptionCard: `<Box component="label">` bọc cả radio và chữ đáp án',
  },
  {
    path: "src/components/BlockEditor/extensions/CalloutNode.tsx",
    why: "NỢ CÓ ĐỊA CHỈ (Đ-7 không sửa): file này không dùng i18n ở đâu cả (0 chỗ `t(`), nên đặt tên cần nối useTranslation vào một node view Tiptap — việc lớn hơn một dòng",
  },
];

/** `RadioGroup` thiếu tên NHÓM (radio bên trong đã có tên) — đo được, cố ý hoãn. */
export const KNOWN_GROUP_DEBT = [
  "src/app/teach/classroom/[courseId]/components/ClassBar.tsx",
  "src/app/teach/components/classroom/OwnerTransferPanel.tsx",
  "src/app/upgrade/UpgradeForm.tsx",
  "src/components/quiz/MathInputDialog.tsx",
] as const;

const WORD = /[A-Za-z0-9_$]/;

/**
 * Bỏ nội dung comment nhưng GIỮ số dòng: thay ký tự bằng khoảng trắng, không xoá
 * dòng. Nếu xoá dòng thì mọi số dòng báo ra sẽ lệch.
 */
export function stripComments(src: string): string {
  const out = src.split("");
  let i = 0;
  let mode: "code" | "line" | "block" | "str" = "code";
  let quote = "";
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (mode === "code") {
      if (c === "/" && n === "/") mode = "line";
      else if (c === "/" && n === "*") mode = "block";
      else if (c === '"' || c === "'" || c === "`") {
        mode = "str";
        quote = c;
      }
      i++;
      continue;
    }
    if (mode === "str") {
      if (c === "\\") i += 2;
      else {
        if (c === quote) mode = "code";
        i++;
      }
      continue;
    }
    // line | block: xoá ký tự, giữ newline
    if (c !== "\n" && c !== "\r") out[i] = " ";
    if (mode === "line" && c === "\n") mode = "code";
    if (mode === "block" && c === "*" && n === "/") {
      out[i] = " ";
      out[i + 1] = " ";
      i += 2;
      mode = "code";
      continue;
    }
    i++;
  }
  return out.join("");
}

/** Khối thuộc tính của từng thẻ mở `<Tag …>` (cân `{}` để bỏ qua `>` trong `=>`). */
function elementBlocks(src: string, tag: string): { line: number; idx: number; attrs: string }[] {
  const out: { line: number; idx: number; attrs: string }[] = [];
  const open = `<${tag}`;
  let from = 0;
  let idx: number;
  while ((idx = src.indexOf(open, from)) !== -1) {
    from = idx + open.length;
    if (WORD.test(src[from] ?? "")) continue; // <ModernTextFieldFoo>
    let i = from;
    let depth = 0;
    let end = -1;
    while (i < src.length) {
      const c = src[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) {
        end = i;
        break;
      }
      i++;
    }
    if (end === -1) continue;
    out.push({
      line: src.slice(0, idx).split("\n").length,
      idx,
      attrs: src.slice(idx, end + 1),
    });
  }
  return out;
}

const norm = (p: string) => p.replace(/\\/g, "/");

/**
 * Lớp dương-tính-giả 5: `<FormControlLabel label="X" control={<Checkbox/>} />`.
 * Tên đến từ THẺ BỌC, không phải từ control. Đo được trong Đ-7: 7 chỗ khớp khuôn
 * này, **5 có nhãn thật** và **2 có `label=""`** (BankManager, QuizEditor) — tức
 * VÔ DANH. Nên chỉ được bỏ qua khi `label` KHÁC RỖNG.
 *
 * Dò: nhìn ngược tìm `<FormControlLabel` gần nhất mà `control={` còn đang mở,
 * rồi đọc `label=` trong CẢ thẻ đó — cả phần trước và phần SAU `control`. Bản
 * đầu chỉ đọc phần trước và bỏ sót 8 chỗ, vì khuôn phổ biến trong repo này là
 * `control={<Radio/>}` rồi mới `label={t(…)}`.
 */
function namedByWrappingFormControlLabel(code: string, tagStart: number): boolean {
  const back = code.slice(Math.max(0, tagStart - 600), tagStart);
  const fcl = back.lastIndexOf("<FormControlLabel");
  if (fcl === -1) return false;
  // `control={` phải còn đang mở (control chứa chính thẻ này).
  if (!/control=\{[^}]*$/.test(back.slice(fcl))) return false;

  // Mép cuối của thẻ FormControlLabel, cân `{}` như elementBlocks.
  const absStart = Math.max(0, tagStart - 600) + fcl;
  let i = absStart + "<FormControlLabel".length;
  let depth = 0;
  let end = -1;
  while (i < code.length) {
    const c = code[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) {
      end = i;
      break;
    }
    i++;
  }
  if (end === -1) return false;
  const whole = code.slice(absStart, end + 1);
  const m = whole.match(/(^|[^A-Za-z-])label=(\{[\s\S]*?\}|"[^"]*"|'[^']*')/);
  if (!m) return false;
  // `label=""`, `label={""}`, `label={undefined}`, `label={null}` ⇒ VÔ DANH.
  return !/^(""|''|\{\s*""\s*\}|\{\s*''\s*\}|\{\s*undefined\s*\}|\{\s*null\s*\})$/.test(m[2]);
}

/**
 * Nhận NỘI DUNG file làm tham số (không tự đọc đĩa) để test được mà không cần
 * fixture trên đĩa.
 */
export function findUnnamedInputs(files: { path: string; source: string }[]): Finding[] {
  const findings: Finding[] = [];
  const allow = new Set(ALLOWLIST.map((a) => norm(a.path)));
  for (const { path, source } of files) {
    if (allow.has(norm(path))) continue;
    const code = stripComments(source);
    for (const tag of WATCHED_TAGS) {
      for (const { line, idx, attrs } of elementBlocks(code, tag)) {
        if (NAME_PATTERNS.some((re) => re.test(attrs))) continue;
        if (tag === "input" && EXEMPT_INPUT_TYPES.test(attrs)) continue;
        if (namedByWrappingFormControlLabel(code, idx)) continue;
        findings.push({ path: norm(path), line, tag });
      }
    }
  }
  return findings;
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

function collectFiles(): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = [];
  function walk(dir: string): void {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".tsx") && !e.name.includes(".test."))
        out.push({ path: norm(p), source: readFileSync(p, "utf8") });
    }
  }
  walk("src");
  return out;
}

function main(): void {
  const files = collectFiles();
  // In số file quét được TRƯỚC kết luận: một bộ quét vỡ sẽ soi 0 file và vẫn báo
  // "✓ 0 thiếu tên". Con số này là thứ duy nhất tố giác chuyện đó — cùng bài học
  // với scripts/check-i18n.ts.
  console.log(`Scanned ${files.length} .tsx files under src/ (tags: ${WATCHED_TAGS.join(", ")}).`);
  console.log(
    `Allowlist: ${ALLOWLIST.length} file(s). Group-name debt: ${KNOWN_GROUP_DEBT.length}.`,
  );
  const findings = findUnnamedInputs(files);
  if (findings.length === 0) {
    console.log("✓ Every watched input carries an accessible name.");
    process.exit(0);
  }
  console.log(`\n✗ ${findings.length} input(s) with no accessible name:\n`);
  for (const f of findings.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)) {
    console.log(`  ${f.path}:${f.line}  <${f.tag}>`);
  }
  console.log(
    '\nĐặt tên bằng `label` (+ labelPlacement="above"), `aria-label`, hoặc\n' +
      '`slotProps={{ input: { "aria-label": … } }}` với Checkbox/Radio/Switch.\n' +
      "`placeholder` KHÔNG phải tên — nó biến mất khi người dùng gõ.",
  );
  process.exit(1);
}

// Chỉ chạy khi gọi trực tiếp. Import từ test thì KHÔNG được chạy — `process.exit`
// trong worker của vitest cho ra "Tests no tests" (bẫy đã biết của repo này).
// Không dùng top-level `await`: tsx xuất CJS nên nó là lỗi biên dịch.
const entry = process.argv[1];
if (entry && resolvePath(entry) === resolvePath(import.meta.filename)) main();
