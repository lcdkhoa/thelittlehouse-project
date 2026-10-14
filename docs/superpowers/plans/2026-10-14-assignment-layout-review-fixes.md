# Bài tập — sửa các finding review D-426 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution — **KHÔNG**
> subagent, CLAUDE.md). Model: Sonnet mới nhất, effort `medium` (D-409). Sai model/effort ⇒ dừng, nhắc
> owner. Steps dùng checkbox (`- [ ]`).

**Goal:** Sửa 1 finding chặn + các finding nhỏ của review Opus cho đợt layout Bài tập (D-425/426), và
áp quyết định mới của owner về đáp án tham khảo dưới từng câu.

**Architecture:** Toàn bộ là sửa client trong 4 component đã có (`AssignmentConfigPanel`,
`AssignmentSubmit`, `AssignmentQuestionField`, `AssignmentQuestionEditor`) + một hàm thuần mới trong
`src/lib/assignment-questions.ts` + i18n. Không đổi server, schema, route, hay file chịu lực layout.

**Tech Stack:** Next.js 16, React 19, MUI 9, vitest + Testing Library (jsdom), Playwright (đo tay).

**Spec:** `docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md` (D-425). Plan gốc:
`docs/superpowers/plans/2026-10-14-assignment-layout-redesign.md`. Plan này **sửa lệch** so với hai
tài liệu đó, cộng 4 quyết định owner chốt ngày 2026-10-14 (mục "Quyết định owner" dưới).

## Quyết định owner (2026-10-14, sau review)

1. **Đáp án tham khảo dưới từng câu chỉ hiện khi học sinh KHÔNG còn sửa được bài** — tức bài đã chấm
   (`GRADED`) hoặc đã đóng (quá hạn và không nhận trễ). Khi học sinh còn "Chỉnh sửa & Nộp lại" được,
   khung đáp án **ẩn**. Tab "Gợi ý" ở rail phải (`LessonSideRail.tsx`) **giữ nguyên, không sửa** (owner
   đã biết rail vẫn hiện đáp án sau khi nộp). Đảo một phần quyết định 2 của D-425.
2. **Gộp 3 lỗi có sẵn từ trước** vào bản fix: icon Lên/Xuống hiện ←/→; panel hiện form mặc định
   (100 điểm) lúc đang tải; bài có rubric cũ + thêm câu hỏi ⇒ server trả 400 tiếng Anh.
3. **Nhãn cột 3 màn soạn = "Nộp trễ"** (vi), đúng spec §7. en giữ "Late work".

### Ruling của người lập plan — owner xác nhận khi duyệt plan

**R1. Học viên tự do (`selfCheckOnly`, D-424) vẫn thấy đáp án ngay sau khi nộp.** Lý do: bài của họ
không bao giờ vào hàng chấm của giáo viên (`AssignmentSubmit.tsx` — `selfCheckOnly` = "the teacher's
queue never shows this work"), nên luật "chờ chấm xong" sẽ khoá đáp án **vĩnh viễn** với bài không có
hạn — trong khi chính câu `selfCheckNote` nói họ đang **tự đánh giá**. Không có điểm để gian lận. Đo
được: tài khoản `STUDENT_*` trong `.env.local` là học viên tự do (khi đo, thẻ trạng thái hiện "Đã nộp.
Bạn đã hoàn thành phần tự đánh giá của mình."). Owner muốn khác ⇒ bỏ `selfCheckOnly` khỏi
`answerKeyUnderQuestions` ở Task 2 và đảo test tương ứng.

**R2. Khi khung đáp án đang ẩn mà câu có đáp án, hiện một dòng báo** "Đáp án tham khảo sẽ hiện dưới
từng câu sau khi giáo viên chấm bài." — để học sinh không nghĩ giáo viên quên viết đáp án. Câu này
luôn đúng: chấm xong luôn mở khoá (đóng hạn cũng mở, nhưng không nói ra không làm câu sai).

## Global Constraints

- Nhánh việc: `git checkout -b fix/assignment-layout-review master`. **Không** đụng `deploy/*`.
  Trước mỗi commit: `git branch --show-current`.
- Commit author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có dòng `Co-Authored-By`. Commit nhiều dòng
  ⇒ `git commit -F <file>`.
- Không sửa file chịu lực layout (`scripts/check-layout-guard.ts`). Riêng finding L2 (comment cũ ở
  `LessonPane.tsx:1047-1048` còn nhắc "divider") **cố ý KHÔNG sửa** — đụng file đó bắt chạy
  `npm run test:layout`; để dành cho lần sửa `LessonPane` kế tiếp.
- Không sửa component dùng chung (`ModernTextField`, `ModernDateTimePicker`, `ModernField`).
- Mọi chữ người dùng thấy qua i18n, **cả `vi.ts` và `en.ts`**; chạy `npm run test:i18n`.
- Màu/kích thước lấy từ theme (`theme.palette.*`, `tokens.*`), không hex.
- Mọi bug fix: test ĐỎ trước, rồi mới sửa (`superpowers:test-driven-development`).
- `npx prettier --write` **chỉ** các file đã sửa. Không `npm run format`.
- `next dev` tự chèn khối vào `AGENTS.md` ⇒ `git checkout -- AGENTS.md` trước khi commit (D-424).

## Review Focus

1. **Bài không có hạn + lớp có giáo viên chấm:** sau khi nộp, học sinh **không** thấy khung đáp án, thấy
   dòng báo R2, và trình phát **không** gọi `/hints` (đếm request). — Task 2.
2. **Học sinh bấm "Chỉnh sửa & Nộp lại" khi khung đáp án đang hiện (học viên tự do):** khung biến mất
   ngay khi vào chế độ sửa (finding L1 — test này chốt hành vi người dùng thấy). — Task 2.
3. **Bài `RETURNED` (giáo viên trả lại để sửa):** học sinh sửa được ⇒ đáp án ẩn. — Task 2.
4. **Giáo viên mở màn soạn trên mạng chậm:** không thấy "Điểm tối đa 100" rồi nhảy sang số thật; gõ
   vào form trước khi tải xong không còn khả năng xảy ra. — Task 4.
5. **Bài cũ có rubric, giáo viên thêm câu hỏi rồi Lưu:** lưu được, payload `rubric: null`, không còn
   banner tiếng Anh. — Task 3.

---

## File Structure

| File | Trách nhiệm trong plan này |
| --- | --- |
| `src/app/teach/components/AssignmentConfigPanel.tsx` | Task 1 (lưới 40px), Task 3 (rubric), Task 4 (loading) |
| `src/lib/assignment-questions.ts` | Task 2: hàm thuần `answerKeyUnderQuestions` |
| `src/app/courses/components/AssignmentSubmit.tsx` | Task 2: luật hiện đáp án + dòng báo |
| `src/app/courses/components/AssignmentQuestionField.tsx` | Task 5: `aria-controls` nút gợi ý |
| `src/app/teach/components/AssignmentQuestionEditor.tsx` | Task 5: hướng icon Lên/Xuống |
| `src/i18n/messages/{vi,en}.ts` | Task 2 (key mới), Task 5 (`lateTitle` vi) |
| `docs/changelogs.html`, spec D-425 | Task 6 |

---

### Task 0: Chuẩn bị

- [ ] **Step 1:** `git checkout master && git pull --ff-only` (nếu có remote) rồi
      `git checkout -b fix/assignment-layout-review master`. `git branch --show-current` phải in
      `fix/assignment-layout-review`.
- [ ] **Step 2:** Mốc xanh:
      `npx vitest run src/app/teach/components/Assignment src/app/courses/components/Assignment src/lib/assignment-questions`
      Expected: PASS hết. Có đỏ ⇒ dừng, báo owner (đỏ không phải của plan này).

---

### Task 1: Lưới Tổng điểm / Hạn nộp / Nộp trễ cao 40px thẳng hàng (finding CHẶN)

Đo ở review (khung 1440×900): bài kiểu cũ ô Điểm tối đa **57px**, picker **48px**; bài có câu hỏi
Tổng điểm là chữ trần **33px** "10", không khung. Nguyên nhân: `AssignmentConfigPanel.tsx:385-416`
thiếu `size="small"` trên hai ô có khung, và dùng `Typography h5` thay cho hộp 40px mà plan gốc
(dòng 1415-1450) đã viết sẵn.

**Files:**
- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx:381-417`
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx` (trong `describe("Layout and auto-sum maxPoints (D-425)")`)

**Interfaces:**
- Produces: `data-testid="assignment-total-points-box"` (Task 6 đo bằng nó).

- [ ] **Step 1: Viết test đỏ.** Thêm vào cuối `describe("Layout and auto-sum maxPoints (D-425)", …)`:

```tsx
    it("có câu hỏi ⇒ Tổng điểm là hộp chỉ-đọc cao 40px ghi 'N points'; picker cỡ small", async () => {
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await addQuestion(u, 15);
      await addQuestion(u, 15);
      const box = screen.getByTestId("assignment-total-points-box");
      expect(box).toHaveTextContent("30 points");
      expect(getComputedStyle(box).height).toBe("40px");
      expect(getComputedStyle(document.getElementById("assignment-due-at")!).minHeight).toBe(
        "40px",
      );
    });

    it("không câu hỏi ⇒ ô Điểm tối đa cỡ small, picker cỡ small", async () => {
      renderPanel();
      await screen.findByText("Assignment settings");
      const input = screen.getByLabelText(req("Max points"));
      expect(input.closest(".MuiInputBase-root")).toHaveClass("MuiInputBase-sizeSmall");
      expect(getComputedStyle(document.getElementById("assignment-due-at")!).minHeight).toBe(
        "40px",
      );
    });
```

- [ ] **Step 2: Chạy, thấy ĐỎ.**
      `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx -t "40px|cỡ small"`
      Expected: FAIL — test 1 không tìm thấy testid; test 2 thiếu class `MuiInputBase-sizeSmall` /
      `minHeight` là `"48px"`. **Nếu `getComputedStyle(...).minHeight` trả `""` (không phải `"48px"`)**
      thì jsdom không đọc được style này ⇒ ghi lại trong báo cáo, giữ phần assert class/testid/chữ,
      bỏ riêng dòng `minHeight`/`height` đó — **không** đổi giá trị kỳ vọng cho khớp.

- [ ] **Step 3: Sửa.** Trong `AssignmentConfigPanel.tsx`, thay khối cột 1 + cột 2 (từ
      `{/* Cột 1: Tổng điểm / Điểm tối đa */}` tới hết `<ModernDateTimePicker … />`) bằng:

```tsx
          {/* Cột 1: Tổng điểm / Điểm tối đa — cả hai ô có khung cao 40px (size small) */}
          <Grid size={{ xs: 1, md: 1 }}>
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
          </Grid>
          {/* Cột 2: Hạn nộp */}
          <Grid size={{ xs: 1, md: 1 }}>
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
          </Grid>
```

      Cột 3 (`ModernToggle` trong `Box minHeight: 40`) giữ nguyên.

- [ ] **Step 4: Chạy lại, thấy XANH.** Cùng lệnh Step 2, rồi cả file:
      `npx vitest run src/app/teach/components/AssignmentConfigPanel` — Expected: PASS hết.
- [ ] **Step 5: Tự soi (bắt buộc, CLAUDE.md).** Co-teacher/admin dùng cùng panel ⇒ cùng kết quả.
      `MuiInputBase-sizeSmall` không đổi chiều rộng cột. Không còn `Typography` import thừa? (vẫn dùng
      ở chỗ khác — kiểm bằng `npm run lint`).
- [ ] **Step 6: Commit.**
      `npx prettier --write src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx`
      `git add` hai file đó, `git commit -m "fix(teach): o Tong diem/Han nop cung cao 40px (size small + hop chi-doc), dung loi #4 owner bao"`

---

### Task 2: Đáp án dưới từng câu chỉ hiện khi học sinh hết sửa được bài (quyết định owner 1 + R1 + R2)

**Files:**
- Modify: `src/lib/assignment-questions.ts` (thêm hàm cạnh `hintsUnlocked`, ~dòng 396)
- Test: `src/lib/assignment-questions.test.ts`
- Modify: `src/app/courses/components/AssignmentSubmit.tsx` (khối hook dòng ~146-155; khối `now/due/overdue/closed` dòng ~240-243; `StatusCard` props + khối câu hỏi dòng ~648-664)
- Test: `src/app/courses/components/AssignmentSubmit.test.tsx` (thay test dòng 708-757)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (khối `courses.assignment`, cạnh `answerKeyNote`)

**Interfaces:**
- Produces: `answerKeyUnderQuestions(opts: { graded: boolean; closed: boolean; selfCheckOnly: boolean }): boolean`
- Produces: i18n `courses.assignment.answerKeyAfterGrading`

- [ ] **Step 1: Test đỏ cho hàm thuần.** Thêm vào `src/lib/assignment-questions.test.ts` (import
      `answerKeyUnderQuestions` cùng dòng import sẵn có từ `./assignment-questions`):

```ts
describe("answerKeyUnderQuestions (D-427)", () => {
  it.each([
    [{ graded: false, closed: false, selfCheckOnly: false }, false], // còn sửa được ⇒ ẩn
    [{ graded: true, closed: false, selfCheckOnly: false }, true], // đã chấm
    [{ graded: false, closed: true, selfCheckOnly: false }, true], // hết hạn, không nhận trễ
    [{ graded: false, closed: false, selfCheckOnly: true }, true], // học viên tự do (R1)
  ])("%o ⇒ %s", (opts, expected) => {
    expect(answerKeyUnderQuestions(opts)).toBe(expected);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/assignment-questions.test.ts -t "answerKeyUnderQuestions"` —
      Expected: FAIL (`answerKeyUnderQuestions is not a function` / không export).
- [ ] **Step 3: Cài hàm.** Thêm ngay **sau** `hintsUnlocked` trong `src/lib/assignment-questions.ts`:

```ts
/**
 * Whether the player shows the answer key UNDER each question (D-427). Only once
 * the learner can no longer change the work — graded, or closed (past due, no late
 * work) — so the key cannot feed a resubmission. A self-check learner (D-424) is
 * never graded, so for them it shows right after submitting. This is display only:
 * `hintsUnlocked` still decides what the /hints route releases (the rail tab).
 */
export function answerKeyUnderQuestions(opts: {
  graded: boolean;
  closed: boolean;
  selfCheckOnly: boolean;
}): boolean {
  return opts.graded || opts.closed || opts.selfCheckOnly;
}
```

- [ ] **Step 4:** Chạy lại lệnh Step 2 — Expected: PASS.

- [ ] **Step 5: Test đỏ cho component.** Trong `AssignmentSubmit.test.tsx`, **xoá** test
      `"đã nộp + câu có đáp án ⇒ hiện đáp án tham khảo NGAY dưới câu đó"` (dòng 708-757; luật của nó đã
      bị owner đổi) và đặt khối sau vào đúng chỗ đó (cùng `describe`):

```tsx
    const KEYED_Q = {
      id: "q1",
      prompt: "Explain your reasoning",
      inputKind: "SHORT",
      maxPoints: 10,
      hasAnswerKey: true,
    };
    function keyedLoad(
      over: {
        status?: "SUBMITTED" | "GRADED" | "RETURNED";
        selfCheckOnly?: boolean;
        assignment?: Record<string, unknown>;
      } = {},
    ) {
      const status = over.status ?? "SUBMITTED";
      return jsonResponse({
        success: true,
        data: {
          role: "student",
          selfCheckOnly: over.selfCheckOnly ?? false,
          assignment: { ...ASSIGNMENT, questions: [KEYED_Q], ...over.assignment },
          submission: {
            status,
            grade: status === "GRADED" ? 8 : null,
            feedback: null,
            rubricScores: null,
            content: null,
            answers: { q1: "Because." },
            attachments: null,
            submittedAt: "2026-10-14T10:00:00.000Z",
          },
        },
      });
    }
    const hintsOk = () =>
      jsonResponse({
        success: true,
        data: {
          available: true,
          locked: false,
          hints: [{ questionId: "q1", prompt: "x", sample: "Model answer.", explanation: null }],
        },
      });
    const PENDING = "The reference answers appear under each question once your teacher grades this work.";

    it("D-427: đã nộp, lớp có người chấm, còn sửa được ⇒ ẩn đáp án, có dòng báo, KHÔNG gọi /hints", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(keyedLoad());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText(PENDING)).toBeInTheDocument();
      expect(screen.queryByText("Teacher's reference answer")).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("D-427: bài bị trả lại (RETURNED, sửa được) ⇒ ẩn đáp án", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(keyedLoad({ status: "RETURNED" }));
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText(PENDING)).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("D-427: đã chấm ⇒ hiện đáp án dưới câu, không còn dòng báo", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(keyedLoad({ status: "GRADED" }))
        .mockResolvedValueOnce(hintsOk());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints");
      expect(screen.queryByText(PENDING)).toBeNull();
    });

    it("D-427: hết hạn và không nhận trễ (đã đóng) ⇒ hiện đáp án", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(
          keyedLoad({ assignment: { dueAt: "2020-01-01T00:00:00.000Z", allowLate: false } }),
        )
        .mockResolvedValueOnce(hintsOk());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
    });

    it("D-427/R1: học viên tự do thấy đáp án ngay; bấm Chỉnh sửa ⇒ khung đáp án biến mất", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(keyedLoad({ selfCheckOnly: true }))
        .mockResolvedValueOnce(hintsOk());
      const user = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Edit & resubmit" }));
      expect(screen.queryByText("Model answer.")).toBeNull();
      expect(screen.queryByText("Teacher's reference answer")).toBeNull();
    });
```

      (Nếu file chưa import `userEvent` ở phạm vi này: nó đã được dùng ở test "Edit & resubmit" phía
      trên — dùng cùng cách tạo `user` như test đó.)

- [ ] **Step 6:** `npx vitest run src/app/courses/components/AssignmentSubmit.test.tsx -t "D-427"` —
      Expected: FAIL ở test 1, 2 (chưa có dòng báo; test 1 còn gọi `/hints` nên `toHaveBeenCalledTimes(1)`
      đỏ). Test 3-5 có thể xanh sẵn — đúng, vì chúng chốt nhánh hiện.

- [ ] **Step 7: Cài trong `AssignmentSubmit.tsx`.**

  (a) Thêm `answerKeyUnderQuestions` vào khối import từ `@/lib/assignment-questions`.

  (b) **Chuyển** 4 dòng `now/due/overdue/closed` (hiện ở ~dòng 240-243, sau `readOnly`) lên **trước**
  hook đáp án và đổi sang `assignment?.` — hook không được đứng sau các `return` sớm (spec D-425 §8.2).
  Thay khối hook hiện tại (từ comment `// Reference answers under each question…` tới hết
  `const answerKeys = useAssignmentAnswerKey(…);`) bằng:

```tsx
  // Deadline state, computed BEFORE the early returns below because the answer-key
  // hook needs `closed` (a hook cannot follow a conditional return).
  const now = new Date();
  const due = assignment?.dueAt ? new Date(assignment.dueAt) : null;
  const overdue = due ? now > due : false;
  const closed = overdue && !assignment?.allowLate;

  // Reference answers under each question (D-427): only once the learner can no
  // longer change the work, so the key never feeds a resubmission. Only asks when
  // some question HAS a key. The hints route still decides what unlocks.
  const hasAnswerKeys = (assignment?.questions ?? []).some(questionHasAnswerKey);
  const answerKeyShown = answerKeyUnderQuestions({
    graded: submission?.status === "GRADED",
    closed,
    selfCheckOnly,
  });
  const answerKeyEnabled = !!submission && !editing && hasAnswerKeys && answerKeyShown;
  /** A key exists but is held back until grading — say so, or it looks forgotten. */
  const answerKeyPending = !!submission && !editing && hasAnswerKeys && !answerKeyShown;
  const answerKeys = useAssignmentAnswerKey(
    lessonId,
    answerKeyEnabled,
    submission?.submittedAt ?? null,
  );
```

  Rồi **xoá** 4 dòng cũ ở dưới (`const now = new Date();` … `const closed = overdue && !assignment.allowLate;`).
  Các chỗ dùng `due`, `overdue`, `closed` phía dưới giữ nguyên tên nên không phải sửa.

  (c) Truyền thêm prop cho `StatusCard` (chỗ `answerKeys={answerKeys}`):
  `answerKeyPending={answerKeyPending}`. Trong chữ ký `StatusCard` thêm `answerKeyPending,` vào phần
  destructure và `answerKeyPending: boolean;` vào kiểu props (cạnh `answerKeys: AnswerKeyMap;`).

  (d) Trong `StatusCard`, ngay **sau** `{assignment.questions.map(…)}` và **trước** khối
  `submission.orphanAnswers`, thêm:

```tsx
            {answerKeyPending ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 2 }}>
                {t("courses.assignment.answerKeyAfterGrading")}
              </Typography>
            ) : null}
```

  (e) i18n — trong khối `courses.assignment`, ngay sau `answerKeyNote`:
  - `vi.ts`: `answerKeyAfterGrading: "Đáp án tham khảo sẽ hiện dưới từng câu sau khi giáo viên chấm bài.",`
  - `en.ts`: `answerKeyAfterGrading: "The reference answers appear under each question once your teacher grades this work.",`

- [ ] **Step 8:** `npx vitest run src/app/courses/components/AssignmentSubmit src/lib/assignment-questions`
      — Expected: PASS hết (kể cả `AssignmentSubmit.branches.test.tsx`). `npm run test:i18n` — PASS.
- [ ] **Step 9: Đột biến chứng minh test đỏ được.** Commit Task 2 TRƯỚC (Step 11) rồi mới đột biến, để
      khôi phục bằng `git checkout -- <file>`. Mỗi đột biến: sửa → chạy lệnh Step 8 → ghi kết quả →
      `git checkout -- <file>`.
      (a) `AssignmentSubmit.tsx`: đổi `const answerKeyShown = answerKeyUnderQuestions({…})` thành
      `const answerKeyShown = true;` ⇒ test D-427 số 1 và 2 phải ĐỎ.
      (b) `assignment-questions.ts`: đổi thân hàm thành `return opts.graded || opts.closed;` ⇒ dòng
      `selfCheckOnly: true` của bảng lib và test "R1" phải ĐỎ.
      Ghi chú cho báo cáo (đừng thêm assert giả): bỏ `!editing` khỏi `answerKeyEnabled` **không** đỏ
      được và **vô hại** — `StatusCard` vốn ẩn khi `editing` (`{submission && !editing ? <StatusCard`),
      còn hook không tải lại vì `enabled`/`reloadKey` không đổi. Giữ `!editing` chỉ để ý đồ rõ ràng.
      Cuối cùng chạy lại Step 8: xanh.
- [ ] **Step 10: Tự soi đủ vai.**
      - student lớp MANAGED: ẩn tới khi chấm/đóng (test 1-4).
      - học viên tự do: hiện ngay (test 5).
      - teacher-owner / co-teacher ACCEPTED / admin xem player: `readOnly`, không có submission ⇒
        `answerKeyEnabled` và `answerKeyPending` đều `false` (không đổi so với trước).
      - owner **mô phỏng** (`simulate`, D-349): submission dựng cục bộ trạng thái `SUBMITTED`,
        `selfCheckOnly` do server trả cho owner (đọc `src/app/api/lessons/[id]/submissions/route.ts` để
        biết giá trị thật — **đừng đoán**) ⇒ owner thấy đúng cái học sinh cùng loại thấy. Ghi kết quả đọc
        vào báo cáo.
      - Rủi ro đã biết, không sửa: tab "Gợi ý" ở rail vẫn hiện đáp án sau khi nộp (owner chấp nhận).
- [ ] **Step 11: Commit** (làm NGAY sau Step 8, trước khi đột biến ở Step 9; sửa thêm sau Step 10 thì
      commit bổ sung). Prettier đúng 5 file đã sửa; `git add` chúng;
      `git commit -m "feat(assignment): dap an duoi tung cau chi hien khi het sua duoc bai (D-427)"`

---

### Task 3: Bài có rubric cũ + thêm câu hỏi ⇒ không gửi rubric (lỗi có sẵn)

Hiện tại: client chỉ so rubric với `cfg.maxPoints` (`AssignmentConfigPanel.tsx`, `save()` đầu hàm) rồi
gửi `...cfg` — có cả `rubric` lẫn `questions` ⇒ route PUT trả 400
`"An assignment cannot have both questions and a rubric"` (`src/app/api/lessons/[id]/assignment/route.ts:73-75`),
hiện nguyên câu tiếng Anh trong banner. Panel đã nói với giáo viên rằng bài có câu hỏi "không dùng
thang tiêu chí" (`teach.assignment.rubricHiddenByQuestions`) ⇒ bỏ rubric khỏi payload là đúng lời đã hứa.

**Files:**
- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx` (`save()`)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx`

- [ ] **Step 1: Test đỏ.** Thêm vào `describe("Layout and auto-sum maxPoints (D-425)")`:

```tsx
    it("bài có rubric cũ, thêm câu hỏi rồi Lưu ⇒ payload rubric: null (server cấm có cả hai)", async () => {
      let put: Record<string, unknown> | null = null;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          if (init?.method === "PUT") {
            put = JSON.parse(String(init.body));
            return { ok: true, json: async () => ({ success: true, data: { ...put } }) };
          }
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                maxPoints: 100,
                dueAt: null,
                allowLate: true,
                submissionTypes: ["TEXT"],
                maxFileSizeMB: 10,
                maxFiles: 3,
                rubric: { criteria: [{ title: "Nội dung", maxPoints: 100 }] },
                questions: null,
              },
            }),
          };
        }),
      );
      const u = userEvent.setup();
      renderPanel();
      await screen.findByText("Assignment settings");
      await addQuestion(u, 15);
      await u.click(screen.getByRole("button", { name: "Save settings" }));
      await waitFor(() => expect(put).not.toBeNull());
      expect(put!.rubric).toBeNull();
      expect(put!.maxPoints).toBe(15);
    });
```

- [ ] **Step 2:** `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx -t "rubric cũ"` —
      Expected: FAIL (`put.rubric` là object).
- [ ] **Step 3: Sửa `save()`.**
  - Dòng kiểm rubric đầu hàm: `if (cfg.rubric && !rubricValid) {` → `if (!hasQuestions && cfg.rubric && !rubricValid) {`
  - Trong body PUT, ngay sau `maxPoints: effectiveMaxPoints,` thêm:

```tsx
          // A question-graded assignment has no rubric — the route rejects both
          // together, and the panel already told the teacher the rubric is unused.
          rubric: hasQuestions ? null : cfg.rubric,
```

- [ ] **Step 4:** Chạy lại Step 2 rồi cả file — PASS hết (các test rubric cũ không câu hỏi vẫn xanh).
- [ ] **Step 5: Tự soi.** Hệ quả cố ý: sau khi Lưu, rubric cũ **bị xoá** trên server; xoá hết câu hỏi
      sau đó sẽ không lấy lại rubric. Bật lại rubric là thao tác tay. Xoá rubric không bao giờ bị gate
      (CLAUDE.md: đường disable/clear không kiểm) ⇒ co-teacher lệch tier vẫn lưu được. Ghi rủi ro này
      vào báo cáo cuối.
- [ ] **Step 6: Commit.** `git commit -m "fix(teach): bai co cau hoi khong gui rubric cu, het 400 tieng Anh"`

---

### Task 4: Panel không hiện form mặc định (100 điểm) khi đang tải (lỗi có sẵn)

`AssignmentConfigPanel` render form với `DEFAULT_CONFIG` trong lúc chờ GET. Review đo được: lần đo đầu
bắt nhầm "Điểm tối đa 100" của form mặc định. Giáo viên gõ vào lúc đó thì bị ghi đè khi GET về.

**Files:**
- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx` (thêm `CircularProgress` vào import
  `@mui/material`; early-return ngay trước `return (` cuối component — **sau mọi hook**)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx`

- [ ] **Step 1: Test đỏ.** Thêm ở cấp `describe("AssignmentConfigPanel")`:

```tsx
  it("đang tải ⇒ chỉ có vòng xoay, không có form mặc định", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    renderPanel();
    expect(screen.getByRole("progressbar", { name: "Loading…" })).toBeInTheDocument();
    expect(screen.queryByText("Max points")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
  });
```

- [ ] **Step 2:** `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx -t "đang tải"` —
      Expected: FAIL (không có progressbar).
- [ ] **Step 3: Sửa.** Ngay trước `return (` cuối `AssignmentConfigPanel` (sau `moveQuestion`):

```tsx
  // Never show DEFAULT_CONFIG as if it were the saved one: it read "100 points"
  // until the GET landed, and anything typed meanwhile was overwritten.
  if (loading) {
    return (
      <Paper
        variant="outlined"
        sx={{
          p: { xs: 2, md: 3 },
          borderRadius: `${tokens.radius.lg}px`,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <CircularProgress size={28} aria-label={t("common.loading")} />
      </Paper>
    );
  }
```

- [ ] **Step 4:** `npx vitest run src/app/teach/components/AssignmentConfigPanel` — PASS hết. Test cũ
      dùng `await screen.findByText("Assignment settings")` nên tự chờ qua lúc tải. Test nào đỏ vì gọi
      `getBy…` ngay sau `renderPanel()` ⇒ đổi sang `await screen.findBy…` cho **mốc chờ**, không đổi ý
      của assertion; liệt kê từng test đã đổi trong báo cáo.
- [ ] **Step 5: Tự soi.** GET lỗi ⇒ `finally` vẫn `setLoading(false)` ⇒ form + banner lỗi hiện như cũ.
      `onDirtyChange` không đổi (`dirty` đã là `false` khi `loading`). Hook nằm trên early-return.
- [ ] **Step 6: Commit.** `git commit -m "fix(teach): panel bai tap hien vong xoay khi dang tai, khong hien form mac dinh"`

---

### Task 5: Ba sửa nhỏ — `aria-controls` gợi ý, hướng icon Lên/Xuống, chữ "Nộp trễ"

**Files:**
- Modify: `src/app/courses/components/AssignmentQuestionField.tsx:167-190`
- Test: `src/app/courses/components/AssignmentQuestionField.test.tsx`
- Modify: `src/app/teach/components/AssignmentQuestionEditor.tsx:83-98`
- Test: `src/app/teach/components/AssignmentQuestionEditor.test.tsx`
- Modify: `src/i18n/messages/vi.ts:2541` (`teach.assignment.lateTitle`)

- [ ] **Step 1: Test đỏ — gợi ý.** Thêm vào `AssignmentQuestionField.test.tsx` (cạnh test T-18, dùng
      lại `choiceQ` có `hint: "Nghĩ tới nhịp tim."`):

```tsx
  it("nút gợi ý trỏ aria-controls vào vùng gợi ý khi đang mở", () => {
    renderWithProviders(
      <AssignmentQuestionField question={choiceQ} index={0} value={undefined} onChange={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByRole("button", { name: "Show hint" })).not.toHaveAttribute("aria-controls");
    fireEvent.click(screen.getByRole("button", { name: "Show hint" }));
    const id = screen.getByRole("button", { name: "Hide hint" }).getAttribute("aria-controls");
    expect(id).toBe("assignment-q0-hint-body");
    expect(document.getElementById(id!)).toHaveTextContent("Nghĩ tới nhịp tim.");
  });
```

- [ ] **Step 2: Test đỏ — icon.** Thêm vào `AssignmentQuestionEditor.test.tsx`:

```tsx
  it("icon Lên chỉ lên, icon Xuống chỉ xuống (ChevronIcon gốc chỉ xuống)", () => {
    setup();
    const up = screen.getByRole("button", { name: "Move up" }).querySelector("svg")!;
    const down = screen.getByRole("button", { name: "Move down" }).querySelector("svg")!;
    expect(getComputedStyle(up).transform).toBe("rotate(180deg)");
    expect(["", "none"]).toContain(getComputedStyle(down).transform);
  });
```

- [ ] **Step 3:** `npx vitest run src/app/courses/components/AssignmentQuestionField.test.tsx src/app/teach/components/AssignmentQuestionEditor.test.tsx -t "aria-controls|icon Lên"`
      — Expected: FAIL cả hai (icon đang `rotate(90deg)`). Nếu `getComputedStyle(up).transform` trả
      `""` ở bước ĐỎ ⇒ `sx` không nằm trên `<svg>`: đọc `src/components/icons/IconBase.tsx` để biết phần
      tử nhận `sx`, rồi trỏ `querySelector` vào đúng phần tử đó.
- [ ] **Step 4: Sửa gợi ý** (`AssignmentQuestionField.tsx`): thêm cạnh `headingId`:
      `const hintId = \`assignment-q${index}-hint-body\`;` (không dùng `assignment-q${index}-hint` — id đó
      là ô Gợi ý ở màn soạn). Trên `ModernButton` gợi ý thêm
      `aria-controls={hintOpen ? hintId : undefined}` (Collapse dùng `unmountOnExit` nên khi đóng phần tử
      không tồn tại — không trỏ vào id không có). Trên `Typography` bên trong `Collapse` thêm `id={hintId}`.
- [ ] **Step 5: Sửa icon** (`AssignmentQuestionEditor.tsx`): nút "Move up" →
      `<ChevronIcon size={18} sx={{ transform: "rotate(180deg)" }} />`; nút "Move down" →
      `<ChevronIcon size={18} />` (bỏ `sx`). `ChevronIcon` vẽ `m6 9 6 6 6-6` = chữ V chỉ xuống; cùng cách
      dùng `rotate(180deg)` có ở `SubmissionsManager.tsx:450`.
- [ ] **Step 6: Sửa chữ** `vi.ts` dòng 2541: `lateTitle: "Nộp trễ",`. `en.ts` giữ `"Late work"`.
      `lateAccept` giữ nguyên ("Chấp nhận bài nộp sau hạn") — owner chỉ chốt nhãn cột.
- [ ] **Step 7:** Chạy lại lệnh Step 3 — PASS. Rồi
      `npx vitest run src/app/courses/components/AssignmentQuestionField src/app/teach/components/AssignmentQuestionEditor src/app/teach/components/AssignmentConfigPanel`
      và `npm run test:i18n` — PASS.
- [ ] **Step 8: Commit.** `git commit -m "fix(assignment): aria-controls goi y, icon len/xuong dung huong, nhan 'Nop tre'"`

---

### Task 6: Cổng toàn nhánh, đo trình duyệt, Decision Log D-427, spec, memory

- [ ] **Step 1: Cổng.** Chạy, chép **dòng kết quả thật** vào báo cáo:
      `npm run lint` · `npm run typecheck` · `npm run test:i18n` · `npm run test:input-labels` ·
      `npm run test:new-files` · `npm run test:layout-guard` (phải báo **không** chạm file chịu lực) ·
      `npx vitest run` (toàn bộ — bài học review trước: chạy cả bộ, không chỉ file của nhánh) ·
      `npm run build`.
- [ ] **Step 2: Đo trình duyệt thật.** Script có sẵn (gitignored, chỉ trên máy owner):
      `design-review.local/d426.spec.ts` + `d426.config.ts`. Nó tự dựng khoá PRIVATE tạm, đo, rồi
      `DELETE` khoá trong `finally`. Trước khi chạy, sửa `measureEditor` trong script: thêm vào object trả
      về `totalBox: r(document.querySelector('[data-testid="assignment-total-points-box"]')),`.
      Chạy: `npm run dev` (nền, chờ `curl /login` = 200), rồi
      `npx playwright test --config design-review.local/d426.config.ts`, rồi đọc
      `design-review.local/d426-report.json`. **Đạt khi:**
      - `editor.legacy`: `maxPointsBox.top == pickerTrigger.top` và `|maxPointsBox.height − pickerTrigger.height| ≤ 1`, cả hai ≈ 40.
      - `editor.withQuestions`: `totalBox.height` = 40, `pickerTrigger.height` = 40, `labels.total.top == labels.due.top == labels.late.top`.
      - `afterSubmit.keyBoxes` = 1 (tài khoản `STUDENT_*` là học viên tự do ⇒ R1 cho hiện).
      - `sticky.mid.barBottom == sticky.mid.scBottom` (không hồi quy).
      - `cleanup` = 200.
      Xong: dừng dev server, giải phóng cổng 3000 (`Get-NetTCPConnection -LocalPort 3000` → `Stop-Process`),
      `git checkout -- AGENTS.md`.
- [ ] **Step 3: Spec D-425.** Trong `docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md`:
      §2 mục 2 thêm câu "**Sửa bởi D-427:** chỉ hiện khi học sinh hết sửa được bài (đã chấm / đã đóng);
      học viên tự do thấy ngay; khi ẩn có dòng báo `answerKeyAfterGrading`."; §6.3 cập nhật công thức
      `enabled`; §7 sửa `teach.assignment.lateTitle` vi thành "Nộp trễ" (đã đúng) và thêm hàng
      `courses.assignment.answerKeyAfterGrading`.
- [ ] **Step 4: Decision Log.** Append vào cuối `DECISIONS[]` của `docs/changelogs.html` bằng `Edit`
      đuôi `];` (không đọc cả file; khớp định dạng entry D-426 ngay trên — key không có ngoặc kép):

```js
    {
      id: "D-427",
      date: "2026-10-14",
      reverses: true,
      decision:
        "**Sửa finding review D-426 + đáp án dưới câu chỉ hiện khi hết sửa được bài.** Lưới màn soạn Bài tập: Tổng điểm là hộp chỉ-đọc 40px \"N điểm\", ô Điểm tối đa và Hạn nộp `size=\"small\"` (40px) — sửa đúng lỗi #4 owner báo mà D-426 bỏ sót. Đảo một phần quyết định 2 của D-425: khung đáp án dưới từng câu chỉ hiện khi bài đã chấm hoặc đã đóng; học viên tự do (`selfCheckOnly`) thấy ngay; khi ẩn có dòng báo. Gộp 3 lỗi có sẵn: icon Lên/Xuống, panel hiện form mặc định khi đang tải, rubric cũ + câu hỏi ⇒ 400.",
      notes:
        "<ĐIỀN: số đo thật từ d426-report.json (chiều cao/top các ô, keyBoxes, sticky) + dòng kết quả các cổng Task 6 Step 1>. Hàm thuần `answerKeyUnderQuestions` (`src/lib/assignment-questions.ts`) chỉ là luật HIỂN THỊ; `hintsUnlocked` và route `/hints` không đổi ⇒ tab Gợi ý ở rail vẫn hiện đáp án sau khi nộp (owner chấp nhận). Lưu bài có câu hỏi giờ gửi `rubric: null` ⇒ rubric cũ bị xoá trên server. Cố ý KHÔNG sửa: comment cũ `LessonPane.tsx:1047-1048` (file chịu lực layout).",
      tags: ["Assignment", "Learner", "Teacher", "Layout"],
    },
```

      Thay `<ĐIỀN: …>` bằng số thật — **cấm** commit chuỗi giữ chỗ. Sau khi sửa, kiểm mảng còn parse
      được: `node -e "const s=require('fs').readFileSync('docs/changelogs.html','utf8');const m=s.match(/const DECISIONS = (\[[\s\S]*?\n  \]);/);eval(m[1]);console.log('ok')"`
      (nếu regex không khớp, mở ~30 dòng cuối file xem tên biến thật rồi chỉnh — memory D-395: append
      xong PHẢI eval lại mảng).
- [ ] **Step 5: Memory (ngoài repo).** Cập nhật
      `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\assignment-layout-redesign-d425.md`
      (trạng thái: fix đã làm, nhánh, D-427, còn chờ tag) và dòng tương ứng trong `MEMORY.md`. Không ghi
      được ⇒ in nội dung lẽ ra phải ghi trong tin nhắn cuối.
- [ ] **Step 6: Commit docs.** `git add docs/changelogs.html docs/superpowers/specs/2026-10-14-assignment-layout-redesign.md docs/superpowers/plans/2026-10-14-assignment-layout-review-fixes.md`,
      `git commit -m "docs: D-427 — sua finding review layout Bai tap"`.
- [ ] **Step 7: Bàn giao review.** Báo owner: `git log --oneline master..HEAD`, bảng cổng + số đo, kết quả
      đột biến Task 2 Step 9, rủi ro còn mở (rail vẫn lộ đáp án; rubric cũ bị xoá khi lưu bài có câu hỏi;
      comment `LessonPane` chưa sửa). Owner chuyển `/model opus` để review 4 vai trước khi merge và đánh tag.
