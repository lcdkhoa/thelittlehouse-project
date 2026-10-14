# Bài tập — layout mới cho học sinh và giáo viên — Implementation Plan

> **Người thi hành (Antigravity hoặc agent khác Claude):** đọc
> `docs/agent-handbook/ANTIGRAVITY.md` **trước** khi làm Task 0. Làm tuần tự từng task, TDD (test
> ĐỎ trước), commit sau mỗi task, ghi ledger. Không sinh subagent. Không merge / push / tag. Kết thúc
> ở trạng thái **READY FOR EXTERNAL AUDIT**; Claude Opus review 4 vai sau đó (D-409). Các bước dùng
> checkbox `- [ ]`.

**Goal:** Sửa 5 lỗi owner báo trên Bài tập và dựng lại layout màn làm bài (học sinh) + màn soạn (giáo viên) theo bản thiết kế đã duyệt.

**Architecture:** Không đổi schema, không migration. Server chỉ đổi 2 chỗ: lỗi mở khoá thành `DomainError` có `field` (tầng 1), và bản public của câu hỏi mang thêm cờ `hasAnswerKey` (chỉ là boolean, không lộ nội dung đáp án). Phần còn lại là client: tách 4 component/hook mới (`AssignmentFacts`, `AssignmentAnswerKey`, `useAssignmentAnswerKey`, cặp `AssignmentQuestionList`/`AssignmentQuestionEditor`), sửa `AssignmentQuestionField`, `AssignmentSubmit`, `AssignmentConfigPanel`, thêm prop `title` cho `LessonInstructions` và prop `labelPlacement` cho `ModernDateTimePicker`.

**Tech Stack:** Next.js 16, React 19, MUI 9, Vitest + Testing Library (jsdom), Playwright (`test:layout`).

**Spec:** `docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md` — đọc **toàn bộ**, nhất là
§8 "Bẫy đã biết" và §11 "Tiêu chí chấp nhận theo vai".

## Global Constraints

- Nhánh việc **đã có**: `feat/assignment-layout-redesign` (commit đầu là spec + plan + D-425). Không
  tạo nhánh khác. Trước mỗi commit: `git branch --show-current` (không được là `master` hay `deploy/*`).
- Không migration DB, không chạy lệnh ghi DB, không thêm key `FEATURE_REGISTRY`.
- File chịu lực layout: **chỉ** được sửa `src/app/courses/components/LessonPane.tsx`, **chỉ** ở Task 8
  (owner duyệt, spec §2.6). Mọi file chịu lực khác (danh sách ở `scripts/check-layout-guard.ts`,
  gồm `LessonSideRail.tsx`) **không đụng**.
- Component dùng chung được duyệt mở rộng: **chỉ** `ModernDateTimePicker` (Task 7). `ModernField`,
  `ModernTextField`, `ModernButton`, `ModernToggle`… **không sửa** — thiếu gì thì dừng hỏi owner.
- Commit author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** có dòng `Co-Authored-By` (CLAUDE.md). Commit nhiều dòng: `git commit -F <file>`.
- Mọi chữ người dùng thấy đi qua i18n, thêm **cả** `src/i18n/messages/vi.ts` **và** `en.ts`. Test chạy locale `en`.
- Không hardcode màu/cỡ: dùng `theme.palette.*` (`primary.50`, `warning.50`, `warning.100`, `warning.dark`, `divider`, `background.paper`, `text.secondary`…). `warning` = ramp vàng rơm `premium` (`src/styles/theme.ts:225`).
- Không thêm `Switch` của MUI (dùng `ModernToggle`), không thêm `<input type="date">` (dùng `ModernDateTimePicker`).
- Báo lỗi form 3 tầng: lỗi một ô ⇒ viền đỏ + helper dưới ô; **không disable nút submit để chặn lỗi**.
- Bug fix ⇒ test đỏ TRƯỚC rồi mới sửa. File mới trong `src/lib`, `src/app/api/**` ⇒ có `.test.ts`; component/hook mới có logic ⇒ có `.test.tsx`/`.test.ts`. Ngưỡng ~70% coverage code mới.
- `npx prettier --write <đúng các file đã sửa>` — **không** `npm run format`.
- `LessonPane.tsx` là file **chịu lực layout** ⇒ Task 8 bắt buộc `npm run test:layout` + dán số đo vào Decision Log.

## Review Focus

1. **Bài có câu hỏi nhưng mọi câu 0 điểm** ⇒ tổng = 0 < `min(1)` của zod. Người dùng chờ: bấm Lưu thấy banner "tổng điểm các câu phải lớn hơn 0", không có request. (Task 10a có test.)
2. **Giáo viên xoá hết câu hỏi** ⇒ ô Tổng điểm trở lại ô gõ tay, giá trị là số đã lưu lần trước, rubric dùng lại được. (Task 10a có test.)
3. **Học sinh nộp bài mà câu không có đáp án tham khảo** ⇒ không gọi `/assignment/hints`, không hiện khung đáp án rỗng. (Task 6 có test đếm số lần `fetch`.)
4. **Route hints lỗi mạng / trả `locked`** sau khi nộp ⇒ màn đã nộp vẫn hiện đủ bài làm, chỉ thiếu khung đáp án; không toast. (Task 3 có test.)
5. **Lỗi lưu chỉ thẳng một câu (vd. "Câu 3: phương án trống")** khi khung soạn đang mở câu 1 ⇒ khung soạn phải tự chuyển sang câu 3 để giáo viên thấy ô sai. (Task 10b có test.)

---

### Task 0: Khởi động phiên

**Files:** không sửa code.

- [ ] **Step 1: Kiểm nhánh và cây làm việc**

Run: `git branch --show-current && git status --porcelain && git log --oneline -5`
Expected: nhánh `feat/assignment-layout-redesign`, cây sạch, commit đầu là
`docs: D-425 — spec + plan làm lại layout Bài tập`.
`git status` có `AGENTS.md` bị sửa (khối `nextjs-agent-rules` do `next dev` chèn) ⇒ xem diff, chắc chỉ
có khối đó rồi `git checkout -- AGENTS.md` (PROJECT_MEMORY §2.8).

- [ ] **Step 2: Đọc tài liệu theo thứ tự**

`docs/agent-handbook/PROJECT_MEMORY.md` → `AGENTS.md` → spec (toàn bộ) → plan này (toàn bộ).

- [ ] **Step 3: Kiểm điều kiện chạy cổng layout (Task 8 cần)**

`playwright.layout.config.ts` đọc `LAYOUT_PLAYER_URL` (link `?share=` của khoá `qa-layout`) từ
`process.env`. Kiểm biến có trong shell **hoặc** trong `.env.local`:
`node -e "require('dotenv').config({path:'.env.local'});console.log(!!process.env.LAYOUT_PLAYER_URL)"`.
In `false` ⇒ **dừng, hỏi owner** ngay bây giờ (không đợi tới Task 8). Có trong `.env.local` mà không
có trong shell ⇒ ở Task 8 chạy với biến đã nạp (ví dụ PowerShell:
`$env:LAYOUT_PLAYER_URL = "<giá trị>"; npm run test:layout`) — **không** in giá trị ra ledger/commit. Không tự chạy
`npm run seed:qa-layout` (lệnh ghi DB — `ANTIGRAVITY.md` §7.3) trừ khi owner bảo.

- [ ] **Step 4: Tạo ledger**

`.superpowers/` đã bị ignore (`.gitignore:44`). Tạo
`.superpowers/sdd/2026-10-14-assignment-layout-redesign/progress.md`:

```markdown
# SDD ledger — plan: docs/superpowers/plans/2026-10-14-assignment-layout-redesign.md

BASE: <git rev-parse HEAD>
```

- [ ] **Step 5: Đo mốc test trước khi sửa**

Run: `npm test 2>&1 | tail -n 15`
Ghi dòng `Test Files` / `Tests` vào ledger. Đỏ có sẵn ở đây **không** phải do bạn; mọi đỏ mới sau
này **là** do bạn.

---

### Task 1: Lỗi sai mật khẩu mở khoá — đúng ngôn ngữ, gắn vào ô Mật khẩu (bug fix)

**Files:**

- Modify: `src/lib/access-unlock.ts:1-12` (import), `:115-117`
- Modify: `src/app/courses/components/UnlockForm.tsx` (dùng `useFormErrors`)
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (khối `errors.domain`)
- Test: `src/lib/access-unlock.test.ts:114-120`, `src/app/api/modules/[id]/unlock/route.test.ts:97-106`, `src/app/courses/components/UnlockForm.test.tsx`

**Interfaces:**

- Produces: body lỗi `{ success:false, error:"UNLOCK_PASSWORD_INCORRECT", field:"password" }`, status 403.

- [ ] **Step 1: Sửa 2 test server cho đỏ.** Trong `src/lib/access-unlock.test.ts` test "sai mật khẩu ⇒ 403, không ghi" thay dòng assert `error`:

```ts
const body = await res.json();
expect(body.error).toBe("UNLOCK_PASSWORD_INCORRECT");
expect(body.field).toBe("password");
```

(bỏ dòng `expect((await res.json()).error).toBe("Incorrect password");`). Làm tương tự trong `src/app/api/modules/[id]/unlock/route.test.ts` test "returns 403 on the wrong password and records nothing": thay `expect(body.error).toBe("Incorrect password");` bằng

```ts
expect(body.error).toBe("UNLOCK_PASSWORD_INCORRECT");
expect(body.field).toBe("password");
```

- [ ] **Step 2: Thêm test client cho đỏ** vào `UnlockForm.test.tsx` (trong `describe("UnlockForm")`):

```tsx
it("BUG: sai mật khẩu hiện lỗi ĐÚNG NGÔN NGỮ dưới ô Mật khẩu, không phải câu tiếng Anh của server", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => ({
        success: false,
        error: "UNLOCK_PASSWORD_INCORRECT",
        field: "password",
      }),
    })),
  );
  renderWithProviders(withSnackbar(<UnlockForm scope="section" targetId="s1" />), {
    locale: "vi",
  });
  fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
    target: { value: "sai" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Mở khóa" }));

  const input = document.querySelector('input[type="password"]') as HTMLInputElement;
  await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
  const helperId = input.getAttribute("aria-describedby");
  expect(helperId).toBeTruthy();
  expect(document.getElementById(helperId!)).toHaveTextContent(
    "Mật khẩu chưa đúng. Hãy kiểm tra lại với giáo viên.",
  );
  expect(screen.queryByText(/Incorrect password|UNLOCK_PASSWORD_INCORRECT/)).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
});
```

- [ ] **Step 3: Chạy, thấy ĐỎ cả 3.**

Run: `npx vitest run src/lib/access-unlock.test.ts "src/app/api/modules/[id]/unlock/route.test.ts" src/app/courses/components/UnlockForm.test.tsx`
Expected: FAIL — server trả `"Incorrect password"`; client không có `aria-invalid`.

- [ ] **Step 4: Sửa server.** `src/lib/access-unlock.ts`: sửa import dòng 4 thành `import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";` và thay dòng 115-117:

```ts
if (!verifyModulePassword(password, target.passwordHash)) {
  // Mã, không phải câu tiếng Anh: client dịch qua `errors.domain.<CODE>` và
  // `field` đưa lỗi về đúng ô Mật khẩu (tầng 1). handleApiError ở catch dưới.
  throw new DomainError("UNLOCK_PASSWORD_INCORRECT", 403, "password");
}
```

- [ ] **Step 5: Thêm i18n.** Trong khối `errors.domain` (vi.ts gần dòng 139, en.ts khối tương ứng) thêm:

vi: `UNLOCK_PASSWORD_INCORRECT: "Mật khẩu chưa đúng. Hãy kiểm tra lại với giáo viên.",`
en: `UNLOCK_PASSWORD_INCORRECT: "Incorrect password. Check it with your teacher.",`

- [ ] **Step 6: Sửa `UnlockForm.tsx` sang `useFormErrors`.** Thay state `error` + khối `submit` + phần render lỗi/ô mật khẩu:

```tsx
import { useFormErrors } from "@/hooks/useFormErrors";
// (bỏ import serverErrorMessage nếu không còn dùng)

const [pending, setPending] = useState(false);
const { fieldProps, formError, formErrorProps, submit, clearField } = useFormErrors({
  t,
  onSystemError: (message) => snackbar.error(message),
  idPrefix: "unlock",
  fallbacks: { form: t("courses.unlock.failed"), system: t("courses.unlock.error") },
});

const onSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  setPending(true);
  const result = await submit(() =>
    fetch(`${BASE[scope]}/${targetId}/unlock${simulate ? "?simulate=1" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }),
  );
  setPending(false);
  if (!result.ok) return;
  snackbar.success(t(`${COPY[scope]}.success`));
  router.refresh();
};
```

Render: `<Box component="form" onSubmit={onSubmit} …>`; banner `{formError ? <ModernAlert severity="error" sx={{ width: "100%" }} {...formErrorProps}>{formError}</ModernAlert> : null}`; ô mật khẩu thêm `{...fieldProps("password")}` và `onChange={(e) => { setPassword(e.target.value); clearField("password"); }}`.

Lưu ý hành vi đổi có chủ đích: lỗi 5xx / mất mạng nay là **toast** (tầng 3), không còn nằm trong banner. Câu văn xuôi của server (vd. rate-limit 429) vẫn hiện ở banner (tầng 2) — test "surfaces the server error" giữ nguyên.

- [ ] **Step 7: Chạy lại, thấy XANH.** Cùng lệnh Step 3. Expected: PASS toàn bộ (kể cả các test cũ của UnlockForm).

- [ ] **Step 8: Commit.**

```bash
npx prettier --write src/lib/access-unlock.ts src/lib/access-unlock.test.ts "src/app/api/modules/[id]/unlock/route.test.ts" src/app/courses/components/UnlockForm.tsx src/app/courses/components/UnlockForm.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add <các file trên>
git commit -m "fix(unlock): sai mật khẩu là lỗi tầng 1 đúng ngôn ngữ, không còn câu tiếng Anh"
```

---

### Task 2: Helper thuần — tách tiêu đề câu, cờ `hasAnswerKey`

**Files:**

- Modify: `src/lib/assignment-questions.ts:73-74` (type), `:142-170` (`stripQuestionHints`), thêm 2 hàm
- Test: `src/lib/assignment-questions.test.ts`

**Interfaces:**

- Produces:
  - `type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation"> & { hasAnswerKey?: boolean }`
  - `splitPrompt(prompt: string): { title: string; rest: string | null }`
  - `questionHasAnswerKey(q: PublicAssignmentQuestion | AssignmentQuestion): boolean`

- [ ] **Step 1: Viết test đỏ** (thêm vào `assignment-questions.test.ts`, import `splitPrompt`, `questionHasAnswerKey`):

```ts
describe("splitPrompt", () => {
  it("dòng đầu là tiêu đề, phần còn lại là phụ đề", () => {
    expect(splitPrompt("Hà nên chọn cách nào?\nLựa chọn phương án và nêu lí do.")).toEqual({
      title: "Hà nên chọn cách nào?",
      rest: "Lựa chọn phương án và nêu lí do.",
    });
  });
  it("một dòng ⇒ rest null; CRLF và khoảng trắng thừa bị cắt", () => {
    expect(splitPrompt("  Define entropy  ")).toEqual({ title: "Define entropy", rest: null });
    expect(splitPrompt("A\r\n\r\n")).toEqual({ title: "A", rest: null });
    expect(splitPrompt("A\r\nB\nC")).toEqual({ title: "A", rest: "B\nC" });
  });
});

describe("questionHasAnswerKey", () => {
  it("đọc cờ public của học sinh", () => {
    expect(questionHasAnswerKey({ ...q(), hasAnswerKey: true })).toBe(true);
    expect(questionHasAnswerKey({ ...q(), hasAnswerKey: false })).toBe(false);
  });
  it("đọc thẳng sample/explanation trong payload đầy đủ của giáo viên", () => {
    expect(questionHasAnswerKey(q({ sample: "s" }))).toBe(true);
    expect(questionHasAnswerKey(q({ explanation: "e" }))).toBe(true);
    expect(questionHasAnswerKey(q())).toBe(false);
  });
});
```

Và sửa test `stripQuestionHints` "removes sample and explanation": object kỳ vọng thêm `hasAnswerKey: true`; thêm một test:

```ts
it("câu không có đáp án ⇒ hasAnswerKey false", () => {
  expect(stripQuestionHints([q()])![0].hasAnswerKey).toBe(false);
});
```

- [ ] **Step 2: Chạy, ĐỎ.** Run: `npx vitest run src/lib/assignment-questions.test.ts` — Expected: FAIL (hàm chưa có).

- [ ] **Step 3: Cài đặt.** Trong `assignment-questions.ts`:

```ts
/** What a learner is allowed to see — answer key removed. `hasAnswerKey` says
 *  only THAT a key exists (the hints route already discloses `available`), so
 *  the player can skip the hints request when there is nothing to fetch. */
export type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation"> & {
  hasAnswerKey?: boolean;
};
```

Trong `stripQuestionHints`, thêm vào object trả về (sau `hint: q.hint,`): `hasAnswerKey: !!(q.sample || q.explanation),` — cùng điều kiện với bộ lọc của route hints (`hints/route.ts`: `q.sample || q.explanation`).

Thêm 2 hàm:

```ts
/** First line = the question's title, the rest = a smaller sub-line (owner, 2026-10-14). */
export function splitPrompt(prompt: string): { title: string; rest: string | null } {
  const text = prompt.replace(/\r\n/g, "\n").trim();
  const nl = text.indexOf("\n");
  if (nl < 0) return { title: text, rest: null };
  const rest = text.slice(nl + 1).trim();
  return { title: text.slice(0, nl).trim(), rest: rest || null };
}

/** Learner payload carries `hasAnswerKey`; the teacher's full payload carries the key itself. */
export function questionHasAnswerKey(q: PublicAssignmentQuestion | AssignmentQuestion): boolean {
  if ("hasAnswerKey" in q && q.hasAnswerKey === true) return true;
  return ("sample" in q && !!q.sample) || ("explanation" in q && !!q.explanation);
}
```

- [ ] **Step 4: Chạy, XANH.** Cùng lệnh. Chạy thêm `npx vitest run "src/app/api/lessons/[id]/submissions" "src/app/api/lessons/[id]/assignment"` — test route có thể so `toEqual` trên câu public ⇒ nếu đỏ chỉ vì thiếu `hasAnswerKey`, thêm trường đó vào object kỳ vọng (không đổi gì khác).

- [ ] **Step 5: Commit** — `feat(assignment): splitPrompt + cờ hasAnswerKey trên câu hỏi public`.

---

### Task 3: Hook `useAssignmentAnswerKey`

**Files:**

- Create: `src/hooks/useAssignmentAnswerKey.ts`
- Test: `src/hooks/useAssignmentAnswerKey.test.ts` (project `dom` nhận `src/hooks/**/*.test.{ts,tsx}`)

**Interfaces:**

- Produces: `type AnswerKeyEntry = { sample: string | null; explanation: string | null }`, `type AnswerKeyMap = Record<string, AnswerKeyEntry>`, `useAssignmentAnswerKey(lessonId: string, enabled: boolean, reloadKey: string | null): AnswerKeyMap`

- [ ] **Step 1: Test đỏ:**

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useAssignmentAnswerKey } from "./useAssignmentAnswerKey";

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });

afterEach(() => vi.unstubAllGlobals());

describe("useAssignmentAnswerKey", () => {
  it("enabled=false ⇒ không gọi mạng, trả rỗng", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { result } = renderHook(() => useAssignmentAnswerKey("l1", false, null));
    expect(result.current).toEqual({});
    expect(f).not.toHaveBeenCalled();
  });

  it("đã mở ⇒ map theo questionId", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        ok({
          available: true,
          locked: false,
          hints: [{ questionId: "q1", prompt: "P", sample: "Cách 2.", explanation: null }],
        }),
      ),
    );
    const { result } = renderHook(() => useAssignmentAnswerKey("l1", true, "t1"));
    await waitFor(() =>
      expect(result.current).toEqual({ q1: { sample: "Cách 2.", explanation: null } }),
    );
    expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints");
  });

  it("locked hoặc lỗi mạng ⇒ rỗng, không ném", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ok({ available: true, locked: true, hints: [] })),
    );
    const a = renderHook(() => useAssignmentAnswerKey("l1", true, "t1"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(a.result.current).toEqual({});

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    const b = renderHook(() => useAssignmentAnswerKey("l1", true, "t2"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(b.result.current).toEqual({});
  });

  it("reloadKey đổi ⇒ tải lại", async () => {
    const f = vi.fn(async () => ok({ available: true, locked: false, hints: [] }));
    vi.stubGlobal("fetch", f);
    const { rerender } = renderHook(({ k }) => useAssignmentAnswerKey("l1", true, k), {
      initialProps: { k: "a" },
    });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    rerender({ k: "b" });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
  });
});
```

- [ ] **Step 2: Chạy, ĐỎ** — `npx vitest run src/hooks/useAssignmentAnswerKey.test.ts` (module chưa có).

- [ ] **Step 3: Cài đặt:**

```ts
"use client";

import { useEffect, useState } from "react";

export type AnswerKeyEntry = { sample: string | null; explanation: string | null };
export type AnswerKeyMap = Record<string, AnswerKeyEntry>;

const EMPTY: AnswerKeyMap = {};

/**
 * The teacher's reference answers, shown under each question once the learner
 * has submitted (owner, 2026-10-14). The server alone decides whether they are
 * unlocked (`hintsUnlocked`); a locked or failed response simply yields nothing —
 * the submitted work is still on screen and the rail's "Hints" tab still exists,
 * so a toast here would interrupt for no gain.
 *
 * `reloadKey` (the submission's `submittedAt`) refetches after a resubmit.
 */
export function useAssignmentAnswerKey(
  lessonId: string,
  enabled: boolean,
  reloadKey: string | null,
): AnswerKeyMap {
  const [keys, setKeys] = useState<AnswerKeyMap>(EMPTY);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/assignment/hints`);
        const json = await res.json();
        if (cancelled || !res.ok || json?.success !== true || json.data?.locked) return;
        const next: AnswerKeyMap = {};
        for (const h of json.data.hints ?? []) {
          next[h.questionId] = { sample: h.sample ?? null, explanation: h.explanation ?? null };
        }
        setKeys(next);
      } catch {
        // Non-critical — see the note above.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, enabled, reloadKey]);

  return enabled ? keys : EMPTY;
}
```

- [ ] **Step 4: XANH** — cùng lệnh.
- [ ] **Step 5: Commit** — `feat(assignment): hook tải đáp án tham khảo sau khi nộp`.

---

### Task 4: `AssignmentFacts` — hàng 4 ô thay cho chip "100 bài tập" (bug fix #5)

**Files:**

- Create: `src/app/courses/components/AssignmentFacts.tsx`
- Test: `src/app/courses/components/AssignmentFacts.test.tsx`
- Modify: `vi.ts` / `en.ts` khối `courses.assignment`

**Interfaces:**

- Produces:
  - `type AssignmentStatusKind = "notSubmitted" | "overdue" | "closed" | "submitted" | "graded" | "returned"`
  - `assignmentStatusKind(opts: { submissionStatus: "SUBMITTED" | "GRADED" | "RETURNED" | null; overdue: boolean; closed: boolean }): AssignmentStatusKind`
  - `default function AssignmentFacts(props: { maxPoints: number; due: Date | null; questionCount: number; status: AssignmentStatusKind })`

- [ ] **Step 1: i18n** — thêm vào `courses.assignment` (vi / en):

```ts
// vi
facts: {
  totalPoints: "Tổng điểm",
  points: "{count} điểm",
  due: "Hạn nộp",
  noDue: "Không có hạn",
  questions: "Số câu",
  questionCount: "{count} câu",
  status: "Trạng thái",
},
statusKind: {
  notSubmitted: "Chưa nộp",
  overdue: "Quá hạn",
  closed: "Đã đóng",
  submitted: "Đã nộp",
  graded: "Đã chấm",
  returned: "Cần sửa",
},
// en
facts: {
  totalPoints: "Total points",
  points: "{count} points",
  due: "Due",
  noDue: "No due date",
  questions: "Questions",
  questionCount: "{count} questions",
  status: "Status",
},
statusKind: {
  notSubmitted: "Not submitted",
  overdue: "Overdue",
  closed: "Closed",
  submitted: "Submitted",
  graded: "Graded",
  returned: "Needs changes",
},
```

- [ ] **Step 2: Test đỏ** (`AssignmentFacts.test.tsx`):

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentFacts, { assignmentStatusKind } from "./AssignmentFacts";

describe("assignmentStatusKind", () => {
  it.each([
    [null, false, false, "notSubmitted"],
    [null, true, false, "overdue"],
    [null, true, true, "closed"],
    ["SUBMITTED", true, true, "submitted"],
    ["GRADED", false, false, "graded"],
    ["RETURNED", false, false, "returned"],
  ] as const)("%s / overdue=%s / closed=%s ⇒ %s", (s, overdue, closed, want) => {
    expect(assignmentStatusKind({ submissionStatus: s, overdue, closed })).toBe(want);
  });
});

describe("AssignmentFacts", () => {
  it("BUG #5: tổng điểm ghi 'điểm', không ghi tên loại bài", () => {
    renderWithProviders(
      <AssignmentFacts maxPoints={100} due={null} questionCount={2} status="notSubmitted" />,
      { locale: "vi" },
    );
    expect(screen.getByText("100 điểm")).toBeInTheDocument();
    expect(screen.queryByText(/bài tập/i)).toBeNull();
    expect(screen.getByText("Không có hạn")).toBeInTheDocument();
    expect(screen.getByText("2 câu")).toBeInTheDocument();
    expect(screen.getByText("Chưa nộp")).toBeInTheDocument();
  });

  it("không có câu hỏi ⇒ không có ô Số câu; có hạn ⇒ hiện giờ:phút ngày", () => {
    renderWithProviders(
      <AssignmentFacts
        maxPoints={10}
        due={new Date(2026, 9, 18, 20, 0)}
        questionCount={0}
        status="graded"
      />,
      { locale: "en" },
    );
    expect(screen.queryByText("Questions")).toBeNull();
    expect(screen.getByText("20:00 18/10/2026")).toBeInTheDocument();
    expect(screen.getByText("Graded")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: ĐỎ** — `npx vitest run src/app/courses/components/AssignmentFacts.test.tsx`.

- [ ] **Step 4: Cài đặt** `AssignmentFacts.tsx`:

```tsx
"use client";

import { Box, Typography } from "@mui/material";
import { format } from "date-fns";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export type AssignmentStatusKind =
  "notSubmitted" | "overdue" | "closed" | "submitted" | "graded" | "returned";

/** A submission's own state wins; without one the deadline decides. */
export function assignmentStatusKind(opts: {
  submissionStatus: "SUBMITTED" | "GRADED" | "RETURNED" | null;
  overdue: boolean;
  closed: boolean;
}): AssignmentStatusKind {
  if (opts.submissionStatus === "GRADED") return "graded";
  if (opts.submissionStatus === "RETURNED") return "returned";
  if (opts.submissionStatus === "SUBMITTED") return "submitted";
  if (opts.closed) return "closed";
  if (opts.overdue) return "overdue";
  return "notSubmitted";
}

const STATUS_COLOR: Record<AssignmentStatusKind, string> = {
  notSubmitted: "text.primary",
  overdue: "warning.dark",
  closed: "error.main",
  submitted: "primary.main",
  graded: "success.main",
  returned: "warning.dark",
};

/**
 * Total points · due · question count · status, replacing the old chips — one of
 * which read "100 bài tập" because it glued maxPoints to the lesson-type label.
 * A 1px-gap grid over a divider-coloured ground draws the cell rules, so the row
 * wraps on a narrow screen without orphaned borders (owner, 2026-10-14).
 */
export default function AssignmentFacts({
  maxPoints,
  due,
  questionCount,
  status,
}: {
  maxPoints: number;
  due: Date | null;
  questionCount: number;
  status: AssignmentStatusKind;
}) {
  const { t } = useTranslation();
  const cells: { label: string; value: string; color?: string }[] = [
    {
      label: t("courses.assignment.facts.totalPoints"),
      value: t("courses.assignment.facts.points", { count: maxPoints }),
    },
    {
      label: t("courses.assignment.facts.due"),
      value: due ? format(due, "HH:mm dd/MM/yyyy") : t("courses.assignment.facts.noDue"),
    },
    ...(questionCount > 0
      ? [
          {
            label: t("courses.assignment.facts.questions"),
            value: t("courses.assignment.facts.questionCount", { count: questionCount }),
          },
        ]
      : []),
    {
      label: t("courses.assignment.facts.status"),
      value: t(`courses.assignment.statusKind.${status}`),
      color: STATUS_COLOR[status],
    },
  ];
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        mb: 3,
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        gap: "1px",
        bgcolor: "divider",
        border: 1,
        borderColor: "divider",
        borderRadius: `${tokens.radius.md}px`,
        overflow: "hidden",
      }}
    >
      {cells.map((c) => (
        <Box key={c.label} sx={{ bgcolor: "background.paper", px: 2, py: 1.5 }}>
          <Typography component="dt" variant="caption" color="text.secondary">
            {c.label}
          </Typography>
          <Typography component="dd" sx={{ m: 0, fontWeight: 600, color: c.color }}>
            {c.value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
```

(Kiểm `tokens.radius.md` có trong `src/styles/color.ts` trước khi dùng — `AssignmentConfigPanel.tsx:506` đang dùng `tokens.radius.md`, nên có.)

- [ ] **Step 5: XANH**, prettier, commit — `feat(assignment): hàng thông tin bài tập thay chip (sửa "100 bài tập")`.

---

### Task 5: `AssignmentQuestionField` — thẻ câu hỏi có số, tiêu đề, lời kể tình huống, gợi ý thu gọn

**Files:**

- Modify: `src/app/courses/components/AssignmentQuestionField.tsx:48-108`, `:145-148`
- Modify: `vi.ts`/`en.ts` (`courses.assignment`)
- Test: `src/app/courses/components/AssignmentQuestionField.test.tsx`

**Interfaces:**

- Consumes: `splitPrompt` (Task 2).
- Props giữ nguyên `{ question, index, value, onChange, disabled }`.

- [ ] **Step 1: i18n** (`courses.assignment`): vi `questionPoints: "{count} điểm"`, `scenarioLabel: "Tình huống"`, `showHint: "Xem gợi ý"`, `hideHint: "Ẩn gợi ý"`; en `questionPoints: "{count} points"`, `scenarioLabel: "Scenario"`, `showHint: "Show hint"`, `hideHint: "Hide hint"`.

- [ ] **Step 2: Sửa test cho đỏ.** Trong `AssignmentQuestionField.test.tsx`:
  - Các assert `getByText("1. Define entropy")`, `"3. Define entropy"`, `"2. Write an essay"` đổi thành: `expect(screen.getByRole("heading", { name: "Define entropy" })).toBeInTheDocument()` và badge `expect(screen.getByText("3")).toBeInTheDocument()` (đúng số tương ứng).
  - Test T-18: thay `expect(screen.getByText("Nghĩ tới nhịp tim.")).toBeInTheDocument();` bằng

```tsx
expect(screen.queryByText("Nghĩ tới nhịp tim.")).toBeNull();
fireEvent.click(screen.getByRole("button", { name: "Show hint" }));
expect(screen.getByText("Nghĩ tới nhịp tim.")).toBeInTheDocument();
expect(screen.getByRole("button", { name: "Hide hint" })).toHaveAttribute("aria-expanded", "true");
```

- Thêm test:

```tsx
it("đề bài nhiều dòng: dòng đầu là heading, phần sau là phụ đề; hiện điểm của câu", () => {
  renderWithProviders(
    <AssignmentQuestionField
      question={{
        id: "q1",
        prompt: "Hà nên chọn cách nào?\nLựa chọn phương án và nêu lí do.",
        inputKind: "SHORT",
        maxPoints: 40,
      }}
      index={0}
      value=""
      onChange={() => {}}
    />,
    { locale: "en" },
  );
  expect(screen.getByRole("heading", { name: "Hà nên chọn cách nào?" })).toBeInTheDocument();
  expect(screen.getByText("Lựa chọn phương án và nêu lí do.")).toBeInTheDocument();
  expect(screen.getByText("40 points")).toBeInTheDocument();
});

it("câu 0 điểm không hiện nhãn điểm", () => {
  renderWithProviders(
    <AssignmentQuestionField
      question={{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 0 }}
      index={0}
      value=""
      onChange={() => {}}
    />,
    { locale: "en" },
  );
  expect(screen.queryByText("0 points")).toBeNull();
});
```

(Đọc phần đầu file test để dùng đúng helper render/import đang có; nếu file render khác `renderWithProviders`, theo cách của file.)

- [ ] **Step 3: ĐỎ** — `npx vitest run src/app/courses/components/AssignmentQuestionField.test.tsx`.

- [ ] **Step 4: Cài đặt.** Thay khối return của `AssignmentQuestionField` (dòng 48-107):

```tsx
const [hintOpen, setHintOpen] = useState(false);
const { title, rest } = splitPrompt(question.prompt);
const headingId = `assignment-q${index}-title`;

return (
  <Paper
    variant="outlined"
    component="section"
    aria-labelledby={headingId}
    sx={{ p: { xs: 2, md: 3 }, mb: 2, borderRadius: `${tokens.radius.lg}px` }}
  >
    <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", mb: 2 }}>
      <Box
        aria-hidden
        sx={{
          flexShrink: 0,
          width: 36,
          height: 36,
          borderRadius: `${tokens.radius.sm}px`,
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "grid",
          placeItems: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 700,
        }}
      >
        {index + 1}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography id={headingId} component="h3" variant="h6" sx={{ lineHeight: 1.3 }}>
          {title}
        </Typography>
        {rest ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ whiteSpace: "pre-wrap", mt: 0.25 }}
          >
            {rest}
          </Typography>
        ) : null}
      </Box>
      {question.maxPoints > 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0, pt: 0.75 }}>
          {t("courses.assignment.questionPoints", { count: question.maxPoints })}
        </Typography>
      ) : null}
    </Stack>

    {question.context ? (
      <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", mb: 2 }}>
        <Box
          aria-hidden
          sx={{
            flexShrink: 0,
            width: 40,
            height: 40,
            borderRadius: "50%",
            bgcolor: "warning.100",
            color: "warning.dark",
            display: "grid",
            placeItems: "center",
          }}
        >
          <UserCircleIcon size={22} />
        </Box>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            bgcolor: "warning.50",
            px: 2,
            py: 1.5,
            borderRadius: `4px ${tokens.radius.lg}px ${tokens.radius.lg}px ${tokens.radius.lg}px`,
          }}
        >
          <Typography
            variant="caption"
            sx={{ fontWeight: 700, color: "warning.dark", display: "block" }}
          >
            {t("courses.assignment.scenarioLabel")}
          </Typography>
          <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }}>
            {question.context}
          </Typography>
        </Box>
      </Stack>
    ) : null}

    {/* …giữ nguyên khối isChoice / SHORT / LONG và LimitCounter như cũ… */}

    {question.hint ? (
      <Box sx={{ mt: 2, pt: 1, borderTop: 1, borderColor: "divider", borderTopStyle: "dashed" }}>
        <ModernButton
          buttonVariant="ghost"
          size="small"
          startIcon={<LightbulbIcon size={18} />}
          aria-expanded={hintOpen}
          onClick={() => setHintOpen((v) => !v)}
        >
          {hintOpen ? t("courses.assignment.hideHint") : t("courses.assignment.showHint")}
        </ModernButton>
        <Collapse in={hintOpen} unmountOnExit>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>
            {question.hint}
          </Typography>
        </Collapse>
      </Box>
    ) : null}
  </Paper>
);
```

Imports thêm: `Collapse, Paper` từ `@mui/material`; `useState` từ `react`; `ModernButton` (`@/components/ModernButton`); `LightbulbIcon, UserCircleIcon` (`@/components/icons`); `splitPrompt` (`@/lib/assignment-questions`). Bỏ import `ModernAlert` nếu không còn dùng. Dòng "giữ nguyên" là **đúng** khối dòng 72-99 hiện tại, không sửa gì trong đó. Trong `ChoiceInput` dòng 147 đổi `aria-label={question.prompt}` thành `aria-label={splitPrompt(question.prompt).title}`.

Kiểm trước khi viết: `ModernButton` có forward `aria-expanded` (là prop DOM của MUI Button — đọc `src/components/ModernButton/index.tsx` để chắc), và `buttonVariant="ghost"` là giá trị hợp lệ (`AssignmentConfigPanel.tsx:473` đang dùng).

- [ ] **Step 5: XANH**, prettier, commit — `feat(assignment): thẻ câu hỏi có số, tiêu đề, tình huống, gợi ý thu gọn`.

---

### Task 6: `AssignmentAnswerKey` + `AssignmentSubmit` — bỏ "Bài làm của bạn", hàng thông tin, thanh nộp dính đáy, đáp án dưới từng câu

**Files:**

- Create: `src/app/courses/components/AssignmentAnswerKey.tsx` + `AssignmentAnswerKey.test.tsx`
- Modify: `src/app/courses/components/AssignmentSubmit.tsx`
- Modify: `vi.ts`/`en.ts` (`courses.assignment`)
- Test: `AssignmentSubmit.test.tsx`, `AssignmentSubmit.branches.test.tsx`

**Interfaces:**

- Consumes: `AssignmentFacts`, `assignmentStatusKind` (Task 4); `useAssignmentAnswerKey`, `AnswerKeyEntry` (Task 3); `questionHasAnswerKey`, `splitPrompt` (Task 2).
- Produces: `default function AssignmentAnswerKey(props: { entry: AnswerKeyEntry | undefined })` — trả `null` khi không có gì để hiện.

- [ ] **Step 1: i18n** (`courses.assignment`): vi `answerKeyTitle: "Đáp án tham khảo của giáo viên"`, `answerKeyNote: "Đây là bài mẫu để em tự đối chiếu. Điểm do giáo viên chấm."`, `answeredProgress: "{answered}/{total} câu đã trả lời"`; en `answerKeyTitle: "Teacher's reference answer"`, `answerKeyNote: "Use it to check your own work. Your teacher gives the grade."`, `answeredProgress: "{answered}/{total} questions answered"`. **Xoá** key `yourWork` ở cả hai locale.

- [ ] **Step 2: Test `AssignmentAnswerKey` (đỏ):**

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentAnswerKey from "./AssignmentAnswerKey";

describe("AssignmentAnswerKey", () => {
  it("không có entry hoặc cả hai trường rỗng ⇒ không render gì", () => {
    const a = renderWithProviders(<AssignmentAnswerKey entry={undefined} />, { locale: "en" });
    expect(a.container).toBeEmptyDOMElement();
    a.unmount();
    const b = renderWithProviders(
      <AssignmentAnswerKey entry={{ sample: null, explanation: "  " }} />,
      { locale: "en" },
    );
    expect(b.container).toBeEmptyDOMElement();
  });

  it("hiện bài mẫu + giải thích dưới tiêu đề đáp án", () => {
    renderWithProviders(
      <AssignmentAnswerKey entry={{ sample: "Cách 2.", explanation: "Tăng dần an toàn hơn." }} />,
      { locale: "en" },
    );
    expect(screen.getByRole("heading", { name: "Teacher's reference answer" })).toBeInTheDocument();
    expect(screen.getByText("Cách 2.")).toBeInTheDocument();
    expect(screen.getByText("Tăng dần an toàn hơn.")).toBeInTheDocument();
  });

  it("chỉ có giải thích ⇒ không có nhãn bài mẫu", () => {
    renderWithProviders(<AssignmentAnswerKey entry={{ sample: null, explanation: "Vì…" }} />, {
      locale: "en",
    });
    expect(screen.queryByText("Sample answer")).toBeNull();
    expect(screen.getByText("Vì…")).toBeInTheDocument();
  });
});
```

(Nhãn `Sample answer` / `Explanation` lấy từ key có sẵn `courses.assignment.hintsSampleLabel` / `hintsExplanationLabel` — đọc giá trị en thật trong `en.ts` gần dòng 1549 rồi sửa chuỗi trong test cho khớp.)

- [ ] **Step 3: Cài `AssignmentAnswerKey.tsx`:**

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import { BookOpenIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { AnswerKeyEntry } from "@/hooks/useAssignmentAnswerKey";
import { tokens } from "@/styles/color";

/** The teacher's reference answer for ONE question, under the learner's own answer. */
export default function AssignmentAnswerKey({ entry }: { entry: AnswerKeyEntry | undefined }) {
  const { t } = useTranslation();
  const sample = entry?.sample?.trim() || null;
  const explanation = entry?.explanation?.trim() || null;
  if (!sample && !explanation) return null;
  return (
    <Box
      component="section"
      sx={{ mt: 1.5, p: 2, bgcolor: "action.hover", borderRadius: `${tokens.radius.md}px` }}
    >
      <Stack
        component="h4"
        direction="row"
        sx={{ m: 0, mb: 1, alignItems: "center", gap: 1, typography: "subtitle2" }}
      >
        <BookOpenIcon size={18} />
        {t("courses.assignment.answerKeyTitle")}
      </Stack>
      {sample ? (
        <>
          <Typography variant="caption" color="text.secondary">
            {t("courses.assignment.hintsSampleLabel")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mb: explanation ? 1 : 0 }}>
            {sample}
          </Typography>
        </>
      ) : null}
      {explanation ? (
        <>
          <Typography variant="caption" color="text.secondary">
            {t("courses.assignment.hintsExplanationLabel")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {explanation}
          </Typography>
        </>
      ) : null}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
        {t("courses.assignment.answerKeyNote")}
      </Typography>
    </Box>
  );
}
```

Chạy test Step 2 ⇒ XANH.

- [ ] **Step 4: Sửa test `AssignmentSubmit` cho đỏ.**
  - Thay mọi `await screen.findByText("Your work")` (26 chỗ ở 2 file) bằng `await screen.findByText("Total points")` — hàng thông tin luôn hiện khi assignment đã tải. Ở `AssignmentSubmit.test.tsx:353` (`queryByText("Your work")…not`), thay bằng assert form không còn: `expect(screen.queryByRole("button", { name: "Submit" })).toBeNull()` (đọc test đó trước để chọn đúng nút mà nó đang nói tới).
  - Thêm test (vào `AssignmentSubmit.test.tsx`, dùng cùng `jsonResponse` / `fetch` stub của file):

```tsx
it("đã nộp + câu có đáp án ⇒ hiện đáp án tham khảo NGAY dưới câu đó", async () => {
  (fetch as ReturnType<typeof vi.fn>)
    .mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: {
            ...ASSIGNMENT,
            questions: [
              {
                id: "q1",
                prompt: "Explain your reasoning",
                inputKind: "SHORT",
                maxPoints: 10,
                hasAnswerKey: true,
              },
            ],
          },
          submission: {
            status: "SUBMITTED",
            grade: null,
            feedback: null,
            rubricScores: null,
            content: null,
            answers: { q1: "Because." },
            attachments: null,
            submittedAt: "2026-10-14T10:00:00.000Z",
          },
        },
      }),
    )
    .mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          available: true,
          locked: false,
          hints: [{ questionId: "q1", prompt: "x", sample: "Model answer.", explanation: null }],
        },
      }),
    );
  renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
    locale: "en",
  });
  expect(await screen.findByText("Model answer.")).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints");
});

it("đã nộp nhưng KHÔNG câu nào có đáp án ⇒ không gọi route hints", async () => {
  (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
    jsonResponse({
      success: true,
      data: {
        role: "student",
        assignment: ASSIGNMENT_WITH_QUESTION,
        submission: {
          status: "SUBMITTED",
          grade: null,
          feedback: null,
          rubricScores: null,
          content: null,
          answers: { q1: "Because." },
          attachments: null,
          submittedAt: "2026-10-14T10:00:00.000Z",
        },
      },
    }),
  );
  renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
    locale: "en",
  });
  await screen.findByText("Total points");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("thanh nộp đếm câu đã trả lời; không còn nhãn 'Your work'", async () => {
  (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
    jsonResponse({
      success: true,
      data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
    }),
  );
  const u = userEvent.setup();
  renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
    locale: "en",
  });
  expect(await screen.findByText("0/1 questions answered")).toBeInTheDocument();
  expect(screen.queryByText("Your work")).toBeNull();
  await u.type(screen.getByRole("textbox"), "Hi");
  expect(screen.getByText("1/1 questions answered")).toBeInTheDocument();
});

it("giáo viên xem trước (read-only) ⇒ không có thanh nộp", async () => {
  (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
    jsonResponse({
      success: true,
      data: { role: "teacher", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
    }),
  );
  renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview />, { locale: "en" });
  await screen.findByText("Total points");
  expect(screen.queryByText(/questions answered/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
});
```

(Nếu fixture `submission` trong file cần thêm trường nào khác, dùng đúng shape `Submission` ở `AssignmentSubmit.tsx:63-76`. Nhãn `"Submit"` lấy từ `en.ts` key `courses.assignment.submit` — kiểm giá trị thật.)

- [ ] **Step 5: ĐỎ** — `npx vitest run src/app/courses/components/AssignmentSubmit.test.tsx src/app/courses/components/AssignmentSubmit.branches.test.tsx`.

- [ ] **Step 6: Cài đặt trong `AssignmentSubmit.tsx`:**
  1. Ngay sau khối `useFormErrors` (sau dòng 140), **trước mọi `return` sớm** (luật hook):

```tsx
// Reference answers under each question once submitted (owner, 2026-10-14).
// Only asks when some question HAS a key, so a key-less assignment costs no
// request. One path for every role: the hints route decides what unlocks.
const answerKeyEnabled =
  !!submission && !editing && (assignment?.questions ?? []).some(questionHasAnswerKey);
const answerKeys = useAssignmentAnswerKey(
  lessonId,
  answerKeyEnabled,
  submission?.submittedAt ?? null,
);
```

2. Thay khối dòng 353-376 (`<Divider/>` + Stack chip) bằng:

```tsx
    <Box sx={{ mt: 3 }}>
      {readOnly ? (/* giữ nguyên ModernAlert previewNote */) : null}
      <AssignmentFacts
        maxPoints={assignment.maxPoints}
        due={due}
        questionCount={questions.length}
        status={assignmentStatusKind({
          submissionStatus: submission?.status ?? null,
          overdue,
          closed,
        })}
      />
```

3. Thay `<GroupCard label={t("courses.assignment.yourWork")} sx={{ gap: 2 }}>` … `</GroupCard>` (dòng 407-486) bằng `<Stack sx={{ gap: 2 }}>` … `</Stack>`, giữ nguyên mọi thứ bên trong **trừ** khối nút nộp (dòng 466-485), thay bằng thanh dính đáy:

```tsx
{
  readOnly ? null : (
    <Box
      sx={{
        position: "sticky",
        bottom: 0,
        zIndex: 1,
        mt: 1,
        py: 1.5,
        bgcolor: "background.paper",
        borderTop: 1,
        borderColor: "divider",
        display: "flex",
        alignItems: "center",
        gap: 2,
        flexWrap: "wrap",
      }}
    >
      {hasQuestions ? (
        <Box sx={{ flex: "1 1 200px", minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
            {t("courses.assignment.answeredProgress", {
              answered: answeredCount,
              total: questions.length,
            })}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={(answeredCount / questions.length) * 100}
            aria-hidden
            sx={{ height: 6, borderRadius: 3 }}
          />
        </Box>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}
      <ModernButton
        onClick={handleSubmit}
        disabled={uploading}
        loading={busy}
        loadingPosition="start"
      >
        {busy
          ? t("courses.assignment.submitting")
          : submission
            ? t("courses.assignment.resubmit")
            : t("courses.assignment.submit")}
      </ModernButton>
    </Box>
  );
}
```

với `const answeredCount = questions.filter((q) => answerHasContent(answers[q.id])).length;` đặt cạnh `hasWork` (dòng ~241). `answerHasContent` là hàm server dùng (`AssignmentSubmit.tsx:35`), nên đếm khớp luật "có bài làm" của server.

4. Trong `StatusCard`: thêm prop `answerKeys: AnswerKeyMap`; dòng 610-612 đổi `{i + 1}. {q.prompt}` thành `{i + 1}. {splitPrompt(q.prompt).title}`; ngay sau `<AssignmentAnswerView …/>` (dòng 613-617) thêm `<AssignmentAnswerKey entry={answerKeys[q.id]} />`. Truyền `answerKeys={answerKeys}` ở chỗ gọi `StatusCard` (dòng 390-397).
5. Bỏ import không còn dùng: `Divider` (nếu StatusCard vẫn dùng thì giữ), `GroupCard` (StatusCard vẫn dùng cho rubric/feedback ⇒ **giữ**), `ModernChip` (StatusCard vẫn dùng cho điểm ⇒ **giữ**), `CalendarIcon`, `GradeIcon` (bỏ nếu hết chỗ dùng). Thêm import `LinearProgress`, `AssignmentFacts, { assignmentStatusKind }`, `AssignmentAnswerKey`, `useAssignmentAnswerKey, type AnswerKeyMap`, `questionHasAnswerKey, splitPrompt`. Chạy `npm run lint -- src/app/courses/components/AssignmentSubmit.tsx` để bắt import thừa.

- [ ] **Step 7: XANH** — cùng lệnh Step 5, rồi cả thư mục: `npx vitest run src/app/courses/components`.

- [ ] **Step 8: Tự soi 4 vai trước commit** (ghi kết quả vào commit message):
  - student: form + thanh nộp; sau nộp có đáp án nếu câu có key.
  - teacher-owner xem player (`role === "teacher"`, read-only): không thanh nộp; không có submission ⇒ không gọi hints.
  - co-teacher ACCEPTED: server trả `role: "teacher"` cùng nhánh owner (`submissions/route.ts:61`) ⇒ giống owner.
  - admin: `isOwnerOrAdmin` ⇒ như owner.
  - mô phỏng (`simulate`): nộp thử dựng submission cục bộ ⇒ hook gọi hints, route trả unlocked cho owner ⇒ thấy đáp án sau khi nộp thử — khớp trải nghiệm học sinh. Ghi rủi ro: rail bên phải vẫn hiện đáp án cho giáo viên TRƯỚC khi nộp thử (hành vi cũ, ngoài phạm vi).

- [ ] **Step 9: Commit** — `feat(assignment): bỏ nhãn "Bài làm của bạn", thanh nộp dính đáy, đáp án dưới từng câu`.

---

### Task 7: `ModernDateTimePicker` — prop `labelPlacement="above"` (mở rộng component dùng chung — owner ĐÃ DUYỆT, spec §2.5)

> Chỉ thêm prop này. Không đổi hành vi mặc định, không đổi gì khác trong component. Cả file test cũ
> `src/components/ModernDateTimePicker/index.test.tsx` phải xanh nguyên.

**Files:**

- Modify: `src/components/ModernDateTimePicker/index.tsx` (props ~dòng 49-90, destructuring ~320-340, render 770-842)
- Test: `src/components/ModernDateTimePicker/index.test.tsx`

**Interfaces:**

- Produces: `labelPlacement?: "notched" | "above"` (mặc định `"notched"` — 9 call site hiện có không đổi).

- [ ] **Step 1: Test đỏ:**

```tsx
it("labelPlacement='above': nhãn nằm NGOÀI trigger, phía trên, và vẫn đặt tên cho trigger", () => {
  renderWithProviders(
    <ModernDateTimePicker mode="datetime" id="due" label="Due date" labelPlacement="above" />,
  );
  const trigger = screen.getByRole("button", { name: "Due date" });
  const label = document.getElementById("due-label")!;
  expect(trigger.contains(label)).toBe(false);
  expect(label.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("mặc định vẫn là nhãn nổi trong trigger", () => {
  renderWithProviders(<ModernDateTimePicker mode="datetime" id="due" label="Due date" />);
  const trigger = screen.getByRole("button", { name: "Due date" });
  expect(trigger.contains(document.getElementById("due-label"))).toBe(true);
});
```

- [ ] **Step 2: ĐỎ** — `npx vitest run src/components/ModernDateTimePicker/index.test.tsx`.
- [ ] **Step 3: Cài đặt.** Thêm vào interface: `/** "notched" (default) floats the label on the border; "above" puts it over the box like ModernTextField's labelPlacement="above", so the two line up in one row. */ labelPlacement?: "notched" | "above";`. Destructure `labelPlacement = "notched",`. Trong render: `const above = labelPlacement === "above" && !!label;`. Ngay đầu `<Box sx={{ width: … }}>` (dòng 771) thêm:

```tsx
{
  above ? (
    <Typography
      component="span"
      id={labelId}
      variant="subtitle2"
      sx={{ display: "block", mb: 0.75, color: error ? "error.main" : "text.primary" }}
    >
      {label}
    </Typography>
  ) : null;
}
```

và đổi điều kiện nhãn nổi dòng 823 từ `{label && (` thành `{label && !above && (`. `aria-labelledby={labelId}` trên trigger giữ nguyên ⇒ tên vẫn đúng. Kiểu chữ `subtitle2` + `mb: 0.75` khớp nhãn "above" của `ModernTextField` (`ModernTextField/index.tsx:146,156`).

- [ ] **Step 4: XANH** — cùng lệnh (cả file test cũ).
- [ ] **Step 5: Commit** — `feat(datetime-picker): labelPlacement="above" để thẳng hàng với ModernTextField`.

---

### Task 8: Tiêu đề "Hướng dẫn của giáo viên" cho bài Bài tập (`LessonInstructions` + `LessonPane` — FILE CHỊU LỰC)

**Files:**

- Modify: `src/app/courses/components/LessonInstructions.tsx:22-36`
- Modify: `src/app/courses/components/LessonPane.tsx:936-945`, `:1050`
- Create test: `src/app/courses/components/LessonInstructions.test.tsx`
- Modify: `vi.ts`/`en.ts` (`courses.player`)

- [ ] **Step 1: i18n** `courses.player.assignmentInstructionsTitle`: vi `"Hướng dẫn của giáo viên"`, en `"Teacher's instructions"`.
- [ ] **Step 2: Test đỏ** (`LessonInstructions.test.tsx`):

```tsx
import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import LessonInstructions from "./LessonInstructions";

describe("LessonInstructions", () => {
  it("mặc định dùng tiêu đề chung, mở sẵn, bấm thì thu gọn", () => {
    renderWithProviders(
      <LessonInstructions>
        <p>Body</p>
      </LessonInstructions>,
      { locale: "vi" },
    );
    const toggle = screen.getByRole("button", { name: /Thông tin bài học/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("nhận tiêu đề riêng", () => {
    renderWithProviders(
      <LessonInstructions title="Hướng dẫn của giáo viên">
        <p>Body</p>
      </LessonInstructions>,
      { locale: "vi" },
    );
    expect(screen.getByRole("button", { name: /Hướng dẫn của giáo viên/ })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: ĐỎ**, rồi cài: thêm prop `title?: string` vào `LessonInstructions` (đặt sau `sx`, có doc-comment "Overrides the shared heading — ASSIGNMENT passes its own"), và dòng 36 thành `const heading = title ?? t("courses.player.instructionsTitle");` (đổi các chỗ dùng `title` cũ trong file sang `heading`). Trong `LessonPane.tsx`: `instructionsPanel` nhận thêm tham số: `const instructionsPanel = (flush = false, panelTitle?: string) =>` và truyền `title={panelTitle}` cho `<LessonInstructions>`; nhánh ASSIGNMENT (dòng 1050) gọi `instructionsPanel(true, t("courses.player.assignmentInstructionsTitle"))`. Không đổi gì khác trong `LessonPane.tsx`.
- [ ] **Step 4: XANH** — `npx vitest run src/app/courses/components/LessonInstructions.test.tsx src/app/courses/components/LessonPane` (mọi test LessonPane hiện có phải xanh).
- [ ] **Step 5: Cổng layout (bắt buộc — đụng file chịu lực).** `npm run test:layout` (biến
      `LAYOUT_PLAYER_URL` đã kiểm ở Task 0 Step 3; **không commit / không in token**). Lệnh tự bật
      `next dev` nếu chưa chạy. Chép **toàn bộ dòng kết quả `list` reporter** (tên test + ✓/✘ + số
      passed/failed) vào ledger dưới `Task 8: test:layout`. Đỏ ⇒ **dừng, báo owner**, đi rà theo spec §8.6
      — **cấm** sửa assertion của suite layout. Xong thì dừng dev server theo PID cổng 3000
      (PROJECT_MEMORY §3 "Dev server mồ côi").
- [ ] **Step 6: Commit** — `feat(player): tiêu đề "Hướng dẫn của giáo viên" cho bài Bài tập`.

---

### Task 10a: `AssignmentConfigPanel` — lưới 3 cột thẳng hàng + Tổng điểm tự cộng

**Files:**

- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx:154-180`, `:226-241`, `:379-412`, `:910-917`, `:1063-1068`
- Modify: `vi.ts`/`en.ts` (`teach.assignment`)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx`

**Interfaces:**

- Consumes: `labelPlacement="above"` của `ModernDateTimePicker` (Task 7).
- Produces trong panel: `const effectiveMaxPoints = hasQuestions ? questionSum : cfg.maxPoints;`

- [ ] **Step 1: i18n** `teach.assignment`: vi `totalPoints: "Tổng điểm"`, `totalPointsAuto: "Tự cộng từ điểm của {count} câu."`, `questionSumZero: "Tổng điểm các câu phải lớn hơn 0."`, `lateTitle: "Nộp trễ"`, `lateAccept: "Nhận bài nộp sau hạn"`, `questionsSummary: "{count} câu · {points} điểm"`; en `totalPoints: "Total points"`, `totalPointsAuto: "Sum of the points of {count} questions."`, `questionSumZero: "The questions' points must add up to more than 0."`, `lateTitle: "Late work"`, `lateAccept: "Accept work after the due date"`, `questionsSummary: "{count} questions · {points} points"`. **Xoá** `questionSum`, `questionSumError` ở cả hai locale (sau Step 4 grep để chắc không còn ai dùng).

- [ ] **Step 2: Test đỏ** (thêm vào `AssignmentConfigPanel.test.tsx`, dùng `capturePut`/`req`/`renderPanel` có sẵn của file):

```tsx
it("có câu hỏi ⇒ Tổng điểm chỉ-đọc = tổng điểm các câu, và PUT gửi đúng số đó", async () => {
  const lastPut = capturePut();
  const u = userEvent.setup();
  renderPanel();
  await screen.findByText("Assignment settings");
  await u.click(screen.getByRole("button", { name: "Add question" }));
  fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "P" } });
  fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "40" } });
  expect(screen.queryByLabelText(/^Max points/)).toBeNull();
  expect(screen.getByText("40 points")).toBeInTheDocument(); // ô Tổng điểm
  expect(screen.getByText("Sum of the points of 1 questions.")).toBeInTheDocument();
  await u.click(screen.getByRole("button", { name: "Save settings" }));
  await waitFor(() => expect(lastPut()).not.toBeNull());
  expect(lastPut().maxPoints).toBe(40);
});

it("Review Focus #1: mọi câu 0 điểm ⇒ banner, không request", async () => {
  const lastPut = capturePut();
  const u = userEvent.setup();
  renderPanel();
  await screen.findByText("Assignment settings");
  await u.click(screen.getByRole("button", { name: "Add question" }));
  fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "P" } });
  await u.click(screen.getByRole("button", { name: "Save settings" }));
  expect(
    await screen.findByText("The questions' points must add up to more than 0."),
  ).toBeInTheDocument();
  expect(lastPut()).toBeNull();
});

it("Review Focus #2: xoá hết câu ⇒ ô Max points gõ tay quay lại", async () => {
  const u = userEvent.setup();
  renderPanel();
  await screen.findByText("Assignment settings");
  await u.click(screen.getByRole("button", { name: "Add question" }));
  expect(screen.queryByLabelText(/^Max points/)).toBeNull();
  await u.click(screen.getByRole("button", { name: "Remove question" }));
  expect(screen.getByLabelText(/^Max points/)).toBeInstanceOf(HTMLInputElement);
});
```

Kiểm chuỗi "Assignment settings", "Save settings", "Add question", "Remove question" bằng `en.ts` trước (đang được test cũ dùng ⇒ có). Lưu ý "{count} points" dùng chung key `courses.assignment.facts.points`? — **không**: panel dùng `t("courses.assignment.facts.points", { count })` để hiện số; một key, hai nơi, cùng nghĩa.

- [ ] **Step 3: ĐỎ** — `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx`.

- [ ] **Step 4: Cài đặt.**
  1. Sau dòng 164: `const effectiveMaxPoints = hasQuestions ? questionSum : cfg.maxPoints;`. Xoá `questionsValid` (dòng 164) và nhánh `questionSumError` trong `save()` (dòng 177-180); thay bằng:

```tsx
if (hasQuestions && questionSum < 1) {
  setError(t("teach.assignment.questionSumZero"));
  return;
}
```

2. Body PUT (dòng 232-240): thêm `maxPoints: effectiveMaxPoints,` **sau** `...cfg,`.
3. Thay khối dòng 380-412 (Stack 2 cột + `ModernToggle allowLate`) bằng lưới:

```tsx
<Box
  sx={{
    display: "grid",
    gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
    gap: 2,
    alignItems: "start",
  }}
>
  {hasQuestions ? (
    <ModernField
      id="assignment-total-points"
      label={t("teach.assignment.totalPoints")}
      helperText={t("teach.assignment.totalPointsAuto", { count: cfg.questions.length })}
    >
      <Box
        data-testid="assignment-total-points-box"
        sx={{
          height: 40,
          px: 1.75,
          display: "flex",
          alignItems: "center",
          bgcolor: "action.hover",
          borderRadius: `${tokens.radius.sm}px`,
          fontWeight: 600,
        }}
      >
        {t("courses.assignment.facts.points", { count: questionSum })}
      </Box>
    </ModernField>
  ) : (
    <ModernTextField
      id="assignment-max-points"
      label={t("teach.assignment.maxPoints")}
      labelPlacement="above"
      required
      type="number"
      size="small"
      fullWidth
      value={cfg.maxPoints}
      onChange={(e) => patch({ maxPoints: Math.max(1, Number(e.target.value)) })}
    />
  )}
  <ModernDateTimePicker
    id="assignment-due-at"
    label={t("teach.assignment.dueAt")}
    labelPlacement="above"
    size="small"
    mode="datetime"
    fullWidth
    value={cfg.dueAt ? new Date(cfg.dueAt) : null}
    onChange={(v) => patch({ dueAt: v ? (v as Date).toISOString() : null })}
  />
  <ModernField id="assignment-allow-late" label={t("teach.assignment.lateTitle")}>
    <ModernToggle
      checked={cfg.allowLate}
      onChange={(e) => patch({ allowLate: e.target.checked })}
      label={t("teach.assignment.lateAccept")}
    />
  </ModernField>
</Box>
```

Ba nhãn cùng kiểu `subtitle2` phía trên; hai ô có khung cùng cao 40px (`size="small"` của MUI TextField = 40px, picker `size="small"` = `minHeight: 40` ở `ModernDateTimePicker/index.tsx:790`). Kiểm `ModernField` render nhãn bằng `subtitle2` (đọc `src/components/ModernField/index.tsx:60-80`); nếu khác thì ghi lại và báo owner, đừng tự sửa `ModernField`. 4. Tìm test cũ dùng nhãn `allowLate` ("Allow late submissions (after the due date)") — `grep -rn "Allow late" src --include=*.test.tsx`; đổi sang `"Accept work after the due date"`. Nếu key `allowLate` không còn chỗ dùng, xoá ở cả hai locale. 5. Rubric: các chỗ `rubricValid`, `rubricSumError`, `rubricSum` vẫn so với `cfg.maxPoints` — đúng, vì rubric chỉ có khi không có câu hỏi (`effectiveMaxPoints === cfg.maxPoints`). 6. Footer dòng 910-917 (`questionSum` caption): xoá; Task 10b đưa tóm tắt lên đầu mục câu hỏi. 7. Nút Lưu dòng 1067: bỏ `!questionsValid` khỏi `disabled` (luật: không disable để chặn lỗi). 8. `grep -rn "questionSumError\|teach.assignment.questionSum\"" src` ⇒ phải rỗng trước khi xoá key.

- [ ] **Step 5: XANH** — `npx vitest run src/app/teach/components/AssignmentConfigPanel` (3 file).
- [ ] **Step 6: Commit** — `feat(teach): lưới 3 cột thẳng hàng, Tổng điểm tự cộng từ câu hỏi`.

---

### Task 10b: Danh sách câu + khung soạn một câu, chia nhóm

**Files:**

- Create: `src/app/teach/components/AssignmentQuestionList.tsx` + `.test.tsx`
- Create: `src/app/teach/components/AssignmentQuestionEditor.tsx` + `.test.tsx`
- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx` (bỏ `expandedQuestions`/Collapse, dòng 104-114, 469-918)
- Modify: `vi.ts`/`en.ts` (`teach.assignment`)

**Interfaces:**

- `AssignmentQuestionList` props: `{ questions: AssignmentQuestion[]; selectedId: string | null; onSelect: (id: string) => void; onAdd: () => void; canAdd: boolean }`
- `AssignmentQuestionEditor` props:

```ts
{
  question: AssignmentQuestion;
  index: number;
  total: number;
  onPatch: (p: Partial<AssignmentQuestion>) => void;
  onSetInputKind: (kind: AssignmentQuestion["inputKind"]) => void;
  onPatchChoice: (fn: (c: AssignmentChoiceConfig) => AssignmentChoiceConfig) => void;
  onPatchOption: (j: number, p: Partial<AssignmentChoiceOption>) => void;
  onNewOption: () => AssignmentChoiceOption;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}
```

- [ ] **Step 1: i18n** `teach.assignment`: vi `groupPrompt: "Đề bài"`, `groupAnswer: "Cách trả lời"`, `groupAnswerKey: "Đáp án tham khảo"`, `answerKeyHelper: "Học sinh chỉ thấy phần này sau khi nộp bài."`, `promptHelper: "Dòng đầu là tiêu đề câu. Các dòng sau hiện nhỏ bên dưới."`, `questionList: "Danh sách câu hỏi"`; en `groupPrompt: "Question"`, `groupAnswer: "How learners answer"`, `groupAnswerKey: "Reference answer"`, `answerKeyHelper: "Learners see this only after they submit."`, `promptHelper: "The first line is the question title. Other lines show smaller under it."`, `questionList: "Question list"`. **Xoá** `expandQuestion`, `collapseQuestion`, `expandAll`, `collapseAll` **trong khối `teach.assignment`** (khối quiz ở en.ts:3077-3080 giữ nguyên) sau khi grep không còn ai dùng.

- [ ] **Step 2: Test `AssignmentQuestionList` (đỏ):**

```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentQuestionList from "./AssignmentQuestionList";

const qs = [
  { id: "a", prompt: "Hà nên chọn cách nào?\nLí do.", inputKind: "CHOICE" as const, maxPoints: 40 },
  { id: "b", prompt: "", inputKind: "LONG" as const, maxPoints: 60 },
];

describe("AssignmentQuestionList", () => {
  it("hiện tiêu đề dòng đầu, kiểu + điểm; câu trống hiện chữ thay thế; câu đang chọn có aria-current", () => {
    renderWithProviders(
      <AssignmentQuestionList
        questions={qs}
        selectedId="a"
        onSelect={() => {}}
        onAdd={() => {}}
        canAdd
      />,
      { locale: "en" },
    );
    const nav = screen.getByRole("navigation", { name: "Question list" });
    expect(nav).toBeInTheDocument();
    const first = screen.getByRole("button", { name: /Hà nên chọn cách nào\?/ });
    expect(first).toHaveAttribute("aria-current", "true");
    expect(screen.queryByText("Lí do.")).toBeNull();
    expect(screen.getByText("(No question text yet)")).toBeInTheDocument();
  });

  it("bấm câu ⇒ onSelect(id); hết chỗ ⇒ nút Thêm bị khoá", () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <AssignmentQuestionList
        questions={qs}
        selectedId="a"
        onSelect={onSelect}
        onAdd={() => {}}
        canAdd={false}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: /No question text yet/ }));
    expect(onSelect).toHaveBeenCalledWith("b");
    expect(screen.getByRole("button", { name: "Add question" })).toBeDisabled();
  });
});
```

- [ ] **Step 3: Cài `AssignmentQuestionList.tsx`:**

```tsx
"use client";

import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import { PlusIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { splitPrompt, type AssignmentQuestion } from "@/lib/assignment-questions";
import { tokens } from "@/styles/color";

const KIND_KEY: Record<AssignmentQuestion["inputKind"], string> = {
  SHORT: "teach.assignment.inputKindShort",
  LONG: "teach.assignment.inputKindLong",
  CHOICE: "teach.assignment.inputKindChoice",
};

/** Left rail of the question editor: one row per question, the selected one opens on the right. */
export default function AssignmentQuestionList({
  questions,
  selectedId,
  onSelect,
  onAdd,
  canAdd,
}: {
  questions: AssignmentQuestion[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Stack component="nav" aria-label={t("teach.assignment.questionList")} sx={{ gap: 1 }}>
      {questions.map((q, i) => {
        const on = q.id === selectedId;
        const title = splitPrompt(q.prompt).title;
        return (
          <ButtonBase
            key={q.id}
            onClick={() => onSelect(q.id)}
            aria-current={on ? "true" : undefined}
            sx={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              gap: 1.25,
              textAlign: "left",
              p: 1.5,
              borderRadius: `${tokens.radius.md}px`,
              border: 2,
              borderColor: on ? "primary.main" : "divider",
              bgcolor: on ? "primary.50" : "background.paper",
            }}
          >
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                color: on ? "primary.main" : "text.secondary",
              }}
            >
              {i + 1}
            </Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="body2"
                noWrap
                sx={{ fontWeight: 600, color: title ? "text.primary" : "text.disabled" }}
              >
                {title || t("teach.assignment.promptEmpty")}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t(KIND_KEY[q.inputKind])} ·{" "}
                {t("courses.assignment.facts.points", { count: q.maxPoints })}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
      <ModernButton
        buttonVariant="ghost"
        size="small"
        startIcon={<PlusIcon size={18} />}
        disabled={!canAdd}
        onClick={onAdd}
      >
        {t("teach.assignment.addQuestion")}
      </ModernButton>
    </Stack>
  );
}
```

(Kiểm 3 key `inputKindShort/Long/Choice` có thật — `AssignmentConfigPanel.tsx:652-658` đang dùng ⇒ có.) Test Step 2 ⇒ XANH.

- [ ] **Step 4: `AssignmentQuestionEditor.tsx` — chuyển code, không viết lại.** Tạo component với props ở Interfaces. Thân component = **nguyên văn** JSX `AssignmentConfigPanel.tsx` dòng 508-590 (hàng tiêu đề: bỏ phần `role="button"`/`aria-expanded`/toggle và nút expand dòng 572-588; giữ heading `questionIndex` với `id={\`assignment-q${index}-heading\`}`, nút Lên/Xuống/Xoá) + dòng 597-890 (bỏ `<Collapse>`), bọc trong `<Paper variant="outlined" role="group" aria-labelledby={\`assignment-q${index}-heading\`} sx={{ p: { xs: 2, md: 3 }, borderRadius: \`${tokens.radius.md}px\` }}>`, với đúng các phép thay tên sau (và không gì khác):

| Trong panel                      | Trong editor                            |
| -------------------------------- | --------------------------------------- |
| `q`                              | `question`                              |
| `i`                              | `index`                                 |
| `patchQuestion(i, X)`            | `onPatch(X)`                            |
| `setInputKind(i, v)`             | `onSetInputKind(v)`                     |
| `patchChoice(i, fn)`             | `onPatchChoice(fn)`                     |
| `patchOption(i, j, X)`           | `onPatchOption(j, X)`                   |
| `newOption()`                    | `onNewOption()`                         |
| `moveQuestion(i, -1)` / `(i, 1)` | `onMove(-1)` / `onMove(1)`              |
| `removeQuestion(i)`              | `onRemove()`                            |
| `cfg.questions.length`           | `total`                                 |
| `numOrUndefined`                 | chép hàm (dòng 340-343) vào file editor |

Rồi chia nhóm bằng 3 tiêu đề, **không đổi nhãn ô nào** (test cũ truy theo nhãn):

- Trước ô `questionPrompt`: `<Typography component="h4" variant="subtitle1" sx={{ fontWeight: 700, color: "primary.dark", mb: 1 }}>{t("teach.assignment.groupPrompt")}</Typography>`; ô `questionPrompt` thêm `helperText={t("teach.assignment.promptHelper")}`. Đưa ô `questionPoints` (dòng 718-733) lên cạnh ô đề bài: `<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0,1fr) 120px" }, gap: 2, alignItems: "start" }}>` chứa đề bài + điểm. Ô `questionContext` ngay dưới.
- Trước `ModernField questionInputKind`: tiêu đề `groupAnswer`. Giữ khối giới hạn từ/ký tự + toàn bộ khối CHOICE nguyên thứ tự.
- Ô `questionHint` giữ nguyên nhãn.
- Bọc `questionSample` + `questionExplanation` trong `<Box component="fieldset" sx={{ m: 0, mt: 2, p: 2, border: 1, borderColor: "divider", borderRadius: \`${tokens.radius.md}px\`, bgcolor: "action.hover" }}>`với`<Box component="legend" sx={{ px: 0.5, display: "flex", alignItems: "center", gap: 0.75, typography: "subtitle1", fontWeight: 700 }}><LockIcon size={16} />{t("teach.assignment.groupAnswerKey")}</Box>`và một dòng`<Typography variant="caption" color="text.secondary">{t("teach.assignment.answerKeyHelper")}</Typography>`.

- [ ] **Step 5: Test `AssignmentQuestionEditor` (viết rồi chạy, phải xanh — đây là test chốt hành vi của code đã chuyển; chứng minh đỏ được bằng cách tạm đổi `onRemove()` thành `undefined` rồi chạy lại, thấy đỏ, hoàn tác):**

```tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentQuestionEditor from "./AssignmentQuestionEditor";

const base = { id: "a", prompt: "P", inputKind: "LONG" as const, maxPoints: 10 };
function setup(over = {}) {
  const props = {
    question: { ...base, ...over },
    index: 1,
    total: 3,
    onPatch: vi.fn(),
    onSetInputKind: vi.fn(),
    onPatchChoice: vi.fn(),
    onPatchOption: vi.fn(),
    onNewOption: vi.fn(() => ({ id: "n", text: "" })),
    onMove: vi.fn(),
    onRemove: vi.fn(),
  };
  renderWithProviders(<AssignmentQuestionEditor {...props} />, { locale: "en" });
  return props;
}

describe("AssignmentQuestionEditor", () => {
  it("có 3 nhóm, nhóm đáp án ghi rõ học sinh chỉ thấy sau khi nộp", () => {
    setup();
    expect(screen.getByRole("group", { name: "Question 2" })).toBeInTheDocument();
    expect(screen.getByText("Reference answer")).toBeInTheDocument();
    expect(screen.getByText("Learners see this only after they submit.")).toBeInTheDocument();
  });
  it("sửa đề, đổi kiểu, lên/xuống/xoá gọi đúng callback", () => {
    const p = setup();
    fireEvent.change(screen.getByLabelText(/^Question prompt/), { target: { value: "New" } });
    expect(p.onPatch).toHaveBeenCalledWith({ prompt: "New" });
    fireEvent.click(screen.getByRole("button", { name: "Choice" }));
    expect(p.onSetInputKind).toHaveBeenCalledWith("CHOICE");
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));
    expect(p.onMove).toHaveBeenCalledWith(-1);
    fireEvent.click(screen.getByRole("button", { name: "Remove question" }));
    expect(p.onRemove).toHaveBeenCalled();
  });
  it("câu cuối ⇒ nút Xuống bị khoá; CHOICE không có ô giải thích ⇒ không có ô giới hạn", () => {
    setup({
      inputKind: "CHOICE",
      choice: {
        multiple: false,
        allowOther: false,
        options: [
          { id: "o1", text: "A" },
          { id: "o2", text: "B" },
        ],
      },
    });
    // index 1 / total 3 ⇒ Xuống mở; kiểm riêng nhánh câu cuối:
    expect(screen.queryByLabelText(/^Max characters/)).toBeNull();
  });
});
```

(Sửa test 3 cho đúng: render thêm một lần với `index: 2` để assert `Move down` disabled — viết thành hai `it` riêng nếu cần.)

- [ ] **Step 6: Nối vào panel.** Trong `AssignmentConfigPanel.tsx`:
  1. Thay state `expandedQuestions`/`toggleQuestion` (dòng 104-114) bằng `const [selectedId, setSelectedId] = useState<string | null>(null);`. Sau khi load (dòng 136-137) thêm `setSelectedId(next.questions[0]?.id ?? null);`; sau khi lưu xong (dòng 254-255) giữ `selectedId` nếu id còn tồn tại, ngược lại chọn câu đầu.
  2. `addQuestion`: thay `setExpandedQuestions(…)` bằng `setSelectedId(id)`.
  3. `removeQuestion(i)`: sau khi lọc, nếu câu bị xoá đang được chọn thì chọn câu kề (`questions[i]` mới, hoặc `questions[i-1]`, hoặc `null`). Viết trong cùng `setCfg` updater rồi gọi `setSelectedId` bên ngoài bằng giá trị tính từ `cfg.questions` hiện tại:

```tsx
const removeQuestion = (i: number) => {
  const remaining = cfg.questions.filter((_, idx) => idx !== i);
  setCfg((c) => ({ ...c, questions: c.questions.filter((_, idx) => idx !== i) }));
  if (cfg.questions[i]?.id === selectedId) {
    setSelectedId(remaining[Math.min(i, remaining.length - 1)]?.id ?? null);
  }
};
```

4. Review Focus #5 — trong `save()`, mỗi nhánh lỗi có chỉ số câu (`badChoice`, `badExplain`, `badChars`) thêm `setSelectedId(cfg.questions[badX].id);` trước `setError(…)`; nhánh prompt trống: `const blank = cfg.questions.findIndex((q) => !q.prompt.trim()); if (blank >= 0) { setSelectedId(cfg.questions[blank].id); setError(…); return; }`.
5. Thay toàn bộ dòng 461-925 (khối câu hỏi) bằng:

```tsx
<Box>
  <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, mb: 0.5, flexWrap: "wrap" }}>
    <Typography variant="subtitle2" sx={{ flex: 1 }}>
      {t("teach.assignment.questionsTitle")}
    </Typography>
    {hasQuestions ? (
      <Typography variant="caption" sx={{ fontWeight: 600, color: "primary.main" }}>
        {t("teach.assignment.questionsSummary", {
          count: cfg.questions.length,
          points: questionSum,
        })}
      </Typography>
    ) : null}
  </Stack>
  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
    {t("teach.assignment.questionsHint")}
  </Typography>
  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "flex-start" }}>
    <Box sx={{ flex: "1 1 220px", maxWidth: { md: 280 } }}>
      <AssignmentQuestionList
        questions={cfg.questions}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onAdd={addQuestion}
        canAdd={cfg.questions.length < MAX_ASSIGNMENT_QUESTIONS}
      />
    </Box>
    {selected ? (
      <Box sx={{ flex: "999 1 480px", minWidth: 0 }}>
        <AssignmentQuestionEditor
          key={selected.id}
          question={selected}
          index={selectedIndex}
          total={cfg.questions.length}
          onPatch={(p) => patchQuestion(selectedIndex, p)}
          onSetInputKind={(k) => setInputKind(selectedIndex, k)}
          onPatchChoice={(fn) => patchChoice(selectedIndex, fn)}
          onPatchOption={(j, p) => patchOption(selectedIndex, j, p)}
          onNewOption={newOption}
          onMove={(dir) => moveQuestion(selectedIndex, dir)}
          onRemove={() => removeQuestion(selectedIndex)}
        />
      </Box>
    ) : null}
  </Box>
  {!questionIdsUnique ? (
    <ModernAlert severity="error" sx={{ mt: 1.5 }}>
      {t("teach.assignment.duplicateQuestionIds")}
    </ModernAlert>
  ) : null}
</Box>
```

với `const selectedIndex = cfg.questions.findIndex((q) => q.id === selectedId); const selected = selectedIndex >= 0 ? cfg.questions[selectedIndex] : null;` đặt cạnh `hasQuestions`. `moveQuestion` giữ id nên câu đang chọn đi theo — đúng ý. 6. Xoá import thừa (`Collapse`, `IconButton`, `ChevronIcon` nếu hết dùng). `npm run lint -- src/app/teach/components/AssignmentConfigPanel.tsx`.

- [ ] **Step 7: Test Review Focus #5** (thêm vào `AssignmentConfigPanel.test.tsx`):

```tsx
it("Review Focus #5: lỗi ở câu 2 khi đang mở câu 1 ⇒ khung soạn chuyển sang câu 2", async () => {
  const u = userEvent.setup();
  renderPanel();
  await screen.findByText("Assignment settings");
  await u.click(screen.getByRole("button", { name: "Add question" }));
  fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "Một" } });
  fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "50" } });
  await u.click(screen.getByRole("button", { name: "Add question" }));
  await u.click(screen.getByRole("button", { name: "Choice" }));
  fireEvent.change(screen.getByLabelText(req("Question prompt")), { target: { value: "Hai" } });
  fireEvent.change(screen.getByLabelText(req("Points")), { target: { value: "50" } });
  await u.click(screen.getByRole("button", { name: /Một/ })); // mở lại câu 1
  expect(screen.getByRole("group", { name: "Question 1" })).toBeInTheDocument();
  await u.click(screen.getByRole("button", { name: "Save settings" }));
  expect(await screen.findByText(/^Question 2:/)).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Question 2" })).toBeInTheDocument();
});
```

- [ ] **Step 8: XANH** — `npx vitest run src/app/teach/components/AssignmentConfigPanel src/app/teach/components/AssignmentQuestionList.test.tsx src/app/teach/components/AssignmentQuestionEditor.test.tsx src/app/teach/components/LessonEditor`.
- [ ] **Step 9: Tự soi 4 vai** — panel chỉ cho owner / co-teacher ACCEPTED / admin vào trang soạn; không có nhánh vai mới. Gate `GRADING_RUBRIC` vẫn đọc `useOwnerFeature` (dòng 96) — không đụng. Ghi vào commit message.
- [ ] **Step 10: Commit** — `feat(teach): danh sách câu + khung soạn một câu, chia nhóm Đề bài / Cách trả lời / Đáp án`.

---

### Task 11: Cổng toàn nhánh, đo trình duyệt, Decision Log, bàn giao review

**Files:**

- Modify: `docs/changelogs.html` (append vào cuối mảng `DECISIONS[]`)
- Modify: `docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md` (dòng "Trạng thái")

- [ ] **Step 1: Chạy đủ cổng, chép dòng tóm tắt THẬT vào ledger**

```bash
npm run lint
npm run typecheck
npm run test:i18n
npm run test:input-labels
npm run test:new-files
npm run test:layout-guard
npm test
npm run build
```

Expected: mọi lệnh exit 0, trừ `test:layout-guard` — nó **sẽ** báo `LessonPane.tsx` (đã được duyệt,
spec §2.6); chép nguyên văn cảnh báo đó vào ledger cạnh dòng `Task 8: test:layout` để chứng minh cổng
layout đã chạy. Bất kỳ file chịu lực **khác** xuất hiện ⇒ dừng, báo owner. `npm test`: số đỏ không
vượt mốc Task 0 Step 5, không đỏ nào trong file bạn sửa. `typecheck` "xanh" mà chỉ báo lỗi cú pháp ⇒
bẫy `.next/dev/types` (PROJECT_MEMORY §3): xoá thư mục đó rồi chạy lại. Lệnh không chạy được ⇒
`NOT RUN` + lý do.

- [ ] **Step 2: Coverage code mới / sửa (G9)**

```bash
npx vitest run --coverage --coverage.include=src/lib/assignment-questions.ts --coverage.include=src/hooks/useAssignmentAnswerKey.ts --coverage.include=src/app/courses/components/AssignmentFacts.tsx --coverage.include=src/app/courses/components/AssignmentAnswerKey.tsx --coverage.include=src/app/courses/components/AssignmentQuestionField.tsx --coverage.include=src/app/courses/components/AssignmentSubmit.tsx --coverage.include=src/app/courses/components/UnlockForm.tsx --coverage.include=src/app/courses/components/LessonInstructions.tsx --coverage.include=src/app/teach/components/AssignmentConfigPanel.tsx --coverage.include=src/app/teach/components/AssignmentQuestionList.tsx --coverage.include=src/app/teach/components/AssignmentQuestionEditor.tsx --coverage.include=src/components/ModernDateTimePicker/index.tsx src/lib/assignment-questions.test.ts src/hooks/useAssignmentAnswerKey.test.ts src/app/courses/components src/app/teach/components/AssignmentConfigPanel src/app/teach/components/AssignmentQuestionList.test.tsx src/app/teach/components/AssignmentQuestionEditor.test.tsx src/components/ModernDateTimePicker
```

Expected: branches ≥ ~70% trên từng file **mới** (`useAssignmentAnswerKey`, `AssignmentFacts`,
`AssignmentAnswerKey`, `AssignmentQuestionList`, `AssignmentQuestionEditor`). File sửa: không tụt so
với `master` ở mức đáng kể — chép bảng số thật vào ledger. Lệnh lỗi vì cờ ⇒ đọc `vitest.config.ts`,
chạy dạng tương đương, ghi lại lệnh đã dùng.

- [ ] **Step 3: Đo trên trình duyệt thật (nếu chạy được)**

Chỉ dùng **dữ liệu có sẵn**: hỏi owner URL một bài tập có ≥ 2 câu (1 câu có tình huống + gợi ý + đáp
án tham khảo) và tài khoản test (PROJECT_MEMORY / `.env.local`). **Không** tự tạo khoá/bài/bài nộp
trên DB dùng chung. Không có ⇒ ghi `Step 3: NOT RUN — <lý do>`; reviewer Opus sẽ đo trước khi merge.
Có thì chạy `npm run dev`, mở bằng trình duyệt của bạn, dán vào DevTools console và chép **kết quả
in ra** vào ledger:

(a) Học sinh, trang làm bài, chưa nộp — thanh nộp có dính đáy vùng cuộn không:

```js
(async () => {
  const sc = document.querySelector('[data-testid="lesson-scroll"]');
  sc.scrollTop = Math.round(sc.scrollHeight / 3);
  await new Promise((r) => setTimeout(r, 400));
  const btn = [...document.querySelectorAll("button")].find((b) =>
    /^(Nộp bài|Nộp lại|Submit|Resubmit)$/.test(b.textContent.trim()),
  );
  const bar = btn.parentElement;
  return {
    position: getComputedStyle(bar).position,
    scrollBottom: Math.round(sc.getBoundingClientRect().bottom),
    barBottom: Math.round(bar.getBoundingClientRect().bottom),
  };
})();
```

Kỳ vọng: `position: "sticky"` và `|scrollBottom - barBottom| ≤ 1`. Lệch ⇒ spec §8.7: bỏ
`position: sticky` khỏi thanh (thanh nằm cuối form), **không** sửa `LessonPane.tsx`, ghi số đo, commit
riêng `fix(assignment): bỏ sticky thanh nộp — tổ tiên có overflow`, báo owner.

(b) Giáo viên, `/teach/lessons/<id>` — ba ô thẳng hàng:

```js
(() => {
  const r = (el) => el && el.getBoundingClientRect();
  const due = r(document.getElementById("assignment-due-at"));
  const tot = r(
    document.querySelector('[data-testid="assignment-total-points-box"]') ??
      document.getElementById("assignment-max-points")?.closest(".MuiInputBase-root"),
  );
  return {
    dueTop: Math.round(due.top),
    dueH: Math.round(due.height),
    totTop: Math.round(tot.top),
    totH: Math.round(tot.height),
  };
})();
```

Kỳ vọng: `dueTop === totTop`, `dueH === totH === 40`.

(c) Học sinh, locale vi, form mở khoá nhóm, nhập sai mật khẩu: chụp màn hình, ghi câu lỗi thấy được.

Sau cùng dừng dev server theo PID cổng 3000.

- [ ] **Step 4: Kiểm lịch sử commit**

Run: `git log master..HEAD --format='%an <%ae>%n%B' | grep -ci "co-authored"` → kỳ vọng `0`.
Run: `git log master..HEAD --format='%an <%ae>' | sort -u` → kỳ vọng chỉ `lcdkhoa <lcdkhoa@hotmail.com>`.

- [ ] **Step 5: Ghi Decision Log**

Số tiếp theo: `grep -o 'id: "D-[0-9]*"' docs/changelogs.html | tail -1` (D-425 là spec của đợt này ⇒
entry của bạn là số kế tiếp). Edit đúng đuôi mảng (dòng `    },` cuối trước `  ];`). Entry chỉ chứa
điều **đã đo trong phiên**:

```js
    {
      id: "D-4xx",
      date: "<YYYY-MM-DD>",
      decision:
        "**Layout mới của Bài tập đã cài xong, chờ review ngoài (spec D-425).** <tóm tắt 1–2 câu>",
      notes:
        "Cổng: <dòng tóm tắt thật lint/typecheck/i18n/input-labels/test/build>. test:layout: <dòng kết quả thật>. Đo trình duyệt: <số (a)(b)(c) hoặc NOT RUN + lý do>. Coverage file mới: <số>. Ruling: <liệt kê hoặc 'không có'>. Rủi ro còn mở: <liệt kê>. Trạng thái: READY FOR EXTERNAL AUDIT.",
      tags: ["Assignment", "Learner", "Teacher", "Layout"],
    },
```

Chứng minh mảng còn hợp lệ:
`node -e "const s=require('fs').readFileSync('docs/changelogs.html','utf8');const a=s.indexOf('const DECISIONS = [');const b=s.indexOf('\n  ];',a);eval(s.slice(a,b+5).replace('const DECISIONS','globalThis.D'));console.log(D.length, D.at(-1).id)"`

- [ ] **Step 6: Cập nhật trạng thái spec** — dòng `- **Trạng thái:** …` thành
      `- **Trạng thái:** ĐÃ CÀI — READY FOR EXTERNAL AUDIT (<ngày>)`.

- [ ] **Step 7: Commit**

```bash
npx prettier --write docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md
git add docs/changelogs.html docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md
git commit -m "docs: D-4xx — layout Bài tập sẵn sàng review"
```

- [ ] **Step 8: Báo cáo bàn giao** (trong ledger và tin nhắn cho owner) theo `ANTIGRAVITY.md` §9:
      `git log --oneline master..HEAD`; bảng G1–G9 + `test:layout` + Step 3 với dòng output thật; coverage;
      mọi `Ruling:`; test đỏ có sẵn không do mình; rủi ro thấy mà không sửa (tối thiểu: câu tiếng Anh khác
      của route unlock; rail vẫn hiện đáp án cho giáo viên trước khi nộp thử). Trạng thái: **READY FOR
      EXTERNAL AUDIT**. **Không** merge, **không** push, **không** tag.
