# Testing Guardrails Implementation Plan (coverage ratchet + test-required rule)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng mục tiêu coverage lên 80% bằng cơ chế ratchet (CI luôn xanh), và bắt buộc mọi file source mới phải có test tương ứng.

**Architecture:** Hai script `tsx` thuần trong `scripts/`, mỗi script tách một **hàm pure export được** (so sánh coverage / lọc file thiếu test) khỏi phần `main` chạm I/O — hàm pure có unit test, `main` chỉ đọc file + `process.exit`. Theo đúng mẫu `scripts/check-feature-sync.ts` đã có. Ràng buộc "file mới phải có test" thực thi ở hai lớp: luật trong CLAUDE.md (cho session Claude Code) + `Stop` hook cảnh báo (cho harness).

**Tech Stack:** TypeScript, tsx, Vitest (project `unit` đã include `scripts/**/*.test.ts`), v8 coverage, Claude Code hooks.

## Global Constraints

- **KHÔNG chạy `npm run format`** — nó format cả repo (~873 file do CRLF). Chỉ chạy prettier trên đúng file đã đụng: `npx prettier --write <file>`.
- **KHÔNG tin `npm run typecheck` / `tsc --noEmit`** khi `.next/dev/types` cũ — nó bỏ qua semantic check toàn repo (D-200). Nếu cần typecheck: `Remove-Item -Recurse -Force .next\dev\types` trước.
- Flake đã biết, KHÔNG phải regression: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` save-flow timeout. Nếu đây là failure **duy nhất** trong run, bỏ qua.
- Coverage baseline hiện tại (2026-07-17): statements 79.35 · lines 81.14 · functions 70.82 · **branches 70.18**. Branches là ràng buộc chặt.
- Không hạ threshold trong `vitest.config.ts` để làm xanh CI — đây chính là điều luật mới cấm.
- Mọi file mới trong `scripts/` phải có `.test.ts` (chính luật ta đang đặt — plan này tự tuân thủ).

---

### Task 1: Script phát hiện file source mới thiếu test

**Files:**

- Create: `scripts/check-new-files-have-tests.ts`
- Test: `scripts/check-new-files-have-tests.test.ts`

**Interfaces:**

- Produces: `export function needsTest(path: string): boolean` — file source này có bắt buộc phải có test không.
- Produces: `export function testPathFor(path: string): string` — đường dẫn test tương ứng (`src/a/b.ts` → `src/a/b.test.ts`).
- Produces: `export function findUntested(added: string[], existing: Set<string>): string[]` — trong danh sách file **mới thêm**, cái nào cần test mà test không tồn tại.

- [ ] **Step 1: Write the failing test**

Tạo `scripts/check-new-files-have-tests.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { needsTest, testPathFor, findUntested } from "./check-new-files-have-tests";

describe("needsTest", () => {
  it.each([
    "src/lib/quiz-grade-core.ts",
    "src/utils/course-progress.ts",
    "src/app/api/courses/route.ts",
    "src/components/ModernButton/index.tsx",
  ])("requires a test for %s", (p) => {
    expect(needsTest(p)).toBe(true);
  });

  it.each([
    "src/lib/types.d.ts",
    "src/app/courses/page.tsx",
    "src/app/courses/layout.tsx",
    "src/i18n/messages/vi.ts",
    "src/styles/color.ts",
    "src/lib/quiz-grade-core.test.ts",
    "docs/foo.md",
    "prisma/seed.ts",
  ])("exempts %s", (p) => {
    expect(needsTest(p)).toBe(false);
  });
});

describe("testPathFor", () => {
  it("maps a .ts source to its sibling .test.ts", () => {
    expect(testPathFor("src/lib/foo.ts")).toBe("src/lib/foo.test.ts");
  });

  it("maps a .tsx source to its sibling .test.tsx", () => {
    expect(testPathFor("src/components/Foo/index.tsx")).toBe("src/components/Foo/index.test.tsx");
  });
});

describe("findUntested", () => {
  it("flags a new source file with no test", () => {
    expect(findUntested(["src/lib/foo.ts"], new Set())).toEqual(["src/lib/foo.ts"]);
  });

  it("passes a new source file that ships its test", () => {
    expect(findUntested(["src/lib/foo.ts"], new Set(["src/lib/foo.test.ts"]))).toEqual([]);
  });

  it("ignores exempt files even with no test", () => {
    expect(findUntested(["src/app/courses/page.tsx"], new Set())).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit scripts/check-new-files-have-tests.test.ts`
Expected: FAIL — `Failed to resolve import "./check-new-files-have-tests"`.

- [ ] **Step 3: Write minimal implementation**

Tạo `scripts/check-new-files-have-tests.ts`:

```ts
/**
 * Warns when a NEW source file lands without a matching test (D-203).
 *
 * Wired as a Claude Code `Stop` hook — it WARNS, never blocks: editing a
 * pure-style/type/i18n file is legitimate and frequent, and a blocking hook
 * would get switched off, costing the signal entirely.
 *
 * The exemption list mirrors `vitest.config.ts` `coverage.exclude` — a file we
 * do not measure is a file we do not demand a test for.
 *
 * Run: npm run test:new-files   (pure — no DB / env needed)
 */
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Mirrors vitest.config.ts coverage.exclude. */
const EXEMPT = [
  /\.d\.ts$/,
  /\.test\.tsx?$/,
  /^src\/i18n\/messages\//,
  /^src\/styles\//,
  /\/layout\.tsx$/,
  /\/page\.tsx$/,
];

export function needsTest(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  if (!/^(src|scripts)\/.+\.tsx?$/.test(p)) return false;
  return !EXEMPT.some((re) => re.test(p));
}

export function testPathFor(path: string): string {
  const p = path.replace(/\\/g, "/");
  return p.replace(/\.(tsx?)$/, ".test.$1");
}

export function findUntested(added: string[], existing: Set<string>): string[] {
  return added.filter((p) => needsTest(p) && !existing.has(testPathFor(p)));
}

/** `git status --porcelain` → paths of ADDED (untracked or staged-new) files. */
function addedPaths(): string[] {
  const out = execSync("git status --porcelain", { encoding: "utf8" });
  return out
    .split("\n")
    .filter((l) => /^(\?\?|A |AM)/.test(l))
    .map((l) => l.slice(3).trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function main() {
  const added = addedPaths();
  const untested = findUntested(added, new Set(added.filter((p) => /\.test\.tsx?$/.test(p))));
  const missing = untested.filter((p) => !existsSync(testPathFor(p)));
  if (missing.length === 0) {
    console.log("✓ every new source file ships a test.");
    return;
  }
  console.warn(
    `\n⚠ ${missing.length} new source file(s) with no test (CLAUDE.md: Testing is mandatory):`,
  );
  for (const p of missing) console.warn(`  • ${p} → expected ${testPathFor(p)}`);
  console.warn("  Write the test, or justify the exemption to the owner.\n");
}

// Only run main when invoked directly, so the unit test can import the helpers.
if (process.argv[1]?.includes("check-new-files-have-tests")) main();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit scripts/check-new-files-have-tests.test.ts`
Expected: PASS — 3 describe blocks, tất cả xanh.

- [ ] **Step 5: Add the npm script**

Trong `package.json` `scripts`, thêm ngay sau `"test:features"`:

```json
"test:new-files": "tsx scripts/check-new-files-have-tests.ts",
```

- [ ] **Step 6: Negative-test the script end-to-end**

```bash
echo "export const x = 1;" > src/lib/__scratch-no-test.ts
npm run test:new-files
```

Expected: in `⚠ 1 new source file(s) with no test` và liệt kê `src/lib/__scratch-no-test.ts → expected src/lib/__scratch-no-test.test.ts`.

Rồi dọn:

```bash
rm src/lib/__scratch-no-test.ts
npm run test:new-files
```

Expected: `✓ every new source file ships a test.`

- [ ] **Step 7: Commit**

```bash
npx prettier --write scripts/check-new-files-have-tests.ts scripts/check-new-files-have-tests.test.ts package.json
git add scripts/check-new-files-have-tests.ts scripts/check-new-files-have-tests.test.ts package.json
git commit -m "test: add check for new source files shipping without tests"
```

---

### Task 2: Wire the Stop hook

**Files:**

- Modify: `.claude/settings.json` (hiện tại là `{}`)

**Interfaces:**

- Consumes: `npm run test:new-files` từ Task 1.

- [ ] **Step 1: Write the hook config**

Ghi `.claude/settings.json`:

```json
{
  "hooks": {
    "Stop": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "npm run --silent test:new-files"
          }
        ]
      }
    ]
  }
}
```

- [ ] **Step 2: Negative-test the hook**

Tạo file source giả không có test, rồi kết thúc một lượt Claude Code bất kỳ (hoặc chạy tay lệnh hook):

```bash
echo "export const x = 1;" > src/lib/__scratch-no-test.ts
npm run --silent test:new-files
rm src/lib/__scratch-no-test.ts
```

Expected: lần chạy giữa in cảnh báo `⚠ 1 new source file(s) with no test`; exit code 0 (cảnh báo, không chặn) — kiểm bằng `echo $?` phải là `0`.

- [ ] **Step 3: Commit**

```bash
git add .claude/settings.json
git commit -m "chore: warn on new source files without tests via Stop hook"
```

---

### Task 3: Coverage ratchet script

**Files:**

- Create: `scripts/coverage-ratchet.ts`
- Test: `scripts/coverage-ratchet.test.ts`

**Interfaces:**

- Produces: `export type Metric = "lines" | "statements" | "functions" | "branches"`
- Produces: `export interface Totals { lines: number; statements: number; functions: number; branches: number }`
- Produces: `export const LADDER: number[]` = `[70, 72, 75, 78, 80]`
- Produces: `export function compare(baseline: Totals, current: Totals, tolerance?: number): { regressions: {metric: Metric; from: number; to: number}[]; improvements: {metric: Metric; from: number; to: number}[] }`
- Produces: `export function nextRung(branches: number): number | null` — nấc kế tiếp chưa đạt, `null` khi đã ≥80.

- [ ] **Step 1: Write the failing test**

Tạo `scripts/coverage-ratchet.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { compare, nextRung, LADDER, type Totals } from "./coverage-ratchet";

const base: Totals = { lines: 81.14, statements: 79.35, functions: 70.82, branches: 70.18 };

describe("compare", () => {
  it("reports no regression when coverage is unchanged", () => {
    expect(compare(base, base).regressions).toEqual([]);
  });

  it("flags a metric that dropped beyond tolerance", () => {
    const worse: Totals = { ...base, branches: 69.0 };
    expect(compare(base, worse).regressions).toEqual([
      { metric: "branches", from: 70.18, to: 69.0 },
    ]);
  });

  it("absorbs sub-tolerance noise from v8 instrumentation", () => {
    const noise: Totals = { ...base, branches: 70.12 };
    expect(compare(base, noise).regressions).toEqual([]);
  });

  it("reports an improvement worth banking", () => {
    const better: Totals = { ...base, branches: 71.5 };
    expect(compare(base, better).improvements).toEqual([
      { metric: "branches", from: 70.18, to: 71.5 },
    ]);
  });

  it("ignores an improvement too small to bank", () => {
    const better: Totals = { ...base, branches: 70.3 };
    expect(compare(base, better).improvements).toEqual([]);
  });
});

describe("nextRung", () => {
  it("names the next unmet rung", () => {
    expect(nextRung(70.18)).toBe(72);
    expect(nextRung(72.0)).toBe(75);
    expect(nextRung(77.9)).toBe(78);
  });

  it("returns null once the 80% goal is reached", () => {
    expect(nextRung(80)).toBeNull();
    expect(nextRung(81.2)).toBeNull();
  });

  it("ladders 70 → 72 → 75 → 78 → 80", () => {
    expect(LADDER).toEqual([70, 72, 75, 78, 80]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit scripts/coverage-ratchet.test.ts`
Expected: FAIL — `Failed to resolve import "./coverage-ratchet"`.

- [ ] **Step 3: Write minimal implementation**

Tạo `scripts/coverage-ratchet.ts`:

```ts
/**
 * Coverage ratchet toward the 80% goal (D-202).
 *
 * The floor in vitest.config.ts only ever reflects what we have ALREADY
 * achieved, so CI stays green and a PR is blocked only when it makes coverage
 * WORSE. Flipping straight to 80% would red-line CI for ~1,250 uncovered
 * branches and block every unrelated PR — hence the ladder.
 *
 * Branches is the binding metric (it trails the other three), so the ladder is
 * read off branches.
 *
 * Run: npm run test:coverage:ratchet
 *      npm run test:coverage:ratchet -- --update   (bank an improvement)
 */
import { readFileSync, writeFileSync } from "node:fs";

export type Metric = "lines" | "statements" | "functions" | "branches";
export interface Totals {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

const METRICS: Metric[] = ["lines", "statements", "functions", "branches"];

/** Rungs we step the vitest.config.ts floor through, read off `branches`. */
export const LADDER = [70, 72, 75, 78, 80];

/** v8 instrumentation jitters by hundredths; ignore drops smaller than this. */
const TOLERANCE = 0.1;
/** Only bank an improvement once it is big enough to be real. */
const BANK_AT = 0.5;

export function compare(baseline: Totals, current: Totals, tolerance = TOLERANCE) {
  const regressions: { metric: Metric; from: number; to: number }[] = [];
  const improvements: { metric: Metric; from: number; to: number }[] = [];
  for (const m of METRICS) {
    const delta = current[m] - baseline[m];
    if (delta < -tolerance) regressions.push({ metric: m, from: baseline[m], to: current[m] });
    else if (delta >= BANK_AT) improvements.push({ metric: m, from: baseline[m], to: current[m] });
  }
  return { regressions, improvements };
}

export function nextRung(branches: number): number | null {
  return LADDER.find((r) => branches < r) ?? null;
}

const SUMMARY = "coverage/coverage-summary.json";
const BASELINE = "coverage-baseline.json";

function readTotals(path: string): Totals {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const t = raw.total ?? raw;
  return {
    lines: t.lines.pct,
    statements: t.statements.pct,
    functions: t.functions.pct,
    branches: t.branches.pct,
  };
}

function main() {
  const update = process.argv.includes("--update");
  const current = readTotals(SUMMARY);

  if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`✓ baseline updated to ${JSON.stringify(current)}`);
    return;
  }

  const baseline = readTotals(BASELINE);
  const { regressions, improvements } = compare(baseline, current);

  for (const i of improvements) {
    console.log(`  ↑ ${i.metric}: ${i.from}% → ${i.to}% — bank it with \`-- --update\``);
  }

  const rung = nextRung(current.branches);
  console.log(
    rung === null
      ? `✓ branches ${current.branches}% — the 80% goal is MET; drop the ladder.`
      : `  branches ${current.branches}% — next rung ${rung}% (${(rung - current.branches).toFixed(2)}% to go)`,
  );

  if (regressions.length) {
    console.error(`\n✗ coverage regressed below baseline:`);
    for (const r of regressions) {
      console.error(`  ✗ ${r.metric}: ${r.from}% → ${r.to}% (−${(r.from - r.to).toFixed(2)})`);
    }
    console.error("\nWrite tests for what you added — do NOT lower the floor.\n");
    process.exit(1);
  }
  console.log("✓ coverage holds at or above baseline.");
}

if (process.argv[1]?.includes("coverage-ratchet")) main();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit scripts/coverage-ratchet.test.ts`
Expected: PASS — 8 tests xanh.

- [ ] **Step 5: Commit**

```bash
npx prettier --write scripts/coverage-ratchet.ts scripts/coverage-ratchet.test.ts
git add scripts/coverage-ratchet.ts scripts/coverage-ratchet.test.ts
git commit -m "test: add coverage ratchet comparing against a committed baseline"
```

---

### Task 4: Sinh baseline + npm script + thang nấc trong vitest.config

**Files:**

- Create: `coverage-baseline.json`
- Modify: `package.json` (scripts)
- Modify: `vitest.config.ts:19-20` (comment), `vitest.config.ts:63-68` (thresholds comment)

**Interfaces:**

- Consumes: `scripts/coverage-ratchet.ts` từ Task 3.

- [ ] **Step 1: Add the npm scripts**

Trong `package.json` `scripts`, ngay sau `"test:coverage"`:

```json
"test:coverage:summary": "vitest run --coverage --coverage.reportOnFailure --coverage.reporter=json-summary --coverage.reporter=text",
"test:coverage:ratchet": "npm run test:coverage:summary && tsx scripts/coverage-ratchet.ts",
```

- [ ] **Step 2: Generate the baseline from a real run**

```bash
npm run test:coverage:summary
npx tsx scripts/coverage-ratchet.ts --update
cat coverage-baseline.json
```

Expected: file chứa 4 số, branches ≈ 70.18 (± vài phần trăm — dùng số THẬT từ run, đừng sửa tay).

Nếu run có failure ngoài flake `QuizEditor`/`CourseEditor` đã biết → DỪNG, báo owner; baseline phải sinh từ suite xanh.

- [ ] **Step 3: Verify the ratchet passes against its own baseline**

Run: `npx tsx scripts/coverage-ratchet.ts`
Expected: `✓ coverage holds at or above baseline.` và dòng `branches XX% — next rung 72% (...% to go)`.

- [ ] **Step 4: Record the ladder in vitest.config.ts**

Thay comment ở `vitest.config.ts:19-20`:

```ts
 *   - Coverage uses v8. The floor tracks what we have ALREADY achieved and is
 *     stepped up a rung at a time toward the 80% goal (D-202) — see
 *     `scripts/coverage-ratchet.ts` and `coverage-baseline.json`. Ladder:
 *     70 → 72 → 75 → 78 → 80, read off BRANCHES (the binding metric; the other
 *     three run ahead of it). Raise a rung only once branches genuinely clears
 *     it. NEVER lower this to make CI green — write the tests instead.
```

Và thêm comment ngay trên `thresholds`:

```ts
      // Rung 1 of the ladder (70 → 72 → 75 → 78 → 80). Goal: 80% — see D-202.
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 70,
        statements: 70,
      },
```

- [ ] **Step 5: Commit**

```bash
npx prettier --write package.json vitest.config.ts coverage-baseline.json
git add package.json vitest.config.ts coverage-baseline.json
git commit -m "test: bank coverage baseline and record the 80% ratchet ladder"
```

---

### Task 5: Luật "Testing (bắt buộc)" trong CLAUDE.md + testing-strategy.md

**Files:**

- Modify: `CLAUDE.md` (mục `## Conventions`)
- Modify: `docs/testing-strategy.md`

- [ ] **Step 1: Add the rule to CLAUDE.md**

Trong `CLAUDE.md`, thêm section mới ngay TRƯỚC `## Conventions`:

```markdown
## Testing (bắt buộc)

Mọi thay đổi phải kèm test. Không có ngoại lệ "để sau".

- **File mới** trong `src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ **phải** có `.test.ts`
  cùng thư mục. Component mới **có logic** (state / nhánh / handler) ⇒ **phải** có `.test.tsx`.
  Component thuần presentational (chỉ props → JSX, không nhánh) được miễn.
- **Bug fix** ⇒ **phải** kèm test tái hiện bug, viết TRƯỚC khi sửa, và phải thấy nó ĐỎ trước rồi
  mới xanh (`superpowers:test-driven-development`). Không có test đỏ ⇒ chưa chứng minh được là bug.
- **Mục tiêu coverage: 80%** cả 4 metric, đi lên theo ratchet (D-202). Floor trong
  `vitest.config.ts` luôn phản ánh mức đã đạt thật; `npm run test:coverage:ratchet` fail khi tụt.
  **Không được hạ threshold để làm xanh CI** — thêm code thì thêm test. Branches là metric chặt nhất.
- Thêm key `FEATURE_REGISTRY` ⇒ vẫn theo D-200: registry + seed + `features.names` ở **cả** vi & en.
- `npm run test:new-files` (chạy tự động qua `Stop` hook) cảnh báo file source mới thiếu test.
```

- [ ] **Step 2: Update docs/testing-strategy.md**

Sửa mọi chỗ ghi mục tiêu `70%` thành mô tả ratchet. Tìm chúng trước:

```bash
grep -n "70%" docs/testing-strategy.md
```

Với mỗi hit, đổi sang mô tả: mục tiêu cuối **80%**, floor hiện tại theo `coverage-baseline.json`, thang `70 → 72 → 75 → 78 → 80` đọc theo branches, và trỏ tới `scripts/coverage-ratchet.ts`.

- [ ] **Step 3: Verify nothing else still claims a 70% goal**

```bash
grep -rn "70%" docs/testing-strategy.md CLAUDE.md vitest.config.ts
```

Expected: chỉ còn các dòng mô tả nấc hiện tại/lịch sử, không còn dòng nào gọi 70% là _mục tiêu_.

- [ ] **Step 4: Commit**

```bash
npx prettier --write CLAUDE.md docs/testing-strategy.md
git add CLAUDE.md docs/testing-strategy.md
git commit -m "docs: require tests for new code and set the 80% coverage goal"
```

---

### Task 6: Decision Log D-202 + D-203

**Files:**

- Modify: `docs/learning-platform-redesign.md:386` (thêm dòng sau D-200)

- [ ] **Step 1: Append the rows**

Thêm hai dòng vào bảng Decision Log, theo đúng format D-200 (`| D-xxx | ngày | **Tiêu đề.** mô tả | Owner (ngày): lý do |`):

- **D-202** — _Coverage goal raised to 80%, delivered by ratchet not by flip._ Nêu: branches ở 70.18% chỉ vượt floor 0.18%, lên 80% cần ~1,250 nhánh; flip thẳng sẽ đỏ CI và chặn mọi PR không liên quan; nên floor chỉ phản ánh mức đã đạt, `scripts/coverage-ratchet.ts` + `coverage-baseline.json` fail khi tụt (tolerance 0.1% hấp thụ nhiễu v8), thang 70→72→75→78→80 đọc theo branches. Owner (2026-07-17): chọn ratchet để CI luôn xanh.
- **D-203** — _Tests are mandatory for new code; enforced by CLAUDE.md rule + a warning Stop hook._ Nêu: mục "Testing (bắt buộc)" trong CLAUDE.md; `scripts/check-new-files-have-tests.ts` chạy qua `Stop` hook, exemption mirror `vitest.config.ts coverage.exclude`; **cảnh báo chứ không chặn** vì hook chặn sẽ bị tắt và mất luôn tín hiệu; owner từ chối CI gate. Owner (2026-07-17): chọn rule + hook, không chọn CI gate.

- [ ] **Step 2: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: log D-202 coverage ratchet and D-203 mandatory tests"
```

---

## Verification (chạy sau khi xong cả 6 task)

- [ ] `npx vitest run --project unit scripts/` → xanh (2 file test mới).
- [ ] `npm run test:coverage:ratchet` → `✓ coverage holds at or above baseline.`
- [ ] `npm run lint` → xanh.
- [ ] `npm run test:new-files` → `✓ every new source file ships a test.`
- [ ] Hook negative test (Task 2 Step 2) đã chạy và thấy cảnh báo.
