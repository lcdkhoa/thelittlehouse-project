# QA Hunt (4 mảng) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 3 QA finding đang mở, rồi audit 4 mảng tính năng lớn để tìm bug hành vi ẩn, mỗi bug có test đỏ chứng minh trước khi fix.

**Architecture:** Task 1–3 là fix TDD cụ thể (bug đã có root cause). Task 4–7 là **điều tra** — không thể viết trước test cho bug chưa tìm ra, nên mỗi task là một checklist audit theo ma trận vòng đời `/qa-hunt`, kết thúc bằng báo cáo + test đỏ cho từng bug tìm được. Chạy Task 1–3 trước để lấy đà và vì chúng đã chắc chắn.

**Tech Stack:** Vitest + RTL (jsdom), mocked Prisma (`test/prisma-mock.ts`), `/qa-hunt` chế độ B.

## Global Constraints

- **Luật cứng: không có test đỏ ⇒ không được fix.** Bug chưa chứng minh được chỉ báo là "nghi ngờ".
- **Chỉ fix Critical/High** có root cause rõ. Medium/Low ⇒ báo cáo, chờ owner. Tranh luận thiết kế ⇒ dừng, hỏi owner.
- **KHÔNG chạy `npm run format`** — chỉ `npx prettier --write <file đã đụng>`.
- **KHÔNG** sửa DB/dữ liệu thật, **KHÔNG** tạo migration.
- Flake đã biết, không phải regression: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` save-flow timeout.
- Chỉ chạy test file liên quan (`npx vitest run <path>`); full suite chỉ khi verify cuối. Single-file run có ~2 phút overhead cố định ⇒ gộp nhiều file vào một lệnh.
- Gotcha RTL/MUI đã biết (đừng tự khám phá lại): `vi.mock` factory cache 1 lần; `ModernDialog` portal ra `document.body`; `userEvent.upload()` tôn trọng `accept` ⇒ dùng `fireEvent.change` để test guard file-type; MUI `Switch` = `role="switch"`; luôn grep chuỗi thật trong `src/i18n/messages/en.ts` trước khi assert.
- **Quyết định owner (2026-07-17): "hoàn thành khoá học" = REQUIRED-ONLY** (bỏ qua bài `optional: true`), khớp `cert-service.ts:28-37` + D-151. UI My Learning phải sửa theo, không phải ngược lại.

---

### Task 1: Fix A-B loop đóng băng audio khi B ≤ A

**Files:**

- Modify: `src/app/courses/components/VideoLessonPlayer.tsx:1052-1053`
- Test: `src/app/courses/components/VideoLessonPlayer.test.tsx`

**Root cause:** `AudioControls` bật "Set B" ngay khi có loop (`disabled={!loop}`, `AudioControls.tsx:71`) và không hề kiểm `b > a`. Learner Set A ở 0:60, tua lùi (seek lùi luôn được phép kể cả strict mode), Set B ở 0:10 → `loop = {a:60, b:10}`. Tick của player (`VideoLessonPlayer.tsx:477-479`) khớp `time >= loop.b` ở **mọi** tick và seek về `loop.a` — vĩnh viễn. Vì guard đó **early-return**, checkpoint + watch-threshold bên dưới không bao giờ chạy ⇒ **lesson không thể hoàn thành**. `a === b` (double-click) cũng vậy.

Sửa ở handler `onSetB` của player (chokepoint duy nhất — mọi caller đi qua đây), không sửa ở `AudioControls` (nó chỉ bắt thời gian và bắn callback theo thiết kế, `AudioControls.tsx:15-19`).

- [ ] **Step 1: Write the failing test**

Thêm vào `src/app/courses/components/VideoLessonPlayer.test.tsx` (theo đúng mẫu setup audio + stub `currentTime` đã có trong file — đọc các test hiện có trước rồi tái dùng helper của chúng):

```tsx
it("ignores a loop B that is not after A, so playback is never pinned", async () => {
  // Set A at 60s, rewind, then try to Set B at 10s — an invalid backwards loop.
  // The player must refuse it rather than seek back to A on every tick forever.
  const { getTime, seekTo } = renderAudioPlayer(); // reuse this file's existing helper
  getTime.mockReturnValue(60);
  fireEvent.click(screen.getByText("courses.audio.setA"));
  getTime.mockReturnValue(10);
  fireEvent.click(screen.getByText("courses.audio.setB"));

  seekTo.mockClear();
  await advanceTick(11); // playback passes 10s
  expect(seekTo).not.toHaveBeenCalled();
});
```

Nếu file chưa có helper `renderAudioPlayer`/`advanceTick`, viết test theo đúng cách các test audio hiện có trong file dựng player (audio element + stub `currentTime`) — **đọc file trước, tái dùng, đừng fork helper mới**.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx -t "loop B"`
Expected: FAIL — `seekTo` bị gọi với `60` (playback bị kéo ngược về A).

- [ ] **Step 3: Write minimal implementation**

`src/app/courses/components/VideoLessonPlayer.tsx:1053`, đổi:

```tsx
          onSetB={(b) => setAbLoop((prev) => (prev ? { ...prev, b } : { a: 0, b }))}
```

thành:

```tsx
          // A B at or before A would make the tick below seek back to A on every
          // frame — pinning playback AND early-returning past the checkpoint /
          // watch-threshold logic, so the lesson could never complete. Ignore it.
          onSetB={(b) =>
            setAbLoop((prev) => (prev ? (b > prev.a ? { ...prev, b } : prev) : { a: 0, b }))
          }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx src/app/courses/components/AudioControls.test.tsx`
Expected: PASS — test mới xanh, mọi test cũ vẫn xanh.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/VideoLessonPlayer.tsx src/app/courses/components/VideoLessonPlayer.test.tsx
git add src/app/courses/components/VideoLessonPlayer.tsx src/app/courses/components/VideoLessonPlayer.test.tsx
git commit -m "fix: ignore an A-B loop B that is not after A, which froze audio playback"
```

---

### Task 2: Bỏ formatter fork trong AudioControls

**Files:**

- Create: `src/utils/format-timestamp.ts`
- Test: `src/utils/format-timestamp.test.ts`
- Modify: `src/app/courses/components/notes/VideoNoteComposer.tsx:13-20` (xoá bản gốc, import lại)
- Modify: `src/app/courses/components/notes/NoteCard.tsx:14` (đổi import)
- Modify: `src/app/courses/components/notes/VideoNoteComposer.test.tsx:4,56-73` (chuyển describe sang file test mới)
- Modify: `src/app/courses/components/AudioControls.tsx:38-42,79-80` (xoá `fmt`, dùng hàm chung)

**Root cause:** `AudioControls.tsx:38` có `fmt()` riêng trùng chức năng `formatTimestamp` (`notes/VideoNoteComposer.tsx:14`, mà `NoteCard` dùng lại đúng cách) — và **đã lệch**: bản fork không xử lý giờ, nên audio 90 phút hiện `90:05` thay vì `1:30:05`. Vi phạm luật "reuse shared components, don't fork" của repo.

Đưa formatter về `src/utils/` (đúng chỗ cho hàm pure, và được tính coverage ở project `unit` nhanh hơn jsdom) thay vì để AudioControls import từ một module component.

- [ ] **Step 1: Write the failing test**

Tạo `src/utils/format-timestamp.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { formatTimestamp } from "./format-timestamp";

describe("formatTimestamp", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [599, "9:59"],
    [3670, "1:01:10"],
    [5405, "1:30:05"], // the 90-minute case AudioControls' fork got wrong
  ])("formats %i seconds as %s", (sec, expected) => {
    expect(formatTimestamp(sec)).toBe(expected);
  });

  it("floors fractional seconds", () => {
    expect(formatTimestamp(65.9)).toBe("1:05");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/utils/format-timestamp.test.ts`
Expected: FAIL — `Failed to resolve import "./format-timestamp"`.

- [ ] **Step 3: Create the shared util**

Tạo `src/utils/format-timestamp.ts` (chuyển nguyên bản đúng từ `VideoNoteComposer.tsx:13-20`):

```ts
/** 65 → "1:05"; 3670 → "1:01:10". Shared by video notes and the audio A-B loop. */
export function formatTimestamp(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/utils/format-timestamp.test.ts`
Expected: PASS — 7 tests xanh.

- [ ] **Step 5: Point every consumer at the shared util**

`VideoNoteComposer.tsx` — xoá dòng 13-20 (bản `export function formatTimestamp`), thêm import:

```ts
import { formatTimestamp } from "@/utils/format-timestamp";
```

Giữ lại một re-export để không phá import hiện có? **Không** — sửa thẳng consumer:

`NoteCard.tsx:14`, đổi:

```ts
import { formatTimestamp } from "./VideoNoteComposer";
```

thành:

```ts
import { formatTimestamp } from "@/utils/format-timestamp";
```

`VideoNoteComposer.test.tsx:4` — bỏ `formatTimestamp` khỏi import, và **xoá** `describe("formatTimestamp", ...)` (dòng 56-73): nó đã chuyển sang `src/utils/format-timestamp.test.ts`.

`AudioControls.tsx` — xoá `fmt` (dòng 38-42), thêm import:

```ts
import { formatTimestamp } from "@/utils/format-timestamp";
```

và ở dòng 79-80 đổi `fmt(loop.a)` → `formatTimestamp(loop.a)`, `fmt(loop.b)` → `formatTimestamp(loop.b)`.

- [ ] **Step 6: Verify no fork remains**

```bash
grep -rn "const fmt = \|from \"./VideoNoteComposer\"" src/app/courses/
```

Expected: không còn hit nào cho `const fmt =`; import `formatTimestamp` từ `./VideoNoteComposer` đã hết.

- [ ] **Step 7: Run the affected tests**

Run: `npx vitest run src/utils/format-timestamp.test.ts src/app/courses/components/AudioControls.test.tsx src/app/courses/components/notes/VideoNoteComposer.test.tsx src/app/courses/components/notes/NoteCard.test.tsx`
Expected: PASS — tất cả xanh.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/utils/format-timestamp.ts src/utils/format-timestamp.test.ts src/app/courses/components/AudioControls.tsx src/app/courses/components/notes/VideoNoteComposer.tsx src/app/courses/components/notes/VideoNoteComposer.test.tsx src/app/courses/components/notes/NoteCard.tsx
git add src/utils/format-timestamp.ts src/utils/format-timestamp.test.ts src/app/courses/components/AudioControls.tsx src/app/courses/components/notes/
git commit -m "refactor: share one timestamp formatter instead of AudioControls' hour-blind fork"
```

---

### Task 3: Thống nhất "hoàn thành khoá học" về required-only

**Files:**

- Modify: `src/utils/course-progress.ts`
- Modify: `src/utils/course-progress.test.ts`
- Modify: các call site (xem Step 5)

**Root cause:** Luật chuẩn là **required-only** (`cert-service.ts:28-37` cấp certificate; `my-learning/data.ts` `canUnenroll`, D-151). Nhưng UI My Learning vẫn dùng **percent-of-ALL-lessons** qua `computeCourseProgress` (`course-progress.ts:18` flatMap mọi lesson): `CourseList.tsx:66` (`done = percent === 100`), `my-learning/page.tsx:27,30` (split In-Progress + `coursesCompletedCount`), `completed/page.tsx:24`. Learner học hết bài **bắt buộc** nhưng bỏ 1 bài optional: được cấp certificate và bị chặn unenroll (hệ thống bảo là xong), nhưng khoá không bao giờ rời "In Progress", không hiện "Completed", không nhận badge.

**Bằng chứng là bug chứ không phải chủ ý:** D-151 gọi đích danh "percent-of-ALL-lessons (optional included)" là bug và thay bằng luật required-only — nhưng chỉ cho `canUnenroll`. Và comment `momentum.ts:31` khẳng định "_the D-151 required-lesson rule is applied upstream_" cho `coursesCompletedCount`, trong khi `page.tsx` **không** áp. D-151 sửa một consumer rồi bỏ quên phần còn lại.

**Chiến lược an toàn kiểu D-200 (compiler-enforced):** thêm `optional: boolean` vào **bắt buộc** trong kiểu tham số của `computeCourseProgress`. Mọi call site thiếu field sẽ **fail build**, lộ ra đúng chỗ query chưa `select` field đó — thay vì im lặng chạy sai.

- [ ] **Step 1: Write the failing test**

Thêm vào `src/utils/course-progress.test.ts`:

```ts
it("counts only required lessons, so an optional lesson cannot block completion", () => {
  const modules = [
    {
      lessons: [
        { id: "a", optional: false },
        { id: "b", optional: false },
        { id: "c", optional: true },
      ],
    },
  ];
  // Learner finished both required lessons and skipped the optional one — this is
  // "complete" per cert-service.ts / D-151, so My Learning must agree.
  const p = computeCourseProgress(modules, new Set(["a", "b"]));
  expect(p.total).toBe(2);
  expect(p.completed).toBe(2);
  expect(p.percent).toBe(100);
});

it("is not complete while a required lesson is outstanding", () => {
  const modules = [
    {
      lessons: [
        { id: "a", optional: false },
        { id: "b", optional: true },
      ],
    },
  ];
  const p = computeCourseProgress(modules, new Set(["b"]));
  expect(p.percent).toBe(0);
});

it("is 0% for a course made entirely of optional lessons", () => {
  const modules = [{ lessons: [{ id: "a", optional: true }] }];
  expect(computeCourseProgress(modules, new Set(["a"]))).toEqual({
    total: 0,
    completed: 0,
    percent: 0,
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/utils/course-progress.test.ts`
Expected: FAIL — test đầu cho `total: 3, percent: 67` thay vì `total: 2, percent: 100`.

- [ ] **Step 3: Write the implementation**

`src/utils/course-progress.ts`, thay dòng 10-24:

```ts
/**
 * Compute a course's completion from its flattened lessons and the set of the
 * user's completed lesson ids.
 *
 * **Only `optional: false` lessons count** — this is the one definition of
 * "complete" the platform has (D-201), matching cert issuance (`isCourseComplete`
 * in `cert-service.ts`) and the unenroll guard (D-151). A course with no required
 * lessons is 0%, never 100%, exactly as `isCourseComplete` returns false for it.
 *
 * `optional` is REQUIRED on the lesson shape on purpose: a call site whose query
 * forgets to select it fails the build instead of silently counting optional
 * lessons again.
 */
export function computeCourseProgress(
  modules: { lessons: { id: string; optional: boolean }[] }[],
  completedLessonIds: Set<string>,
): CourseProgress {
  const lessons = modules.flatMap((m) => m.lessons).filter((l) => !l.optional);
  const total = lessons.length;
  if (total === 0) return { total: 0, completed: 0, percent: 0 };
  const completed = lessons.filter((l) => completedLessonIds.has(l.id)).length;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, percent };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/utils/course-progress.test.ts`
Expected: PASS.

- [ ] **Step 5: Fix every call site the compiler now flags**

```bash
rm -rf .next/dev/types
npx tsc --noEmit -p tsconfig.json 2>&1 | grep -i "course-progress\|optional" | head -30
```

Call site cần kiểm (từ grep), mỗi cái phải `select`/`include` `optional` trong query Prisma của nó:

- `src/app/courses/components/CoursesIndexClient.tsx:144`
- `src/app/courses/page.tsx:191,196`
- `src/app/my-learning/completed/page.tsx:24`
- `src/app/my-learning/components/CourseList.tsx:65`
- `src/app/my-learning/components/ResumeHero.tsx:25`
- `src/app/my-learning/page.tsx:27,30`
- `src/utils/get-course-overview.ts:249`

Với mỗi cái: truy ngược nơi `modules.lessons` được fetch, thêm `optional: true` vào `select` nếu thiếu. **Đừng** cast `as` để dập lỗi type — đó chính là cách bug này lọt lần đầu.

- [ ] **Step 6: Fix the momentum comment that told the lie**

`src/lib/momentum.ts:31` — comment khẳng định luật D-151 "được áp upstream". Giờ nó ĐÚNG (vì `computeCourseProgress` tự áp). Sửa comment trỏ tới `computeCourseProgress` là nơi áp, không phải "upstream" mơ hồ.

- [ ] **Step 7: Run the affected tests**

Run: `npx vitest run --project unit src/utils/ src/lib/momentum.test.ts && npx vitest run --project dom src/app/my-learning/`
Expected: PASS. Test nào đỏ vì fixture thiếu `optional` ⇒ thêm field vào fixture (đó là fixture sai, không phải code sai).

- [ ] **Step 8: Commit**

```bash
git add -A src/utils/course-progress.ts src/utils/course-progress.test.ts src/lib/momentum.ts src/app/
git commit -m "fix: count only required lessons as course progress, matching cert issuance"
```

---

### Task 4: Audit mảng Billing & entitlements

**Files:**

- Đọc: `src/lib/entitlements.ts`, `entitlements-core.ts`, `with-feature.ts`, `discount-core.ts`, `src/lib/payments/**`, `src/app/api/payments/**`, `src/app/api/admin/orders/**`
- Test (nếu tìm ra bug): file `*.test.ts` cạnh module lỗi

Đây là **task điều tra** — không có code viết sẵn vì bug chưa biết. Đi hết checklist, mỗi hit phải chứng minh bằng test đỏ.

- [ ] **Step 1: Invoke the QA skill and load context**

Chạy skill `superpowers:systematic-debugging` và `learning-platform`. Đọc `.claude/commands/qa-hunt.md` để lấy đủ 10 danh mục bug ẩn.

- [ ] **Step 2: Work the checklist**

Với mỗi mục, ghi lại **đã kiểm gì** (kể cả khi không tìm ra bug — owner cần biết vùng nào đã phủ):

- [ ] Gate theo **actor vs course-owner**: mọi feature thuộc về khoá (`customize_appearance`, `quiz_media`, `interactive_chart`, `course_certificate`, `max_assignments_per_course`, `grading_rubric`, `gradebook_export`, `question_bank_size`, `quiz_random_pool`, `co_teachers_per_course`, `live_sessions`, `announcement_email`, `course_backup_restore`, `quiz_proctoring`) phải resolve trên tier **course-owner** qua `requireFeatureForTier` (D-152). Tìm chỗ nào lỡ dùng `requireFeature` (actor).
- [ ] Đường **tắt tính năng không được gate**: `module_access_lock` (xoá password/lịch), `quiz_proctoring` (disable path), `customize_appearance` (`bgType: none`). Owner bị downgrade phải luôn tắt được.
- [ ] **IPN double-fulfillment**: `POST /api/payments/[provider]/ipn` — hai IPN cùng lúc cho một order có cộng tier hai lần không? Transaction có bọc cả read-status lẫn write không?
- [ ] **Proration biên**: `tierExpiresAt` quá khứ / null / rất xa; số ngày bonus âm; `monthly / 30` khi monthly = 0.
- [ ] **Discount**: no-stacking (best-for-buyer), floor 1000đ, redemption chỉ trừ tại PENDING→PAID (không trừ khi tạo order rồi bỏ), per-user cap race, campaign hết hạn giữa checkout và IPN.
- [ ] **`requireWithin` off-by-one**: `max_private_courses` free = 0 (course PRIVATE đầu tiên phải bị chặn), `max_students_per_course` ở đúng cap.
- [ ] **Admin bypass**: admin phải bỏ qua mọi tier check (memory: `admin-bypasses-all-security`, D-196).
- [ ] **Registry degradation**: feature bị xoá/disable trong DB → phải rơi về default registry, không phải `0`.

- [ ] **Step 3: For each bug found — prove it red**

Viết test nhỏ nhất tái hiện (route: theo mẫu `route.test.ts` + `test/prisma-mock.ts`). Chạy để thấy ĐỎ. Ghi root cause `file:line`.

- [ ] **Step 4: Fix only what qualifies**

Critical/High + root cause rõ + test đỏ ⇒ fix, test chuyển xanh, commit riêng từng bug (`fix: <triệu chứng>`). Medium/Low hoặc có tranh luận thiết kế ⇒ **không fix**, gom vào báo cáo.

- [ ] **Step 5: Report**

Xếp theo Critical/High/Medium/Low, mỗi bug: triệu chứng + repro, root cause `file:line`, dạng bug (theo 10 danh mục), cách chứng minh, đề xuất fix. Nêu rõ mục nào đã kiểm mà **không** ra bug.

---

### Task 5: Audit mảng Quiz & chấm điểm

**Files:**

- Đọc: `src/app/courses/components/QuizQuestionItem.tsx`, `QuizRunner`, `src/lib/quiz-grade-core.ts`, `quiz-grade.ts`, `group-question.ts`, `math-answer.ts`, `src/components/BlockEditor/render/MathText.tsx`, `src/app/teach/components/QuizEditor.tsx`

- [ ] **Step 1: Work the checklist**

- [ ] **Renderer fork tái phát (D-183)**: `QuizQuestionItem` phải là renderer DUY NHẤT cho mọi loại câu, cho cả `QuizRunner` lẫn dialog checkpoint trong `VideoLessonPlayer`. Grep tìm renderer song song.
- [ ] **GROUP child không phải loại mới (D-187)**: child phải đi qua đúng `FillBlankField` / `ChoiceOptionCard` / `MatchingField` / `ClassificationField` như câu top-level. Bản copy riêng trong `GroupField`/`GroupFields` chính là bug D-187 đã sửa.
- [ ] **`answerMatches` bypass (D-186)**: grep `trim().toLowerCase()` trong mọi đường chấm điểm/tô màu — server (`quiz-grade.ts`, `group-question.ts`) và client. Tất cả phải qua `answerMatches` (`src/lib/math-answer.ts`).
- [ ] **`MathText` ở mọi render learner-facing**: grep `{text}` thô ở option/đáp án/cặp matching/nhãn classification. CHART label **không** mang math được (SVG `<text>`) — xác nhận vẫn đúng.
- [ ] **`FillBlankPrompt` marker `<n>` inline**: cả hai validator đều đòi prompt mang marker; `FillBlankStack` là fallback khi không marker.
- [ ] **`quiz_retries`**: đếm `QuizAttempt` đúng, chỉ áp cho lesson QUIZ, biên attempt cuối, admin bypass.
- [ ] **Proctoring transition (D-182)**: bật→tắt→bật lại; `getProctorPolicy` cố ý **không** re-check tier owner (khoá đã bật vẫn proctored tới khi owner tự tắt) — xác nhận vẫn đúng chứ không phải bug.
- [ ] Ma trận vòng đời QuizEditor: tạo → lưu → reload → mở lại → đổi loại câu → lưu lại → xoá option.

- [ ] **Step 2–4: Prove red → fix qualifying → report**

Giống Task 4 Step 3–5. Lưu ý: tránh thêm test vào `QuizEditor.test.tsx` nếu tránh được (flake save-flow đã biết) — ưu tiên test ở `quiz-grade-core` / `QuizQuestionItem`.

---

### Task 6: Audit mảng Enrollment & player/progress

**Files:**

- Đọc: `src/lib/module-gating.ts`, `course-access.ts`, `cert-service.ts`, `src/app/api/courses/[id]/enroll/route.ts`, `src/app/my-learning/**`, `src/app/courses/components/VideoLessonPlayer.tsx`

- [ ] **Step 1: Work the checklist**

- [ ] **Module gating**: password sai/rỗng/null; lịch mở trong tương lai/quá khứ/biên đúng thời điểm; `ModuleUnlock` còn hiệu lực sau khi owner đổi password?
- [ ] **Progress ↔ certificate ↔ unenroll** giờ đã thống nhất sau Task 3 — verify lại end-to-end: học hết required + bỏ optional ⇒ Completed tab + badge + certificate + chặn unenroll, **tất cả cùng đồng ý**.
- [ ] **Teacher bị chặn learn (D-150)**: teacher không enroll được khoá của chính mình; co-teacher thì sao?
- [ ] **Self-unenroll giữ progress**: unenroll rồi enroll lại → progress còn không?
- [ ] **Anti-seek (D-143)**: scrubber chưa hard-lock (owner đã biết, memory `video-anti-seek-checkpoint`) — xác nhận trạng thái, đừng báo lại như bug mới.
- [ ] **Anonymous access**: PUBLIC course overview + `/instructor/[id]` mở; mọi route khác phải chặn (`src/proxy.ts` `isPublicPath` allowlist).

- [ ] **Step 2–4: Prove red → fix qualifying → report** (giống Task 4).

---

### Task 7: Audit mảng Authoring (/teach) & backup

**Files:**

- Đọc: `src/app/teach/components/CourseEditor.tsx`, `LessonEditor.tsx`, `src/lib/course-backup-*.ts`, `src/utils/lesson-content.ts`

- [ ] **Step 1: Work the checklist**

- [ ] **Stale baseline qua `router.refresh()`**: state client giữ nguyên, prop server đổi → so sánh dirty dùng baseline cũ → Save kẹt hiện hoặc kẹt ẩn.
- [ ] **State suy ra từ field khác**: `autoDuration ≡ estimatedMinutes == null` — sau khi lưu, baseline có lệch state sống không?
- [ ] **"Chỉ chạy lần đầu"**: `videoSeconds` chỉ set lúc upload; mở lại thì null → auto-recompute chết.
- [ ] **Backup restore diff-sync**: phải **ID-preserving trong một transaction**, tuyệt đối không delete-then-recreate (sẽ cascade wipe `LessonProgress`/`QuizAttempt`/`Submission`). Test: restore một snapshot thiếu 1 lesson so với hiện tại → lesson đó xử lý thế nào, progress các lesson còn lại có nguyên không?
- [ ] **Backup gate**: Ultra + **owner-only** (co-teacher KHÔNG được), rate limit, audit vào `AdminAuditLog` với `resource="course_backup"`.
- [ ] **i18n**: string hardcode, thiếu vi/en (D-200 đã chặn feature label; chỗ khác thì chưa).

- [ ] **Step 2–4: Prove red → fix qualifying → report** (giống Task 4). Tránh thêm test vào `CourseEditor.test.tsx` nếu tránh được (flake).

---

### Task 8: Báo cáo tổng hợp + Decision Log D-201

**Files:**

- Modify: `docs/learning-platform-redesign.md` (bảng Decision Log, sau D-200)

- [ ] **Step 1: Consolidate the report**

Gộp báo cáo 4 mảng thành một danh sách xếp theo mức độ. Tách rõ **đã fix** vs **chờ owner duyệt**.

- [ ] **Step 2: Append D-201**

Thêm dòng vào bảng Decision Log theo format D-200:

**D-201** — _QA sweep 4 mảng; "course complete" thống nhất về required-only._ Nêu: 3 finding 2026-07-17 đã fix (A-B loop `b > a` guard; formatter về `src/utils/format-timestamp.ts`; `computeCourseProgress` chỉ đếm lesson required, `optional` thành field **bắt buộc** trong kiểu để call site thiếu select sẽ fail build — đúng bài học D-200); D-151 trước đó chỉ sửa `canUnenroll` và bỏ quên các consumer UI, comment `momentum.ts:31` khẳng định sai rằng luật được áp upstream; cộng các bug tìm được ở Task 4–7. Owner (2026-07-17): chọn required-only, và yêu cầu mọi bug phải có test đỏ chứng minh trước khi fix.

- [ ] **Step 3: Full verification**

```bash
npm run test
npm run lint
npm run test:coverage:ratchet
```

Expected: test xanh (trừ flake `QuizEditor`/`CourseEditor` đã biết); lint xanh; ratchet ≥ baseline (test mới từ plan này phải **đẩy** coverage lên — cân nhắc `-- --update` để bank).

- [ ] **Step 4: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: log D-201 QA sweep and the required-only course-complete rule"
```

---

## Self-review notes

- Task 1–3 có root cause + test cụ thể vì bug đã biết. Task 4–7 cố ý **không** có code viết sẵn — viết trước test cho bug chưa tìm ra là bịa. Chúng là checklist điều tra, và luật "không test đỏ ⇒ không fix" giữ chúng thành thật.
- Task 3 phải chạy **trước** Task 6, vì Task 6 verify lại kết quả của nó end-to-end.
