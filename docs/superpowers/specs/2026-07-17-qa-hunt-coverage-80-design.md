# QA hunt (4 mảng) + coverage ratchet 80% + test-required-for-new-feature

Ngày: 2026-07-17 · Trạng thái: design, chờ owner duyệt · Decision Log: sẽ ghi D-201 → D-203

## Vấn đề

Owner (vai trò tester) muốn ba thứ, đặt cạnh nhau trong một epic vì chúng cùng phục vụ một mục
tiêu — **không để bug hành vi ẩn lọt ra production**:

1. Săn bug ẩn trên 4 mảng tính năng lớn, có bằng chứng, và fix những cái rõ ràng.
2. Nâng mục tiêu coverage từ 70% lên **80%**.
3. Đặt ràng buộc: **feature mới bắt buộc có testcase tương ứng**.

Bối cảnh ràng buộc (từ memory, đã xác nhận với `vitest.config.ts`):

- Coverage hiện tại: statements 79.35% · lines 81.14% · functions 70.82% · **branches 70.18%**.
  Branches là ràng buộc chặt — chỉ vượt floor 70% đúng **0.18%** (8833/12585). Nâng branches lên
  80% ≈ cần cover thêm **~1,250 nhánh**.
- 328 test files / 2920 tests, tất cả xanh. Gate ở `vitest.config.ts` `coverage.thresholds`.
- Ba QA finding từ 2026-07-17 đang **mở, chưa fix** (A-B loop freeze; "course complete" hai định
  nghĩa; `AudioControls` fork formatter).
- Flake đã biết: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` save-flow timeout;
  `format:check` báo ~873 file do CRLF; `.next/dev/types` cũ làm `tsc --noEmit` bỏ qua semantic check.

## Quyết định của owner (2026-07-17)

| Câu hỏi      | Chọn                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------ |
| Phạm vi QA   | **Cả 4 mảng**: Billing & entitlements · Quiz & chấm điểm · Enrollment & player/progress · Authoring & backup |
| Khối lượng   | Cả 4 mảng **+ fix luôn** Critical/High rõ ràng; chỉ hỏi khi có tranh luận thiết kế                           |
| 3 finding cũ | **Fix luôn** trong phiên này                                                                                 |
| Cách lên 80% | **Ratchet dần** 72 → 75 → 78 → 80, không flip thẳng (CI luôn xanh)                                           |
| Ép test      | **Rule trong CLAUDE.md** + **Claude Code hook**; _không_ dùng CI gate                                        |

## Phần 1 — Săn bug ẩn 4 mảng

### Phương pháp

Theo `/qa-hunt` chế độ B (đã có sẵn trong repo, `.claude/commands/qa-hunt.md`): với mỗi màn
hình/tính năng, đi hết **ma trận vòng đời** — create → save → reload → mở lại editor → sửa →
lưu lại → toggle tắt-rồi-bật-lại → đổi loại/nguồn → xoá → khôi phục — và truy 10 danh mục bug ẩn
đã rút từ lỗi thật của dự án.

**Bắt buộc chứng minh trước khi kết luận**: mỗi bug phải có (a) root cause `file:line`, và
(b) một test đỏ Vitest/RTL tái hiện, chạy để thấy ĐỎ. Không có test đỏ ⇒ chỉ được báo là
"nghi ngờ", không được fix.

### Bốn mảng và trọng tâm truy

| #   | Mảng                         | Trọng tâm                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Billing & entitlements       | gate theo **actor vs course-owner** (D-152 rule), đường "tắt tính năng" bị gate nhầm (phải luôn không gate), IPN double-fulfillment trong transaction, proration biên (0/âm/rất lớn), discount no-stacking + floor 1000đ + redemption tại PENDING→PAID, `requireWithin` quota off-by-one, admin bypass |
| 2   | Quiz & chấm điểm             | renderer fork lệch tái phát (D-183/186/187), mọi so sánh đáp án phải qua `quiz-grade-core`/`answerMatches` — không `trim().toLowerCase()` thủ công, GROUP child dùng đúng component per-type, `MathText` ở mọi render learner-facing, `quiz_retries` đếm attempt, proctoring bật/tắt transition        |
| 3   | Enrollment & player/progress | 2 finding đang mở, module gating password/schedule, LessonProgress ↔ certificate ↔ `canUnenroll` nhất quán, optional lesson                                                                                                                                                                            |
| 4   | Authoring & backup           | dirty/save baseline lệch sau `router.refresh()`, logic "chỉ chạy lần đầu" (videoSeconds), backup restore diff-sync **ID-preserving** (không được delete-then-recreate → cascade wipe progress)                                                                                                         |

### Xử lý kết quả

- **Critical/High + root cause rõ + test đỏ** → fix ngay trong phiên, test chuyển xanh.
- **Có tranh luận thiết kế** → dừng, hỏi owner. Đã biết trước một ca: _"course complete" nên là
  required-only (theo `cert-service.ts` + D-151) hay percent-of-all-lessons (theo UI My Learning)?_
  Đây là quyết định sản phẩm, không phải bug kỹ thuật — phải hỏi.
- **Medium/Low** → báo cáo, không tự fix.

### Ba finding cũ (fix luôn)

1. **A-B loop freeze** (`AudioControls.tsx:68-75` + `VideoLessonPlayer.tsx:476-481`): validate trong
   `onSetB` — bỏ qua/clamp Set B khi không `> a`. Guard early-return hiện tại làm checkpoint +
   watch-threshold không bao giờ chạy ⇒ lesson không thể hoàn thành.
2. **Fork formatter** (`AudioControls.tsx:38`): xoá `fmt()` riêng, dùng `formatTimestamp` đã export
   — bản fork thiếu xử lý giờ (90 phút hiện `90:05` thay vì `1:30:05`).
3. **"Course complete" hai định nghĩa**: cần owner chốt định nghĩa chuẩn trước khi sửa. Bằng chứng
   nghiêng về **required-only** (D-151 gọi đích danh percent-of-ALL là bug, và comment
   `momentum.ts:31` đã _tưởng_ rule đó được áp upstream trong khi `page.tsx` không áp).

## Phần 2 — Coverage ratchet lên 80%

### Vì sao không flip thẳng

Branches ở 70.18%. Đặt threshold 80% ngay ⇒ CI đỏ ngay lập tức và **chặn mọi PR** cho tới khi viết
xong ~1,250 nhánh test. Owner chọn ratchet: gate luôn phản ánh mức **đã đạt thật**, nên CI luôn
xanh và mỗi PR chỉ bị chặn khi **làm tụt** coverage.

### Thành phần

**`scripts/coverage-ratchet.ts`** (chạy qua `tsx`, theo mẫu `scripts/check-feature-sync.ts`):

- Đọc `coverage/coverage-summary.json` (do `vitest run --coverage --coverage.reporter=json-summary`
  sinh) và `coverage-baseline.json` (commit vào repo).
- **Fail** nếu bất kỳ metric nào tụt dưới baseline quá `TOLERANCE` (0.1%, hấp thụ nhiễu
  instrumentation) — in metric, số cũ/mới, và delta.
- **Đề xuất** nâng baseline khi vượt ≥0.5%; `--update` ghi baseline mới.
- In nấc kế tiếp trong thang và khoảng cách còn lại (theo branches).

**`npm run test:coverage:ratchet`** = chạy coverage + script trên.

**Thang nấc** (ghi trong `vitest.config.ts` `thresholds` + comment):
`70 (hiện tại) → 72 → 75 → 78 → 80`. Chỉ nâng một nấc khi **branches** đã đạt nấc đó thật, vì ba
metric kia luôn cao hơn branches.

**Mục tiêu cuối** ghi vào `docs/testing-strategy.md`: 80% cả 4 metric. Test đỏ→xanh từ Phần 1 cộng
thẳng vào đây. Target an toàn kế tiếp (từ memory): `ModernDateTimePicker`, `QuizRunner`,
`QuizQuestionItem`, `BankManager`, `MediaManager`, `ChartQuestionFields`. Tránh `QuizEditor.tsx` /
`CourseEditor.tsx` (flake save-flow đã biết).

### Không làm (YAGNI)

Không thêm per-file threshold, không thêm CI gate riêng cho diff, không đổi provider coverage.

## Phần 3 — Feature mới bắt buộc có testcase

### CLAUDE.md — mục "Testing (bắt buộc)"

Đặt cạnh mục Conventions. Nội dung ràng buộc:

- File mới trong `src/lib/`, `src/utils/`, `src/app/api/**` ⇒ **phải** có `.test.ts` cùng chỗ.
- Component mới có logic (state/branch/handler) ⇒ **phải** có `.test.tsx`. Component thuần
  presentational (chỉ props → JSX, không nhánh) được miễn.
- Bug fix ⇒ **phải** kèm test đỏ-trước tái hiện bug (theo `superpowers:test-driven-development`).
- Thêm key `FEATURE_REGISTRY` ⇒ vẫn theo rule D-200 (registry + seed + `features.names` vi & en).
- Không được hạ threshold trong `vitest.config.ts` để làm xanh CI. Tụt coverage ⇒ viết thêm test.

### Claude Code hook

`Stop` hook trong `.claude/settings.json` (hiện đang là `{}` — không có hook nào).

- Cuối mỗi lượt, quét `git status --porcelain` tìm file **mới** khớp `src/**/*.{ts,tsx}` mà
  **không** có `.test.*` tương ứng, và không phải file loại trừ (`*.d.ts`, `layout.tsx`, `page.tsx`,
  `src/i18n/messages/**`, `src/styles/**`, barrel re-export).
- **Cảnh báo, không chặn** (exit 0 + message). Lý do: sửa file thuần style/type/i18n là hợp lệ và
  thường xuyên; hook chặn sẽ kẹt và bị tắt đi, mất luôn tác dụng. Cảnh báo giữ được tín hiệu.
- Script sống ở `scripts/check-new-files-have-tests.ts`, hook chỉ gọi nó ⇒ test được và sửa được
  mà không đụng settings.

## Thứ tự thi công

1. Phần 3 trước (rẻ, và đặt luật trước khi viết code mới).
2. Phần 2 (hạ tầng ratchet + baseline chốt ở số hiện tại).
3. Phần 1 — bốn mảng QA, mảng 1 → 4; test đỏ→xanh của mỗi mảng đẩy baseline lên qua ratchet.
4. Ghi Decision Log D-201 (QA sweep + fix), D-202 (ratchet 80%), D-203 (test-required rule + hook).

## Verification

- `npm run test` xanh (chấp nhận flake save-flow đã biết — xem `known-preexisting-test-env-issues`).
- `npm run test:coverage:ratchet` xanh, baseline ≥ số hiện tại.
- `npm run lint` xanh. **Không** chạy `npm run format` (format cả repo); chỉ prettier file đã đụng.
- **Không** tin `tsc --noEmit` khi chưa xoá `.next/dev/types` (D-200 gotcha).
- Hook: negative-test bằng cách tạo một file `src/` giả không có test → phải thấy cảnh báo → xoá.
- Mỗi bug fix: chạy lại đúng test đỏ đã viết → phải xanh.
