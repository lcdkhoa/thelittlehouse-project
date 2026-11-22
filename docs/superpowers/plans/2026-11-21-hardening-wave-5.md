# Gia cố đợt 5 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Trong repo này người thực thi là OrcaRouter/agy theo `docs/agent-handbook/CONTROLLER.md`; controller chạy lệnh, đột biến và review.

**Goal:** Đóng H1, H2, H3, H4, H6, R-03, R-04 và vá tạm hai lối khai thác của chế độ khách, đúng spec.

**Architecture:** Sửa tại chỗ từng route/hook hiện có. Thêm một endpoint plugin Better Auth cho QR (H1)
và một cron dọn tài khoản chưa xác minh (H4). Không migration. Mỗi task một commit, test viết trước.

**Tech Stack:** Next.js 16 route handlers, Better Auth 1.7.14 (plugin API `createAuthEndpoint`), Prisma 7,
zod, vitest, MUI 9.

**Spec:** `docs/superpowers/specs/2026-11-21-hardening-wave-5-design.md` — người làm đọc spec trước;
plan dẫn theo mục `§3.x` của spec.

## Global Constraints

- Skill phải nạp/dán theo task: `rbac` (mọi route), `auth` (T9–T15), `database` (T5, T6, T8, T14),
  `learning-platform` (T5–T8), `component-reuse` (UI ở T8, T9, T11), `legal-compliance` (T1, T9–T13).
- Route: `runtime = "nodejs"`, `dynamic = "force-dynamic"`; thứ tự params → guard → zod → entitlement → DB;
  thân bọc `try/catch` → `handleApiError(err, "<METHOD> <path>", req)`.
- Không migration, không `db:migrate:deploy`, không seed, không đọc `.env*`, không `npm run format`,
  không `next dev`, không merge/push/tag.
- Mọi chữ người dùng thấy: i18n `vi.ts` + `en.ts` cùng lúc. Lỗi form 3 tầng (D-317): lỗi một ô ⇒
  `field` trong envelope.
- Phiên đọc/xoá qua `internalAdapter` (production dùng Redis `secondaryStorage`), không `prisma.session`.
- Test theo hành vi đủ vai (D-213): student / teacher-owner / co-teacher ACCEPTED / admin / khách khi có.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, không trailer `Co-Authored-By`, `git commit -F <file>`.
- Prettier chỉ trên file đã sửa: `npx prettier --write <files>`.

## Review Focus

1. **Duyệt/đòi phiên QR đồng thời:** hai request đòi phiên cùng lúc cho một `requestId` APPROVED ⇒ đúng
   một phiên được tạo, request kia 400. Test ở T15.
2. **Người dùng OAuth cũ đã có `termsAcceptedAt` nhưng `roleChosenAt` null** (tạo trước deploy, đang
   giữa cổng) ⇒ cổng vai trò KHÔNG hiện ô đồng ý, API không đòi `acceptTerms`. Test ở T11.
3. **Email khác hoa/thường khi thêm vào lớp** (`An@X.com` vs `an@x.com` đã ghi danh) ⇒ vẫn nhận ra là
   đã ghi danh, không biến thành lời mời trùng. Test ở T8.
4. **Bài không bị ép** (`completionEnforced = false`, hoặc VIDEO không có quiz checkpoint) ⇒ đánh dấu
   hoàn thành vẫn 200. Test ở T5 (phản mục tiêu số 1 của spec).
5. **Co-teacher ACCEPTED nộp quiz** ⇒ giữ đúng hành vi hiện tại của nhánh không lưu (không lộ khoá đáp án
   nếu không phải chủ/admin xem thử). Test ở T7.

---

### Task 1: R-03 — Gỡ Google Analytics 4 (§3.7)

**Files:**

- Delete: `src/components/Analytic/` (gồm `index.tsx`, `utils.ts`, `types.ts`, `index.test.tsx`, `utils.test.ts`, `utils.test.tsx`)
- Modify: `src/app/layout.tsx` (import dòng ~15, `<Suspense><Analytic/></Suspense>` dòng ~161-163)
- Modify: `src/lib/env-build-time.ts:27-28` (bỏ `NEXT_PUBLIC_GA_MEASUREMENT_ID`) + test của nó nếu có nhắc biến này
- Modify: `package.json`, `package-lock.json` qua `npm uninstall react-ga4`
- Modify: `.env.sample:22-25`, `docs/ENV_SETUP.md:28-35`, `README.md` (dòng nhắc GA), `docs/enrollment.md` (câu `trackCourseEnroll`)

- [ ] **Step 1:** `grep -rn "react-ga4\|Analytic\|GA_MEASUREMENT" src scripts` — ghi danh sách; mọi kết quả ngoài các file trên ⇒ dừng, báo controller.
- [ ] **Step 2:** Xoá thư mục, sửa layout + env-build-time, `npm uninstall react-ga4`, sửa docs.
- [ ] **Step 3:** Chạy `npx tsc --noEmit` và `npx vitest run src/app/layout.test.tsx src/lib/env-build-time.test.ts` — Expected: PASS, không còn import gãy.
- [ ] **Step 4:** `grep -rn "react-ga4\|GA_MEASUREMENT" . --include=*.ts --include=*.tsx --include=*.json --exclude-dir=node_modules` — Expected: rỗng (trừ `docs/changelogs.html`).
- [ ] **Step 5:** Commit `fix(legal): gỡ Google Analytics 4 — R-03`.

### Task 2: H6 — `sectionId` phải cùng module (§3.6.1)

**Files:**

- Create: `src/lib/section-belongs.ts` + `src/lib/section-belongs.test.ts`
- Modify: `src/app/api/modules/[id]/lessons/route.ts:45-47`, `src/app/api/lessons/[id]/route.ts:117`
- Test: hai `route.test.ts` cạnh hai route trên

**Interfaces:**

- Produces: `assertSectionInModule(sectionId: string | null | undefined, moduleId: string): Promise<void>` — null/undefined ⇒ qua; section không tồn tại hoặc `moduleId` khác ⇒ ném `DomainError("errors.lesson.sectionNotInModule", 400, { field: "sectionId" })` (dùng đúng chữ ký `DomainError` hiện có trong repo).

- [ ] **Step 1: Test** `section-belongs.test.ts`: `"null sectionId passes"`, `"section of same module passes"`, `"section of another module throws sectionNotInModule"`, `"missing section throws"`.
- [ ] **Step 2: Test route**: POST lessons với `sectionId` của module khác ⇒ 400, `field === "sectionId"`, không có `lesson.create`; PATCH lesson đổi `sectionId` sang section của khoá khác ⇒ 400, row không đổi. Chạy — FAIL.
- [ ] **Step 3:** Viết helper; gọi ở hai route sau guard, trước ghi DB (PATCH: chỉ khi body có `sectionId`). Khuôn tham khảo `src/lib/class-schedule-write.ts:106-113`. i18n key `errors.lesson.sectionNotInModule` vi + en.
- [ ] **Step 4:** `npx vitest run src/lib/section-belongs.test.ts src/app/api/modules src/app/api/lessons/[id]/route.test.ts` — PASS.
- [ ] **Step 5:** Commit `fix(security): sectionId phải thuộc cùng module — H6`.

### Task 3: H6 — `sortOrder` (§3.6.2)

**Files:**

- Modify: `src/lib/validation.ts` (`courseCreateShape.sortOrder` ~155; module/section/lesson `sortOrder` ~426, 451, 466)
- Modify: `src/app/api/courses/route.ts:65`, `src/app/api/courses/[id]/route.ts:104,174`
- Test: `src/lib/validation.test.ts`, `src/app/api/courses/route.test.ts`, `src/app/api/courses/[id]/route.test.ts`

- [ ] **Step 1: Test:** schema module/section/lesson từ chối `-1` và `10000`, nhận `0` và `9999`. Route: teacher POST/PATCH khoá kèm `sortOrder: -2147483648` ⇒ 200 và giá trị lưu **không** phải số đó (không có trong `data` gửi Prisma); co-teacher PATCH ⇒ giữ nguyên; admin PATCH `sortOrder: 5` ⇒ lưu 5. Chạy — FAIL.
- [ ] **Step 2:** Kẹp `.min(0).max(9999)` cho module/section/lesson. Course: giữ trong schema, nhưng route xoá `sortOrder` khỏi data khi người gọi không phải admin (đọc role từ context guard đã có).
- [ ] **Step 3:** Chạy lại 3 file test — PASS.
- [ ] **Step 4:** Commit `fix(security): sortOrder khoá chỉ admin, thứ tự nội bộ kẹp 0–9999 — H6`.

### Task 4: H6 — Upload bài nộp đủ guard (§3.6.3)

**Files:**

- Modify: `src/app/api/lessons/[id]/submissions/upload/route.ts:36-60`
- Modify: `src/app/api/lessons/[id]/submissions/route.ts:191-193` (xoá comment "NỢ CÓ Ý THỨC")
- Test: `src/app/api/lessons/[id]/submissions/upload/route.test.ts`

- [ ] **Step 1: Test** (mỗi vai một case, assert không gọi presign/R2): teacher-owner ⇒ 403; co-teacher ⇒ 403; teacher khoá khác ⇒ 403; student chưa ghi danh ⇒ 403; student đã ghi danh nhưng không thuộc lớp MANAGED khi route nộp bài đòi ⇒ cùng mã như route nộp bài; student hợp lệ ⇒ 200; admin ⇒ theo đúng hành vi của route nộp bài (đọc `submissions/route.ts:166,194-197,259` và copy kỳ vọng). Thêm: vượt rate limit ⇒ 429.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Áp cùng chuỗi guard với `submissions/route.ts` (`assertLearner`, enrollment, `hasManagedMembership`) + `enforceRateLimit(user.id, { name: "submission-upload", limit: 20, windowSec: 60 })`.
- [ ] **Step 4:** Chạy — PASS.
- [ ] **Step 5:** Commit `fix(security): upload bài nộp kiểm người học + ghi danh + rate limit — H6`.

### Task 5: H2 — `/progress` kiểm `completionRule` (§3.2)

**Files:**

- Modify: `src/app/api/lessons/[id]/progress/route.ts:30-44`
- Modify: `src/lib/validation.ts` (`lessonProgressSchema`: bỏ `score` hoặc route bỏ qua — chọn bỏ khỏi schema nếu không client nào gửi; grep xác nhận)
- Test: `src/app/api/lessons/[id]/progress/route.test.ts`

**Interfaces:**

- Consumes: `getLessonGate(id, user)` trả `type`, `completionRule`, `completionEnforced` (cần thêm `completionEnforced` vào select nếu gate chưa trả — `src/lib/course-access.ts:344-474`).

- [ ] **Step 1: Test** (student đã ghi danh, POST `{status:"COMPLETED"}`):
  - `"ASSIGNMENT without submission ⇒ 400 errors.progress.submitRequired, no COMPLETED row, checkAndIssueCert not reached"`
  - `"ASSIGNMENT with submission ⇒ 200"`
  - `"VIDEO with required checkpoint quiz and score below passingScore ⇒ 400 errors.progress.quizRequired"`
  - `"VIDEO with required quiz and LessonProgress.score >= passingScore ⇒ 200"`
  - `"VIDEO without quiz ⇒ 200"`, `"VIDEO with non-required quiz ⇒ 200"`
  - `"AUDIO with required quiz below passing ⇒ 400"`
  - `"completionEnforced=false ASSIGNMENT without submission ⇒ 200"`
  - `"READING MANUAL ⇒ 200"`
  - `"client score is ignored: body {status, score: 100} on READING ⇒ stored score unchanged"`
  - `"QUIZ COMPLETED still 400"` (giữ)
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Hiện thực trong route; comment tại chỗ: WATCH_END/MIN_TIME/SCROLL_END cố ý tin client (spec §3.2). Hai i18n key vi + en.
- [ ] **Step 4:** Chạy — PASS. Chạy thêm `npx vitest run src/app/courses/components/LessonPane` — PASS.
- [ ] **Step 5:** Commit `fix(security): /progress kiểm completionRule, bỏ score từ client — H2`.

### Task 6: Vá tạm `guest-progress` (§3.9.1)

**Files:**

- Modify: `src/lib/guest-progress-claim.ts:41-61`, `src/app/api/courses/[id]/guest-progress/route.ts:96-115`
- Test: `src/lib/guest-progress-claim.test.ts`, `src/app/api/courses/[id]/guest-progress/route.test.ts`

**Interfaces:**

- Produces: `isClaimableLesson(l: { type: string; completionRule: string; completionEnforced: boolean; quizRequired: boolean }): boolean` trong `guest-progress-claim.ts` — true khi `!completionEnforced`, hoặc rule ∈ {MANUAL, WATCH_END, MIN_TIME, SCROLL_END} và không phải (VIDEO|AUDIO có `quizRequired`); QUIZ và ASSIGNMENT luôn false khi enforced.

- [ ] **Step 1: Test:** claim với `completedLessonIds` gồm READING, QUIZ, ASSIGNMENT, VIDEO-có-quiz-bắt-buộc + `quizScores` ⇒ chỉ READING được `createMany`; không dòng nào có `score` khác null; body vẫn 200. Bảng test cho `isClaimableLesson`.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Lọc trước `createMany`; bỏ đọc `quizScores` (schema có thể giữ field để client cũ không 400, nhưng không dùng).
- [ ] **Step 4:** Chạy — PASS; chạy `src/app/courses/components/ShareClaimGate.test.tsx` — PASS.
- [ ] **Step 5:** Commit `fix(security): guest-progress chỉ chuyển bài không bị ép, bỏ điểm client — vá tạm`.

### Task 7: Vá tạm nộp quiz không lưu (§3.9.2)

**Files:**

- Create: `src/lib/quiz-public-result.ts` + `.test.ts`
- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts:225-236`
- Modify (nếu UI gãy khi thiếu khoá): component hiển thị kết quả khách trong `src/app/courses/components/QuizRunner.tsx`
- Test: `src/app/api/lessons/[id]/quiz/submit/route.test.ts`

**Interfaces:**

- Produces: `toPublicResults(results: GradeResult[]): Array<{ questionId: string; correct: boolean }>` (dùng type kết quả `gradeQuestion` hiện có trong `src/lib/quiz-grade.ts`).

- [ ] **Step 1: Test** `quiz-public-result.test.ts`: kết quả chứa đủ mọi loại câu (choice, fill-blank, matching, chart, classification, ordering, group có children, explanation) ⇒ output chỉ có `questionId` + `correct`; hàm `deepKeys(obj)` duyệt đệ quy assert không có key nào trong `["correctOptionIds","correctBlanks","correctPairs","correctChart","correctClassification","correctOrdering","explanation","children"]`.
- [ ] **Step 2: Test route:** khách `?share=` ⇒ JSON (duyệt đệ quy toàn bộ body) không chứa các key trên, có `score/passed/passingScore/earned/totalPoints/durationSeconds`; owner `preview=1` ⇒ vẫn có `correctOptionIds`; admin `preview=1` ⇒ vẫn có; co-teacher ACCEPTED (Review Focus 5) ⇒ ghim hành vi hiện tại của vai này (đọc code để biết nó rơi nhánh nào) và assert không có khoá nếu không phải owner/admin preview; người đăng nhập không ghi danh có token ⇒ không có khoá.
- [ ] **Step 3:** Chạy — FAIL.
- [ ] **Step 4:** Trong nhánh `preview0`: `const isPreview = searchParams.preview === "1" && gate.isOwnerOrAdmin`; `results: isPreview ? results : toPublicResults(results)`.
- [ ] **Step 5:** Chạy route test + `npx vitest run src/app/courses/components/QuizRunner` — PASS (sửa UI khách nếu nó đọc khoá đáp án: chỉ hiện đúng/sai).
- [ ] **Step 6:** Commit `fix(security): khách nộp quiz không nhận khoá đáp án — vá tạm H5`.

### Task 8: H3 — Thêm email vào lớp: chưa ghi danh ⇒ lời mời (§3.3)

**Files:**

- Modify: `src/app/api/classes/[id]/members/route.ts` (nhánh email 40-62, invite 133-176, response 209)
- Modify: `src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx` (đọc phản hồi mới)
- Modify: `src/i18n/messages/en.ts:~3777` + key vi tương ứng (câu "Existing student accounts are admitted immediately")
- Test: `src/app/api/classes/[id]/members/route.test.ts`, `AdmitByEmailField.test.tsx`

**Interfaces:**

- Response nhánh email: `{ admitted: number; invited: string[]; skipped: number; rejected: Array<{ email: string; reason: "IN_OTHER_CLASS"; classTitle: string | null }> }`. Nhánh `userIds`: giữ nguyên hình dạng hiện tại. Request trộn cả hai: hai phần giữ đúng hình dạng của mình — người làm chọn cách gộp và ghi vào comment đầu route; `OpenLearnersPanel`/`TransferClassDialog` không được gãy (chạy test của chúng).

- [ ] **Step 1: Test route** (owner, co-teacher ACCEPTED, admin — mỗi vai ít nhất case chính):
  - email học sinh có tài khoản chưa ghi danh ⇒ không `enrollment.create*`, có `ClassInvite` PENDING, có notification mời;
  - email đã ghi danh khoá ⇒ vào lớp (`admitted: 1`);
  - email đã ghi danh khác hoa/thường (Review Focus 3) ⇒ vẫn vào lớp;
  - đã ghi danh nhưng ở lớp khác ⇒ `rejected[IN_OTHER_CLASS]` có `classTitle`;
  - **so sánh ba phản hồi**: email không tài khoản / học sinh chưa ghi danh / tài khoản giáo viên ⇒ `status` bằng nhau và `JSON.stringify(body)` bằng nhau sau khi thay email bằng placeholder;
  - hết ghế + email lạ, hết ghế + học sinh chưa ghi danh ⇒ cùng 200;
  - hết ghế + email đã ghi danh ⇒ 403 FEATURE_LOCKED, không tạo lời mời nào;
  - rate limit ⇒ 429.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Hiện thực: tra `Enrollment` theo email (so sánh không phân biệt hoa thường như cách app lưu email); đã ghi danh ⇒ vào nhóm admit (giữ luật F1); còn lại ⇒ nhóm mời. Kiểm ghế trước mọi lần ghi. `enforceRateLimit(user.id, { name: "class-members", limit: 30, windowSec: 60 })`. Bỏ `userId` khỏi phản hồi nhánh email.
- [ ] **Step 4:** Sửa `AdmitByEmailField` hiển thị: "Đã thêm N", "Đã gửi lời mời tới M email" (key mới vi+en), giữ khối chuyển lớp IN_OTHER_CLASS. Test component: hiển thị đúng số đếm từ phản hồi mới; khối chuyển lớp vẫn hiện.
- [ ] **Step 5:** Chạy route test, `AdmitByEmailField.test.tsx`, `OpenLearnersPanel`, `TransferClassDialog`, `src/lib/class-lifecycle.admit.test.ts` — PASS.
- [ ] **Step 6:** Commit `fix(security): thêm email vào lớp — chưa ghi danh thành lời mời, phản hồi đồng nhất — H3`.

### Task 9: R-04 — Magic link không tạo tài khoản (§3.5.1)

**Files:**

- Modify: `src/lib/auth-server.ts:524-530` (`magicLink({ disableSignUp: true, … })`)
- Modify: `src/components/Auth/LoginForm.tsx:77` (truyền `errorCallbackURL` về `/login`), trang `/login` đọc `?error=new_user_signup_disabled`
- Test: `src/lib/auth-server.test.ts`, `src/components/Auth/LoginForm.test.tsx`

- [ ] **Step 1: Test:** cấu hình plugin có `disableSignUp: true`; `LoginForm` gọi `signIn.magicLink` với `errorCallbackURL` bắt đầu bằng `/login`; `/login?error=new_user_signup_disabled` hiện `ModernAlert` info với chữ `auth.magic.noAccount` + link `/signup`. Chạy — FAIL.
- [ ] **Step 2:** Hiện thực + i18n vi/en theo artifact đã duyệt: tiêu đề "Email này chưa có tài khoản.", thân "Hãy tạo tài khoản trước. Từ lần sau bạn đăng nhập bằng liên kết qua email được.", nút "Tạo tài khoản".
- [ ] **Step 3:** Chạy — PASS.
- [ ] **Step 4:** Commit `fix(legal): magic link không còn tạo tài khoản ngầm — R-04`.

### Task 10: R-04 — Chỉ đóng dấu đồng ý khi có tín hiệu thật (§3.5.2, 3, 5, 6)

**Files:**

- Modify: `src/lib/auth-server.ts` (thêm `hooks.before` cho `/sign-up/email`; `user.create.before` ~304-339 đóng dấu có điều kiện; sửa comment 329-335)
- Modify: `src/app/signup/page.tsx` (gửi `acceptTerms: true`; bỏ `beforeStart` ở nút Google ~95)
- Modify: `src/components/Auth/SocialButtons.tsx` (bỏ dòng `continueConsent` ~118-126) + xoá key `auth.social.continueConsent` nếu hết chỗ dùng
- Modify: `src/app/api/admin/demo-accounts/route.ts:55` (không đóng dấu)
- Test: `src/lib/auth-server.test.ts`, `src/app/signup/page.test.tsx`, `SocialButtons.test.tsx`, demo-accounts route test

**Interfaces:**

- Produces: tín hiệu đồng ý trong `create.before` = `ctx.body.acceptTerms === true` trên đường `/sign-up/email` (đã được `hooks.before` bảo đảm). OAuth/magic link/admin ⇒ `termsAcceptedAt: null, termsVersion: null`.

- [ ] **Step 1: Test:**
  - `/sign-up/email` thiếu `acceptTerms` ⇒ 400, `field: "acceptTerms"`, i18n key `auth.signup.consentRequired`; **email trùng thiếu `acceptTerms` ⇒ cùng status và cùng body** (một test so sánh hai phản hồi);
  - có `acceptTerms: true` ⇒ user có `termsAcceptedAt` + `termsVersion === LEGAL_EFFECTIVE_DATE`;
  - `create.before` gọi không có body (giả lập OAuth) ⇒ `termsAcceptedAt` null;
  - demo account ⇒ null;
  - `/signup`: bấm Google khi chưa tick ⇒ vẫn bắt đầu OAuth; bấm Đăng ký email khi chưa tick ⇒ lỗi ô như cũ; body gửi có `acceptTerms: true`;
  - `SocialButtons` không còn render câu `continueConsent`.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Hiện thực. `hooks.before` dùng `createAuthMiddleware` của Better Auth, chỉ khớp `ctx.path === "/sign-up/email"`, ném `APIError` 400 với body cùng hình dạng envelope lỗi field đang dùng.
- [ ] **Step 4:** Chạy — PASS; `npx tsc --noEmit` — sạch (bẫy D-428: một option sai type làm mất suy luận cả `betterAuth({...})`).
- [ ] **Step 5:** Commit `fix(legal): chỉ ghi đồng ý điều khoản khi người dùng tick thật — R-04`.

### Task 11: R-04 — Ô đồng ý ở cổng vai trò (§3.5.4)

**Files:**

- Modify: `src/app/onboarding/role/page.tsx`, `src/app/api/account/role/route.ts`
- Modify (nếu cần truyền `termsAcceptedAt` xuống trang): `src/app/onboarding/layout.tsx`
- Test: `src/app/onboarding/role/page.test.tsx`, `src/app/api/account/role/route.test.ts`

- [ ] **Step 1: Test API:** user `termsAcceptedAt` null gửi `{ role }` không có `acceptTerms` ⇒ 400 `field: "acceptTerms"`, vai trò không đổi; gửi `acceptTerms: true` ⇒ 200, ghi `roleChosenAt`, `termsAcceptedAt`, `termsVersion = LEGAL_EFFECTIVE_DATE` trong **một** lệnh update; user đã có `termsAcceptedAt` (Review Focus 2) ⇒ không cần `acceptTerms`, không ghi đè mốc cũ.
- [ ] **Step 2: Test trang:** khi cần đồng ý: hiện `TermsConsent` trên hai thẻ; bấm thẻ khi chưa tick ⇒ không gọi fetch, ô có `aria-invalid`, câu lỗi `auth.onboarding.consentRequired`, focus vào ô; tick rồi bấm ⇒ fetch body có `acceptTerms: true`. Khi không cần: không hiện ô (Review Focus 2).
- [ ] **Step 3:** Chạy — FAIL.
- [ ] **Step 4:** Hiện thực theo artifact đã duyệt (ô nằm trên hai thẻ, không disable thẻ). Key mới vi: "Bạn cần đồng ý với Điều khoản dịch vụ và Chính sách bảo mật để tiếp tục." + en.
- [ ] **Step 5:** Chạy — PASS.
- [ ] **Step 6:** Commit `feat(legal): đồng ý điều khoản ở cổng chọn vai trò cho tài khoản OAuth — R-04`.

### Task 12: H4 — Đặt lại mật khẩu xác minh email + chữ hướng dẫn (§3.4.1, 3.4.2)

**Files:**

- Modify: `src/lib/auth-server.ts` (`emailAndPassword.onPasswordReset`; email "tài khoản đã tồn tại" ~465-474)
- Modify: `src/i18n/messages/vi.ts`/`en.ts` (`auth.social.accountNotLinked` ~335), template email trong `src/lib/email/templates.ts` (account-exists)
- Test: `src/lib/auth-server.test.ts`, `src/lib/email/templates.test.ts`

- [ ] **Step 1: Test:** `onPasswordReset({ user })` với user chưa xác minh ⇒ update `emailVerified: true`; đã xác minh ⇒ không ghi; chữ `accountNotLinked` và email account-exists nhắc "Quên mật khẩu" hoặc "liên kết đăng nhập qua email", không còn "đăng nhập bằng mật khẩu". Chạy — FAIL.
- [ ] **Step 2:** Hiện thực.
- [ ] **Step 3:** Chạy — PASS.
- [ ] **Step 4:** Commit `fix(security): đặt lại mật khẩu xác minh email; hướng dẫn đúng khi tài khoản bị chiếm trước — H4`.

> **Task 13 đã hoàn tác (D-464, owner 2026-11-22)** — xem ghi chú ở spec §3.4.3.

### Task 13: H4 — Cookie đăng ký + xác minh từ trình duyệt lạ (§3.4.3)

**Files:**

- Create: `src/lib/signup-origin.ts` + `.test.ts`
- Modify: `src/lib/auth-server.ts` (`hooks.after` cho `/sign-up/email` đặt cookie; `emailVerification.beforeEmailVerification` hoặc `afterEmailVerification`)
- Modify: trang sau xác minh (tìm theo `callbackURL` của verify trong `auth-server.ts`) hiện thông báo khi mật khẩu đã bị xoá
- Test: `src/lib/signup-origin.test.ts`, `src/lib/auth-server.test.ts`

**Interfaces:**

- Produces: `SIGNUP_ORIGIN_COOKIE = "lh_signup"`; `makeSignupOriginValue(userId: string | null): string` (userId null ⇒ chuỗi ngẫu nhiên cùng độ dài/định dạng); `signupOriginMatches(cookieValue: string | undefined, userId: string): boolean` (HMAC theo khuôn `ipHash` ở `src/lib/observability/request-meta.ts:74-88`, so sánh thời gian hằng). Cookie: `httpOnly`, `SameSite=Lax`, `Secure` ở production, path `/`, 24 giờ.

- [ ] **Step 1: Test** `signup-origin.test.ts`: khớp đúng user; sai user ⇒ false; cookie rỗng ⇒ false; giá trị cho `null` cùng độ dài + regex với giá trị thật.
- [ ] **Step 2: Test auth-server:**
  - đăng ký mới và đăng ký trùng email ⇒ cả hai response có `Set-Cookie` tên `lh_signup` cùng thuộc tính (so sánh chuỗi sau khi bỏ giá trị);
  - xác minh **có** cookie khớp ⇒ credential account còn, tự đăng nhập như cũ;
  - xác minh **không** cookie ⇒ `internalAdapter.deleteAccounts`/xoá credential của user + `deleteSessions` được gọi **trước** khi Better Auth tạo phiên tự đăng nhập; sau đó đăng nhập bằng mật khẩu cũ ⇒ thất bại.
- [ ] **Step 3:** Chạy — FAIL.
- [ ] **Step 4:** Hiện thực. Đọc `node_modules/better-auth/dist/api/routes/email-verification.mjs:287-316` để chọn hook chạy trước auto sign-in; nếu không có điểm móc đúng thứ tự ⇒ dừng, báo controller.
- [ ] **Step 5:** Trang sau xác minh: khi URL mang cờ (vd. `?pwreset=1` do hook gắn qua callback) hiện `ModernAlert` info: key mới `auth.verify.passwordCleared` (vi: "Email đã được xác minh. Vì bạn xác minh từ một trình duyệt khác, mật khẩu cũ đã được xoá để bảo vệ tài khoản. Hãy đặt mật khẩu mới qua \"Quên mật khẩu\"." + en).
- [ ] **Step 6:** Chạy — PASS; `npx tsc --noEmit` — sạch.
- [ ] **Step 7:** Commit `fix(security): xác minh email từ trình duyệt lạ xoá mật khẩu đặt trước — H4`.

### Task 14: H4 — Cron dọn tài khoản chưa xác minh (§3.4.4)

**Files:**

- Create: `src/app/api/cron/unverified-accounts/route.ts` + `route.test.ts`
- Modify: `deploy/crontab.oracle` (thêm dòng chạy mỗi ngày, cùng định dạng các dòng cron khác)

**Interfaces:**

- Consumes: `isCronAuthorized` (`src/lib/cron/cron-auth.ts`), `withCronRun` (`src/lib/cron/with-cron-run.ts`) — khuôn `src/app/api/cron/media-purge/route.ts`.
- Produces: `UNVERIFIED_TTL_HOURS = 72`.

- [ ] **Step 1: Test:** không có secret ⇒ 401; xoá đúng user `emailVerified=false` tạo > 72 giờ; không đụng user chưa xác minh tạo 71 giờ trước; không đụng user đã xác minh tạo 1 năm trước; không bao giờ xoá `role: "admin"`; trả `{ deleted: n }`. Liệt kê trong test các model cascade theo `User` (đọc `prisma/schema.prisma`) và assert route không tự xoá model nào ngoài `user.deleteMany`.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Hiện thực: `prisma.user.deleteMany({ where: { emailVerified: false, createdAt: { lt: cutoff }, role: { not: "admin" } } })`.
- [ ] **Step 4:** Chạy — PASS.
- [ ] **Step 5:** Commit `feat(security): cron dọn tài khoản chưa xác minh sau 72 giờ — H4`.

### Task 15: H1 — QR cấp phiên mới (§3.1)

**Files:**

- Create: `src/lib/auth-plugins/device-link-claim.ts` + `.test.ts` (plugin Better Auth: `id: "device-link-claim"`, endpoint `POST /device-link/claim`)
- Modify: `src/lib/auth-server.ts` (thêm plugin; gỡ `oneTimeToken()` nếu grep không còn chỗ dùng)
- Modify: `src/app/api/device-link/[requestId]/approve/route.ts` (bỏ nhận token; `updateMany where { requestId, status: "PENDING", expiresAt > now }`)
- Modify: `src/app/api/device-link/route.ts` (path cookie `pollSecret` nới để tới `/api/auth/device-link/claim`)
- Modify: `src/app/api/device-link/[requestId]/route.ts` (GET chỉ báo trạng thái, không trả token)
- Modify: `src/lib/validation.ts:1548` (`deviceApproveSchema` không còn `token`)
- Modify: `src/app/link-device/page.tsx` (bỏ `oneTimeToken.generate`), `src/components/Auth/QrLogin.tsx` (bỏ `oneTimeToken.verify`, gọi claim)
- Modify: `src/lib/auth-client.ts` (bỏ client plugin oneTimeToken nếu có)
- Test: các test device-link hiện có + `QrLogin*.test.tsx` + test plugin mới

**Interfaces:**

- Produces: `POST /api/auth/device-link/claim` body `{ requestId: string }`, đọc cookie `dl_poll_<requestId>`; thành công ⇒ 200 `{ ok: true }` + `Set-Cookie` phiên; lỗi ⇒ 400 `{ error: "device_link_invalid" }` cho mọi lý do (không phân biệt hết hạn / sai secret / đã dùng).

- [ ] **Step 1: Test plugin** (gọi qua `auth.api` hoặc handler thật để có endpoint context):
  - APPROVED + secret đúng ⇒ `internalAdapter.listSessions(approver)` có thêm một phiên **token khác** phiên người duyệt; response có cookie phiên; row thành CONSUMED;
  - hook `session.create.after` có **tác dụng**: user free giới hạn 2 thiết bị, đang có 2 phiên ⇒ sau claim còn 2 phiên và phiên cũ nhất bị đá; có `LoginEvent` mới;
  - secret sai / PENDING / CONSUMED / hết hạn (kể cả APPROVED quá `expiresAt`) ⇒ 400 cùng body;
  - **hai claim đồng thời** (Review Focus 1) ⇒ đúng một 200, một 400, đúng một phiên mới.
- [ ] **Step 2: Test approve:** body có `token` ⇒ bị bỏ qua (row không có token); duyệt hai lần đồng thời ⇒ một thắng; guest không phiên ⇒ 401.
- [ ] **Step 3: Test `QrLogin`:** poll APPROVED ⇒ gọi `/api/auth/device-link/claim` rồi điều hướng; không gọi `oneTimeToken`.
- [ ] **Step 4:** Chạy — FAIL.
- [ ] **Step 5:** Hiện thực plugin bằng `createAuthEndpoint`; tạo phiên bằng `ctx.context.internalAdapter.createSession(userId)` rồi `setSessionCookie(ctx, { session, user })` (import từ `better-auth/cookies`; xác nhận đường import trong `node_modules`). Đổi trạng thái APPROVED → CONSUMED bằng `updateMany` có điều kiện **trước** khi tạo phiên; `count === 0` ⇒ 400.
- [ ] **Step 6:** Chạy toàn bộ test device-link + QrLogin + `auth-server.test.ts` — PASS; `npx tsc --noEmit` — sạch.
- [ ] **Step 7:** Commit `fix(security): QR đăng nhập cấp phiên mới thay vì trao phiên người duyệt — H1`.

### Task 16 (controller): Đo H7, sổ pháp lý, Decision Log, cổng

- [ ] **Step 1:** Chạy 5 truy vấn chỉ-đọc ở spec §3.8 bằng script tsx trong scratchpad (owner đã cho phép); ghi bảng kết quả. Nhờ owner đọc "exposed schemas" trên Supabase Dashboard.
- [ ] **Step 2:** `docs/legal-compliance.md`: R-03, R-04 ⇒ `ĐÃ ĐÓNG (D-464)`; R-12 ⇒ ghi "owner 2026-11-21: không làm"; §2.3 bỏ dòng Google Analytics; §5 cập nhật dòng "Đồng ý khi đăng ký"; §9 thêm dòng. Chạy `node .claude/skills/legal-compliance/build-html.mjs`.
- [ ] **Step 3:** Cổng: `npm run lint`, `npx tsc --noEmit`, `npm run test:i18n`, `npm run test:input-labels`, `npm run test:style-literals`, `npm run test:layout-guard`, `npx vitest run` (đỏ chấp nhận duy nhất: `no-hardcoded-brand` nợ cũ), `npm run build` (hoàn tác `next-env.d.ts`). Đột biến từng test mới cho đỏ.
- [ ] **Step 4:** Chạy app thật (`node node_modules/next/dist/bin/next start --port 3001` sau build) đo: QR hai thiết bị (hai phiên khác nhau), cổng vai trò với tài khoản OAuth mới, magic link email lạ, thêm email vào lớp.
- [ ] **Step 5:** Review Opus 4 vai (CONTROLLER §5), tối đa 3 vòng.
- [ ] **Step 6:** Decision Log D-464 (đủ R-03/R-04 đóng, R-12 không làm, đánh đổi H4 cookie, client-trust WATCH_END/MIN_TIME/SCROLL_END, điểm giả cũ còn trong DB, số đo H7) + memory. `deploy/crontab.oracle` đổi ⇒ ghi nhắc owner chạy lại `crontab` sau deploy.
