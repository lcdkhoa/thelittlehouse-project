# Xoá chế độ khách — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Repo này: implementer đọc `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 1 (D-420).

**Goal:** Không request không phiên nào học được nội dung; link `?share=` dẫn qua đăng nhập/đăng ký về
`ShareClaimGate`; code chỉ phục vụ khách/học thử bị xoá.

**Architecture:** Bước 1 (Task 1–8) đóng mọi cửa ở server và sửa luồng đăng ký giữ `next`, cổng đo
layout chuyển sang đăng nhập. Bước 2 (Task 9–13) xoá code client/lib/i18n/tài liệu đã chết. Mỗi task để
`tsc`, lint và vitest xanh.

**Tech Stack:** Next.js 16 App Router, Better Auth, Prisma 7, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-22-guest-mode-removal-design.md` (đọc kèm — §8 là bảng
kiểm kê `file:line`; số dòng là tham chiếu lúc kiểm kê, đối chiếu lại trước khi sửa).

## Global Constraints

- Skill phải nạp trước khi sửa vùng tương ứng: `rbac` (route, guard), `auth` (`src/proxy.ts`,
  `AuthGuard`, login/signup, `safe-next`), `component-reuse` (UI player), `legal-compliance`,
  `learning-platform`. Bản cho agent khác ở `.agents/skills/`.
- **GIỮ nguyên hành vi** (spec A1/A2): chủ khoá/admin `?simulate=1` (D-349) và `?preview=1` — chấm
  không lưu, `SimulationSessionProvider`, localStorage `sim-*`, cookie mở khoá simulate;
  `ShareClaimGate` + `ShareLinkNotice` cho người đã đăng nhập; `Course.shareToken`, `ShareCourseDialog`,
  route `share`, `generateShareToken`, `resolveSharedCourse`; `src/lib/client-ip.ts`; quy tắc lớp OPEN.
- Người **không phiên** gọi API nội dung ⇒ **401** qua `requireAuth`. Người **có phiên** không xem được
  bài ⇒ **404 "Lesson not found"** (như `content`/`quiz` trả hôm nay). Không route nào trả dữ liệu bài
  cho người không phiên, kể cả khi có `?share=` hợp lệ, `guestTicket` hay `trial=1`.
- Trong một task, khi một prop client trở thành luôn-false vì server không còn khách, server truyền
  hằng `false`/`null`; **không** sửa client trước Bước 2 (giữ `tsc` xanh, diff nhỏ).
- Không hạ `coverage-baseline.json`. Xoá test **cùng** file nguồn bị xoá; test của code còn lại giữ.
  Mỗi test mới phải được thấy đỏ trước (đột biến hoặc chạy trước khi sửa).
- Không đọc/in `.env*`; không lệnh ghi DB (`db:*`, seed, script ghi DB); không merge/push/tag; không
  `npm run format` (chỉ `npx prettier --write <file đã sửa>`); không `next dev`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`. Nhánh
  `fix/hardening-wave-5` (chồng đợt 5, cố ý). Message tiếng Việt, tiền tố `fix(security)`/`refactor`/
  `test`/`docs`.
- Cổng mỗi task: `npx tsc --noEmit -p .`, `npm run lint`, `npx vitest run <các file test đã đụng>`.
  Cuối Bước 1 và cuối Bước 2: full `npx vitest run` + `npm run build`.

## Review Focus

1. **Học sinh tự gắn `?simulate=1` / `?preview=1`** vào URL quiz ⇒ vẫn ghi `QuizAttempt` như thường
   (không né ghi lượt). → Task 4.
2. **Người có phiên, chưa ghi danh khoá PRIVATE, có token hợp lệ** gọi `quiz/start`/`submit`/`content`
   trực tiếp ⇒ 404, không bốc đề, không chấm. → Task 3, Task 4.
3. **`next` độc hại khi đăng ký** (`//evil.com`, `/\evil.com`, `https://…`, có `#`) ⇒ `callbackURL` lùi
   về `HOME`. → Task 7.
4. **Link cũ trang giới thiệu `?share=<token hỏng>`** ⇒ không redirect, không lộ khoá PRIVATE (404 như
   không token); token hợp lệ ⇒ redirect `/learn?share=`. → Task 6.
5. **Chủ khoá dùng `simulate` sau khi gỡ khách** vẫn: mở khoá chương bằng cookie simulate, nghe audio
   giới hạn đếm local, chấm quiz không lưu. → Task 2, Task 4, Task 10.

---

## BƯỚC 1 — Đóng cửa ở server

### Task 1: Proxy, layout và page player không nhận người không phiên

**Files:**

- Modify: `src/proxy.ts:165-172`, `src/app/courses/[slug]/learn/layout.tsx`,
  `src/app/courses/[slug]/learn/page.tsx` (spec §8.A)
- Test: `src/proxy.test.ts`, `src/app/courses/[slug]/learn/layout.test.tsx`,
  `src/app/courses/[slug]/learn/page.test.tsx`

**Interfaces:**

- Produces: `learn/page.tsx` luôn có `user` sau dòng redirect; các prop khách truyền xuống
  `PlayerShell`/`LessonPane` thành hằng (`isGuest=false`, `guest=null`, `shareToken` cho khách =
  `undefined`, trial = `null`).

- [ ] **Step 1: Test đỏ**
  - `proxy.test.ts` — `"không phiên + /learn?share=<t> ⇒ redirect login, next giữ nguyên query"`:
    status 307, `location` = `/login?next=` + `encodeURIComponent("/courses/x/learn?share=t")`.
    Tương tự `"…?lesson=l&trial=1"`.
  - `layout.test.tsx` — `"không phiên + share token HỢP LỆ ⇒ vẫn AuthGuard"` (mock `resolveShareGuest`
    trả khách hợp lệ; render ra `AuthGuard`, không render children trần); `"không phiên + trial=1 có bài
học thử ⇒ AuthGuard"`.
  - `page.test.tsx` — `"không phiên + share hợp lệ ⇒ redirect /login?next=<x-pathname>"`;
    `"không phiên + trial=1 ⇒ redirect login"`; giữ test `ShareClaimGate`/`ShareLinkNotice` cho người
    có phiên.
- [ ] **Step 2:** `npx vitest run src/proxy.test.ts "src/app/courses/[slug]/learn"` ⇒ các ca mới FAIL.
- [ ] **Step 3: Sửa**
  - `proxy.ts`: xoá `sharedLearn` và điều kiện của nó ở `:172`.
  - `layout.tsx`: chỉ còn `return <AuthGuard>{children}</AuthGuard>`; bỏ import `resolveShareGuest`,
    `getTrialLesson`, `getCurrentUser` nếu thừa.
  - `page.tsx`: `if (!user) redirect('/login?next=' + encodeURIComponent(currentUrl))` vô điều kiện
    (giữ cách dựng `currentUrl` từ `x-pathname`); xoá `isTrial`, trial gate, `guest`, `guestSuffix`,
    `isTrialGuest`, trial redaction; **giữ** `shared`, `shareGranted`, `ShareClaimGate`,
    `ShareLinkNotice`, `simulate`, `preview`.
- [ ] **Step 4:** chạy lại ⇒ PASS; xoá các ca test cũ mô tả khách vào được player.
- [ ] **Step 5:** cổng task + commit `fix(security): player không còn nhận người không phiên (share/trial)`.

### Task 2: `getLessonGate` và mở khoá không còn khách

**Files:**

- Modify: `src/lib/course-access.ts` (spec §8.A), `src/lib/access-unlock.ts` (§8.B dòng cuối),
  `src/lib/lesson-attachments.ts:4-5, 39-59`
- Test: `src/lib/course-access.test.ts`, `src/lib/access-unlock.test.ts`,
  `src/app/api/modules/[id]/unlock/route.test.ts`, `src/lib/lesson-attachments.test.ts`

**Interfaces:**

- Produces: `getLessonGate(lessonId, user, opts)` — bỏ `opts.guestToken`; `user == null` ⇒
  `canView: false`. `loadUnlockedIds` bỏ tham số khách. `handleUnlock` không còn nhánh `isGuest`.
  Caller ở Task 3–5 thôi truyền `guestToken`.

- [ ] **Step 1: Test đỏ** (D-213, một bảng ca cho `getLessonGate` trên khoá PRIVATE và PUBLIC):
      không phiên (có/không token hợp lệ) ⇒ `canView false`; học sinh ghi danh ⇒ true; học sinh chưa
      ghi danh có token ⇒ false (PRIVATE); chủ khoá, co-teacher ACCEPTED, admin ⇒ true. `handleUnlock`
      không phiên ⇒ 401, không đặt cookie `lh-guest-unlock-*`; chủ khoá `simulate` ⇒ cookie simulate như
      cũ. `lesson-attachments` không phiên ⇒ không được tải.
- [ ] **Step 2:** chạy ⇒ ca mới FAIL.
- [ ] **Step 3:** sửa theo Interfaces; giữ `readSimUnlockedModuleIds` và cookie simulate.
- [ ] **Step 4:** PASS; bỏ ca test khách cũ.
- [ ] **Step 5:** cổng + commit `fix(security): cổng bài học không còn cấp quyền cho khách`.

### Task 3: Route đọc bài học — không phiên ⇒ 401

**Files:**

- Modify (spec §8.B): `src/app/api/lessons/[id]/route.ts`, `…/content/route.ts`, `…/quiz/route.ts`,
  `…/quiz/check/route.ts`, `…/assignment/route.ts`, `…/assignment/hints/route.ts`,
  `…/submissions/route.ts`, `…/discussion/route.ts`
- Test: `route.test.ts` cạnh từng file

**Interfaces:**

- Consumes: `getLessonGate` không `guestToken` (Task 2).

- [ ] **Step 1: Test đỏ** — mỗi route: `"không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ
    liệu bài"`; `content`/`quiz`: `"có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404"` (bỏ fallback
      `verifyShareToken`); `discussion`: không còn `shapeGuest`. Giữ ca `simulate`/`staffBypass`.
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** `requireAuth(req)` thay `getAuthContext` ở đường đọc; xoá rate limit `guest-*:<ip>`,
      tham số `guestToken`, fallback `|| verifyShareToken(...)`, nhánh ẩn danh của `hints`/`submissions`,
      `shapeGuest`, `audioPlaysUsed` cho khách ở `quiz` GET.
- [ ] **Step 4:** PASS; bỏ ca khách cũ.
- [ ] **Step 5:** cổng + commit `fix(security): route đọc bài học bắt buộc đăng nhập`.

### Task 4: Quiz start/submit — chỉ chủ khoá/admin được chấm không lưu

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts`, `…/quiz/submit/route.ts` (spec §8.B)
- Test: hai `route.test.ts` cạnh đó

**Interfaces:**

- Produces: trong cả hai route `const ephemeral = (preview || simulate) && gate.isOwnerOrAdmin` —
  `preview` hiện đã AND `isOwnerOrAdmin`; `simulate` phải AND thêm. Không còn `guestTicket` trong
  request/response (schema bỏ ở Task 12). `toPublicResults` không còn caller (file xoá ở Task 12).

- [ ] **Step 1: Test đỏ**
  - `"không phiên ⇒ 401"` (kể cả body có `guestToken`/`guestTicket`).
  - `"có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404, 0 QuizAttempt"`.
  - `"học sinh ghi danh gắn ?simulate=1 ⇒ vẫn tạo/ghi QuizAttempt"` và tương tự `?preview=1`.
  - `"chủ khoá ?simulate=1 ⇒ chấm, 0 QuizAttempt"`; admin cùng kết quả (một test so hai vai).
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** sửa `ephemeral`; xoá rate limit khách, fallback `verifyShareToken`, `!user`/`anon`,
      khối `guestTicket` (start `:280-294, 304`; submit `:133-171`), lời gọi `toPublicResults`; có phiên
      mà `!gate.canView` ⇒ 404. Bỏ `assertLearner` skip cho người không phiên.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** cổng + commit `fix(security): quiz chỉ chấm-không-lưu cho chủ khoá/admin`.

### Task 5: Route khoá/media/tệp + xoá `guest-progress`

**Files:**

- Modify: `src/app/api/lessons/[id]/video-play/route.ts`, `src/app/api/modules/[id]/route.ts`,
  `src/app/api/courses/[id]/route.ts`, `src/app/api/courses/[id]/attachments/route.ts`,
  `src/app/api/attachments/[id]/download/route.ts`, `src/utils/get-course-player.ts` (spec §8.A/B)
- Delete: `src/app/api/courses/[id]/guest-progress/route.ts` + `route.test.ts`
- Test: `route.test.ts` cạnh mỗi route; `src/utils/get-course-player.test.ts`

**Interfaces:**

- Produces: `getCoursePlayerData(...)` bỏ `opts.guest`; `courses/[id]` GET không phiên trả metadata,
  **mọi** media bài học bị che (không còn ngoại lệ bài học thử).

- [ ] **Step 1: Test đỏ** — `video-play` không phiên ⇒ 401, không tăng egress chủ khoá; `modules/[id]`,
      `courses/[id]/attachments`, `attachments/[id]/download` không phiên ⇒ 401; `courses/[id]` không phiên
      trên khoá PUBLIC ⇒ 200, mọi bài có media rỗng (kể cả bài đầu); `shareToken` vẫn không có trong body.
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** sửa theo Interfaces; xoá route `guest-progress` (lỗi gọi từ `ShareClaimGate` đã bị
      nuốt — client dọn ở Task 11).
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** cổng + commit `fix(security): media, tệp và tiến độ không còn đường cho khách`.

### Task 6: Trang giới thiệu khoá — bỏ khách share và học thử

**Files:**

- Modify: `src/app/courses/[slug]/page.tsx` (§5.2.7), `src/utils/get-course-overview.ts:101-103, 203`

- Test: `src/app/courses/[slug]/page.test.tsx`, test của `get-course-overview`

**Interfaces:**

- Produces: `getCourseOverviewData(slug, user)` — bỏ tham số `isShared`. Trang truyền `trial` =
  `null` / ẩn nút học thử cho `EnrollCta` (dọn prop ở Task 11).

- [ ] **Step 1: Test đỏ**
  - `"không phiên, khoá PRIVATE, ?share= HỢP LỆ ⇒ redirect /courses/<slug>/learn?share=<token>"`.
  - `"…?share= HỎNG ⇒ như không token (notFound)"`.
  - `"có phiên, ?share= hợp lệ ⇒ redirect /learn?share="` (thay đường 404 hiện tại).
  - `"khoá PUBLIC không phiên ⇒ không có nút học thử"` (không gọi `getTrialLesson`).
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** sửa; token hợp lệ kiểm bằng `resolveSharedCourse(slug, token)`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** cổng + commit `fix(security): trang khoá bỏ khách share và học thử bài đầu`.

### Task 7: Đăng ký giữ `next` (người mới nhận link chia sẻ)

**Files:**

- Modify: `src/components/Auth/LoginForm.tsx` (link `AUTH.routes.signUp` trong khối magic-no-account),
  `src/app/login/page.tsx` (link footer), `src/app/signup/page.tsx:71` (+ link quay về login nếu có)
- Test: `src/components/Auth/LoginForm.test.tsx`, `src/app/login/page.test.tsx` (tạo nếu chưa có),
  `src/app/signup/page.test.tsx`

**Interfaces:**

- Consumes: `readNextParam(search)`, `safeNextPath(raw)`, `authCallbackNext(raw)` từ
  `src/lib/safe-next.ts`. `SocialButtons` đã tự đọc `next` từ `window.location.search` (Google mới ⇒
  `/onboarding/role?next=…`) — chỉ cần URL `/signup` mang `next`.

- [ ] **Step 1: Test đỏ**
  - login: `"link Đăng ký mang next khi /login?next=/courses/x/learn?share=t"` ⇒ `href` =
    `/signup?next=` + `encodeURIComponent("/courses/x/learn?share=t")`; không `next` ⇒ `/signup`.
  - signup: `"callbackURL = next an toàn"` (`signUp.email` được gọi với
    `callbackURL: "/courses/x/learn?share=t"`); `"next //evil.com ⇒ callbackURL HOME"`; `"next có # ⇒
HOME"`; `"không next ⇒ HOME"`.
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** link dựng `next` bằng `safeNextPath(readNextParam(location.search))` (client, chỉ khi
      `mounted` — giữ luật hydration); signup dùng `authCallbackNext(readNextParam(window.location.search))`.
- [ ] **Step 4:** PASS; chạy cả `SocialButtons.test.tsx`, `onboarding/role/page.test.tsx`.
- [ ] **Step 5:** cổng + commit `fix(auth): đăng ký mới quay lại đúng link chia sẻ`.

### Task 8: Cổng đo layout đăng nhập bằng học sinh test

**Files:**

- Modify: `scripts/seed-qa-layout-course.ts` (+ `.test.ts`), `e2e/layout/player.spec.ts`,
  `e2e/layout/measure.ts:86-127`, `e2e/visual/no-visual-change.spec.ts:240-260`,
  `playwright.layout.config.ts:19-21`, `scripts/check-layout-guard.ts:91`,
  `.github/workflows/deploy-oracle.yml` (dòng `LAYOUT_PLAYER_URL`), comment `ShareLinkNotice.tsx:35-36`

**Interfaces:**

- Seed: đọc `STUDENT_EMAIL` từ env; thiếu ⇒ thoát lỗi rõ ràng, không tạo tài khoản; tìm user, ghi danh
  vào lớp OPEN của khoá `qa-layout` (idempotent, cùng hàm ghi danh mà route enroll dùng nếu tách được,
  nếu không thì upsert `ClassMembership` OPEN); in `/courses/qa-layout/learn`. Không in mật khẩu/email.
- E2E player: đăng nhập bằng `STUDENT_*` theo cách `learn-shell.spec.ts` đang làm, rồi mở URL player.
- `LAYOUT_PLAYER_URL`: **quyết định của plan** — đổi nghĩa thành URL player không token (giữ tên
  secret để workflow ít đổi); ghi việc owner đổi giá trị secret vào D-465.

- [ ] **Step 1:** test đỏ cho seed: `"thiếu STUDENT_EMAIL ⇒ ném"`, `"ghi danh hai lần ⇒ một membership"`,
      `"in URL không có share="`.
- [ ] **Step 2:** chạy ⇒ FAIL; sửa; PASS.
- [ ] **Step 3:** sửa e2e + config + workflow + comment; `npx tsc --noEmit -p .` xanh;
      `npx playwright test --list -c playwright.layout.config.ts` liệt kê được spec.
- [ ] **Step 4:** commit `test(layout): cổng đo player đăng nhập bằng học sinh test thay link khách`.
- [ ] **Step 5 (controller):** full vitest + build; review Bước 1 (Opus, 4 vai).

## BƯỚC 2 — Xoá code chết

### Task 9: Vỏ player chỉ còn chế độ simulate

**Files:**

- Modify: `src/app/courses/components/PlayerShell.tsx`, `src/contexts/SimulationSessionContext.tsx`,
  `src/hooks/useSimulationSession.ts`, `LessonPane.tsx`, `PlayerRail.tsx`, `LessonSideRail.tsx`,
  `GuestAwareRail.tsx`, `GuestAwareProgressBar.tsx`, `learn/page.tsx` (bỏ các prop hằng của Task 1)
- Delete: `src/app/courses/components/GuestGate.tsx` + test
- Test: test cạnh từng file

**Interfaces:**

- Produces: `type SimulationMode = "simulate"`; context không còn `isGuest`, `name`, `setName`,
  `hydrated` (trừ khi simulate dùng — kiểm); `mode` = `simulate ? "simulate" : null`. Giữ tên
  `GuestAwareRail`/`GuestAwareProgressBar` (đổi tên ngoài phạm vi, tránh churn).

- [ ] **Step 1:** test mới: `"PlayerShell simulate ⇒ provider mode simulate, không render cổng khách"`;
      `"PlayerRail không còn link học thử"`; test hiện có cho simulate phải vẫn xanh **không sửa assertion**.
- [ ] **Step 2:** xoá nhánh khách/trial theo spec §8.C; chạy test ⇒ PASS.
- [ ] **Step 3:** file chịu lực (`PlayerShell`, `LessonPane`, `PlayerRail`) ⇒ ghi chú cho controller
      chạy `npm run test:layout`.
- [ ] **Step 4:** cổng + commit `refactor: vỏ player bỏ chế độ khách và học thử`.

### Task 10: Quiz, video, bài tập, audio — bỏ nhánh khách

**Files:**

- Modify: `QuizRunner.tsx`, `VideoLessonPlayer.tsx`, `AssignmentSubmit.tsx`, `UnlockForm.tsx`,
  `src/components/quiz/LimitedAudioPlayer.tsx`, `QuizQuestionItem.tsx`, `QuizFieldMedia` (pass-through),
  `useAssignmentAnswerKey.ts` (spec §8.C)
- Test: test cạnh từng file

- [ ] **Step 1:** `simulate || isGuest` ⇒ `simulate`; bỏ `shareToken`/`guestTicket`/`isGuest` props và
      query; `LimitedAudioPlayer` đếm local chỉ khi `mode === "simulate"`.
- [ ] **Step 2:** test: `"QuizRunner simulate ⇒ start/submit có simulate=1, không share="` (sửa lỗ mock
      `url.split("?")[0]` ở `QuizRunner.test.tsx` nếu còn — assertion phải thấy query);
      `"LimitedAudioPlayer simulate ⇒ không gọi audio-play"`.
- [ ] **Step 3:** PASS, cổng + commit `refactor: quiz/video/bài tập bỏ nhánh khách`.

### Task 11: Client còn lại — ghi chú, cài đặt, tệp, thảo luận, trang khoá, ShareClaimGate

**Files:**

- Modify: `AttachmentList.tsx`, `DiscussionThread.tsx`, `notes/useLessonNotes.ts`,
  `src/contexts/CourseSettingsContext.tsx`, `overview/EnrollCta.tsx`, `overview/CourseOverview.tsx`,
  `courses/[slug]/page.tsx` (bỏ prop trial hằng), `ShareClaimGate.tsx` (bỏ bước migrate + gọi
  `guest-progress`)
- Test: test cạnh từng file

- [ ] **Step 1:** test: `"ShareClaimGate ghi danh không gọi guest-progress"`; `"EnrollCta không phiên ⇒
    không có nút học thử, CTA đăng nhập giữ next"`.
- [ ] **Step 2:** sửa, PASS, cổng + commit `refactor: bỏ nhánh khách ở ghi chú, cài đặt, tệp, thảo luận, trang khoá`.

### Task 12: Xoá lib chết

**Files:**

- Delete (+ test): `src/lib/guest-sign.ts`, `src/lib/guest-progress-claim.ts`, `src/lib/course-trial.ts`,
  `src/utils/trial-redact.ts`, `src/lib/quiz-public-result.ts`
- Modify: `src/lib/share-access.ts` (xoá `ShareGuest`, `resolveShareGuest`; xoá `verifyShareToken`
  nếu không còn caller, `enroll` chuyển sang `resolveSharedCourse` — quyết định của plan),
  `src/lib/validation.ts:1045` (bỏ `guestTicket`)

- [ ] **Step 1:** `grep -rn "guest-sign\|guest-progress-claim\|course-trial\|trial-redact\|quiz-public-result\|resolveShareGuest\|verifyShareToken\|guestTicket" src scripts e2e` ⇒ chỉ còn chính các file sẽ xoá.
- [ ] **Step 2:** xoá; sửa `enroll` + test của nó (ca token PRIVATE vẫn xanh).
- [ ] **Step 3:** cổng + commit `refactor: xoá lib chỉ phục vụ khách và học thử`.

### Task 13: i18n, comment, tài liệu agent

**Files:**

- Modify: `src/i18n/messages/vi.ts` + `en.ts` (spec §5.3: xoá khoá khách/trial/migrate; viết lại
  `teach.share.subtitle`, `anyoneNote`, `statusPublicSub`, `SHARE_DISABLED`, gợi ý giới hạn audio —
  nghĩa: "Người có link đăng nhập rồi tự ghi danh vào khoá"); comment ở các file liệt kê §5.3;
  `CLAUDE.md` + `AGENTS.md` (đồng nhất — dòng `?share=` mở player không cần tài khoản ở Layout
  invariants); `.claude/skills/rbac/SKILL.md` + `.agents/skills/rbac/SKILL.md`; `docs/auth.md:145, 149`;
  `docs/learning-platform-redesign.md:171`.

- [ ] **Step 1:** `npm run test:i18n` xanh; grep khoá đã xoá ⇒ 0
      nơi dùng.
- [ ] **Step 2:** grep `guest\|khách\|học thử\|trial` trong `src/app/help/content`, `docs/legal-compliance.md`,
      `src/app/{privacy,terms}` — nếu có câu sai thì sửa.
- [ ] **Step 3:** commit `docs: bỏ chế độ khách khỏi chữ giao diện và tài liệu agent`.

### Task 14 (controller): Chốt epic

- [ ] full `npx vitest run`, `npm run lint`, `npm run build`, `npm run test:coverage:ratchet`.
- [ ] `npm run test:layout` thật (seed `qa-layout` cần owner cho phép ghi DB — hỏi trước), dán số đo.
- [ ] Review cả nhánh (Opus, 4 vai, ≤ 3 vòng).
- [ ] Decision Log D-465 `reverses: true` (đảo phần khách D-233/398/443/444), việc owner (secret
      `LAYOUT_PLAYER_URL`, seed production); memory.
