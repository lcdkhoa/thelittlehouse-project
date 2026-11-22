# Xoá chế độ khách — design (2026-11-22)

> Nhánh: `fix/hardening-wave-5` (đợt 5 chưa merge; các bản vá tạm của đợt 5 sửa đúng những file này).
> Đảo phần khách của D-233, D-398, D-443 và phần "học thử bài đầu" của D-444 — entry Decision Log
> mới mang `reverses: true`.

## 1. Ý định và lý do

Owner chốt 2026-11-22: **"phải đăng ký tài khoản hết"**. Người chưa đăng nhập không học được bất
kỳ nội dung nào. Lý do của owner: **rủi ro và tài nguyên mà chế độ khách tốn không đáng.**

Bộ máy khách hiện có: vé thi `guestTicket` ký HMAC, cookie mở khoá ký HMAC, rate limit theo IP, nhánh
chấm bài không lưu cho người không phiên, tiến độ/ghi chú/nháp trong localStorage, route chuyển tiến
độ khách vào tài khoản, egress video ẩn danh tính cho chủ khoá. Khoảng 50 file mã + ~40 bộ test có
nhánh khách. Mỗi nhánh là một bề mặt tấn công và một chỗ phải bảo trì (đợt 5 vừa phải vá tạm
`guest-progress` và kết quả quiz không lưu).

Ngoài phạm vi, owner đã cân nhắc và **không** chọn: quy tắc ghi danh tự do vào lớp OPEN (0 ghế,
D-288). Gỡ khách không chặn "học chùa" qua lớp OPEN; owner chấp nhận.

## 2. Mục tiêu, không-mục-tiêu, phản-mục-tiêu

**Mục tiêu**

- G1. Không còn đường nào cho request **không phiên** đọc nội dung bài học, đề quiz, đáp án, bài nộp,
  thảo luận, tệp đính kèm, media bài học, hay gọi chấm bài/mở khoá/đếm lượt xem.
- G2. Hai cửa ẩn danh biến mất: `?share=` không phiên (cả khoá) và `?trial=1` (học thử bài đầu
  khoá PUBLIC, D-444).
- G3. Link chia sẻ vẫn dùng được: người chưa đăng nhập mở `/courses/<slug>/learn?share=<token>` ⇒ bị
  chuyển sang `/login?next=<nguyên URL>` ⇒ đăng nhập/đăng ký ⇒ quay lại ⇒ `ShareClaimGate` ghi danh
  vào lớp OPEN như hôm nay.
- G4. Code chỉ phục vụ khách bị **xoá**, không để nằm im sau cờ.
- G5. `npm run test:layout` (D-393) và `e2e/visual` vẫn đo được player, bằng một tài khoản học sinh
  thật đã ghi danh khoá `qa-layout`.

**Không-mục-tiêu**

- Không đổi trang catalog và trang giới thiệu khoá: vẫn công khai cho người chưa đăng nhập (mô tả, đề
  cương, nút Ghi danh). _(Controller hiểu vậy từ "phải đăng ký tài khoản hết"; đã nói với owner.)_
- Không đổi quy tắc ghi danh/ghế/lớp OPEN.
- Không đổi `Course.shareToken`, `ShareCourseDialog`, route `share` (bật/tắt/xoay token).
- Không chuyển tiến độ localStorage của khách cũ vào tài khoản. Khách cũ mất tiến độ đó — chấp nhận.
- Không viết migration DB (không bảng/cột nào chỉ của khách).

**Phản-mục-tiêu (làm thì hỏng dù "chạy được")**

- A1. Phá chế độ **xem thử như học sinh** của chủ khoá/admin (`?simulate=1`, D-349; `?preview=1`).
  Chế độ này có phiên, dùng chung nhánh chấm-không-lưu, `SimulationSessionProvider`, khoá
  localStorage `sim-*`, cookie mở khoá simulate. Phải giữ nguyên hành vi.
- A2. Phá `ShareClaimGate` / `ShareLinkNotice` cho người **đã đăng nhập**.
- A3. Mở rộng quyền: người đã đăng nhập nhưng **chưa ghi danh** khoá PRIVATE không được nhận thêm thứ
  gì so với hôm nay.
- A4. Hạ bank coverage (`coverage-baseline.json`) để xanh. Xoá test của code bị xoá là đúng; test của
  code còn lại phải giữ.
- A5. Ship thay đổi trên file layout chịu lực mà không đo `test:layout` thật (D-393).

## 3. Ràng buộc

- Skill phải nạp trước khi sửa: `rbac` (route, guard), `auth` (`src/proxy.ts`, `AuthGuard`, đăng nhập
  qua link), `component-reuse` (player UI), `legal-compliance` (bớt dữ liệu localStorage),
  `learning-platform`.
- Mọi route giữ hợp đồng `jsonOk`/`jsonError`/`handleApiError`; người không phiên nhận **401** qua
  `requireAuth` (không phải 404 im lặng) — trừ chỗ ghi rõ ở §5.
- Luật D-391 (link chia sẻ sau đăng nhập, L1/L2/L3) và luật `next=` của proxy giữ nguyên: login
  redirect mang `${pathname}${search}` nên `?share=` sống qua bước đăng nhập (đã đo trong kiểm kê:
  `src/proxy.ts:165-172`).
- `src/lib/client-ip.ts` **giữ** (còn dùng ở `csp-report`, `device-link`, `payments/*`).
- Khoá HMAC của `guest-sign.ts` lấy từ `BETTER_AUTH_SECRET` — **không** đụng env đó.
- Không có env/secret nào chỉ của khách, trừ secret GitHub `LAYOUT_PLAYER_URL` (§6).
- Commit: author `lcdkhoa`, không trailer `Co-Authored-By`.

## 4. Các cách đã cân nhắc

| Cách                           | Mô tả                                                                                                                       | Đánh đổi                                                                                                             | Kết quả                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **1. Hai bước trong một epic** | Bước 1 đóng cửa ở server (proxy, layout, page, `getLessonGate`, mọi route). Bước 2 xoá code chết (client, lib, i18n, test). | Rủi ro đóng sớm, bước 1 nhỏ dễ review; bước xoá lớn tách riêng nên lỗi ở đó không kéo phần bảo mật. Hai vòng review. | **Chọn** (controller chọn; owner giao phần "làm thế nào") |
| 2. Một lượt                    | Đóng cửa + xoá cùng lúc.                                                                                                    | Diff ~50 file, một lỗi xoá chặn cả phần bảo mật.                                                                     | Loại                                                      |
| 3. Cờ tắt, code nằm im         | Tắt ở proxy/layout, giữ route.                                                                                              | Route vẫn nhận request không phiên ⇒ rủi ro còn nguyên. Đi ngược lý do owner.                                        | Loại                                                      |

Phạm vi cửa (owner chọn **A** giữa ba phương án): xoá **cả** `?share=` không phiên **và** học thử bài
đầu. Hai phương án bị loại: giữ học thử chỉ-đọc; giữ nguyên học thử.

## 5. Thiết kế

### 5.1 Quy tắc truy cập sau khi gỡ

| Người xem                                            | Catalog / trang giới thiệu khoá                                                              | `/learn`                                                     | API nội dung                                                  |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| Không phiên                                          | Xem được (khoá PUBLIC). `?share=` trên trang giới thiệu **không** còn mở khoá PRIVATE/DRAFT. | Proxy ⇒ `/login?next=…`; layout/page phòng thủ cùng redirect | **401**                                                       |
| Có phiên, chưa ghi danh, có `?share=` hợp lệ         | như hôm nay                                                                                  | `ShareClaimGate` (ghi danh OPEN) như hôm nay                 | như hôm nay với người chưa ghi danh (không nhận gì thêm — A3) |
| Học sinh đã ghi danh / chủ khoá / co-teacher / admin | như hôm nay                                                                                  | như hôm nay                                                  | như hôm nay                                                   |
| Chủ khoá/admin `?simulate=1` / `?preview=1`          | —                                                                                            | như hôm nay                                                  | nhánh chấm-không-lưu như hôm nay                              |

### 5.2 Bước 1 — đóng cửa ở server

Mục tiêu bước 1: sau commit này, **không** request không phiên nào nhận được dữ liệu học. Client
chưa cần sạch; client cũ gọi route khách sẽ nhận 401 (khách không còn vào được player nên không ai
thấy lỗi đó).

1. **`src/proxy.ts:165-172`** — bỏ ngoại lệ `sharedLearn` (`share` và `trial`). `/learn` không phiên ⇒
   login như mọi đường không công khai.
2. **`learn/layout.tsx`** — bỏ nhánh khách share (`:37-63`) và trial (`:65-74`); layout chỉ còn
   `<AuthGuard>`.
3. **`learn/page.tsx`** — `if (!user) redirect('/login?next=…')` vô điều kiện (giữ cách dựng URL từ
   `x-pathname` hiện có); bỏ `isTrial`/trial gate/`guest`/`isGuest`/`guestSuffix`/`isTrialGuest`.
   **Giữ** `shared`, `shareGranted`, `ShareClaimGate`, `ShareLinkNotice`, `simulate`, `preview`.
4. **`src/lib/course-access.ts`** — `getLessonGate`/`loadUnlockedIds` bỏ tham số `guestToken` và cookie
   mở khoá khách; không có user ⇒ `canView = false`. **Giữ** `readSimUnlockedModuleIds` (simulate).
   `canViewContent` trả `true` cho PUBLIC với mọi người — **giữ hàm**, nhưng mọi đường đọc nội dung
   phải đi qua kiểm phiên trước (xem 5–7).
5. **Route API** — với mỗi route trong bảng kiểm kê (§8.B): bỏ rate limit `guest-*:<ip>`, bỏ truyền
   `guestToken`/`verifyShareToken` fallback, dùng `requireAuth` (401) thay `getAuthContext` ở đường
   đọc nội dung. Cụ thể đáng chú ý:
   - `quiz/start` + `quiz/submit`: `ephemeral = preview || simulate` (bỏ `|| !user` **và**
     `|| !gate.canView`); cả `preview` lẫn `simulate` chỉ có hiệu lực khi `gate.isOwnerOrAdmin` (học
     sinh tự thêm `?simulate=1` không được né ghi lượt làm). Người có phiên nhưng không xem được bài ⇒
     **404 "Lesson not found"** như `content`/`quiz` đang trả hôm nay (không lộ bài tồn tại —
     _controller chốt_, thay chữ "403" ở bản nháp), không còn bốc đề/chấm không lưu. Bỏ khối `guestTicket`. `toPublicResults`/`quiz-public-result.ts` chỉ phục
     vụ nhánh `!gate.canView` ⇒ xoá ở bước 2.
   - `video-play`: bỏ đếm egress ẩn danh cho chủ khoá (`:33-43`).
   - `courses/[id]` GET: người không phiên — _controller chốt_: trả metadata, **che hết** media bài học
     (thay quy tắc "che trừ bài học thử" bằng "che tất cả"). Lý do: không tìm thấy client nào gọi
     route này ẩn danh, nhưng tắt hẳn có thể vỡ một đường công khai chưa thấy; che hết vẫn đạt G1.
   - `modules/[id]` GET, `courses/[id]/attachments` GET, `attachments/[id]/download` GET: không phiên ⇒ 401.
   - `access-unlock.ts handleUnlock` (unlock module/section/lesson): bỏ nhánh `isGuest`; **giữ** cookie
     simulate.
   - `courses/[id]/guest-progress`: xoá route (bước 1, vì nó nhận dữ liệu khách).
   - `courses/[id]/enroll`: không đổi.
6. **`src/utils/get-course-player.ts`** — bỏ `opts.guest` và các nhánh của nó; giữ `shareGranted`,
   `simulate`.
7. **`courses/[slug]/page.tsx` + `get-course-overview.ts`** — bỏ đường "khách có `?share=` xem trang
   giới thiệu khoá PRIVATE/DRAFT" (`page.tsx:79-80`, `get-course-overview.ts:101-103, 203`); bỏ nút
   "Học thử bài đầu" và truy vấn trial (`page.tsx:5, 37-41, 60-80, 102-117`). Trang giới thiệu không
   còn hiển thị khoá PRIVATE/DRAFT cho người không phiên nhờ token.
   _Controller chốt — tránh ngõ cụt:_ link trang giới thiệu có `?share=` **hợp lệ** (link cũ do nút
   "về khoá học" của khách sinh ra, `LessonPane.tsx:387`, `PlayerShell.tsx:232`, `learn/page.tsx:227`)
   ⇒ redirect sang `/courses/<slug>/learn?share=<token>`; từ đó đi đúng luồng G3 (không phiên ⇒ login
   giữ `next`; có phiên ⇒ `ShareClaimGate`). Token hỏng/thiếu ⇒ hành xử như khoá không token. Việc
   redirect chỉ để lộ điều link đó vốn đã cho, không lộ dữ liệu khoá.
8. **Đăng ký mới quay lại đúng link (G3, owner chốt 2026-11-22: sửa trong epic này).** Hôm nay
   người chưa có tài khoản mất token: link "Đăng ký" ở `LoginForm.tsx` (khối magic-no-account) và
   `login/page.tsx` (footer) trỏ `AUTH.routes.signUp` không kèm `next`; `signup/page.tsx:71` gửi
   `callbackURL: HOME`, nên xác minh email xong về trang chủ. Sửa: link sang `/signup` mang `next`
   hiện có; trang đăng ký đọc `next` bằng `readNextParam`/`safeNextPath` (`src/lib/safe-next.ts`) và
   dùng nó làm `callbackURL` (rơi về `HOME` khi không hợp lệ); kiểm cả nhánh đăng ký bằng Google từ
   `/signup` và cổng chọn vai trò (R-04) không làm rơi `next`. Nạp skill `auth`. Test đỏ trước: đăng ký
   từ `/login?next=/courses/x/learn?share=t` ⇒ `callbackURL` chứa đúng đường đó; `next` ngoài domain ⇒
   `HOME`.
9. **Cổng layout (G5)** — làm ngay trong bước 1, vì bước 1 đã chặn đường đo cũ:
   - `scripts/seed-qa-layout-course.ts`: ghi danh tài khoản học sinh test (email đọc từ env
     `STUDENT_EMAIL`, tài khoản phải có sẵn — script **không** tạo tài khoản, không in mật khẩu) vào lớp
     OPEN của khoá `qa-layout`; in URL player `/courses/qa-layout/learn` thay vì link `?share=`.
     Idempotent như hôm nay. Có thể bỏ `shareToken` khỏi khoá `qa-layout`.
   - `e2e/layout/player.spec.ts`, `e2e/layout/measure.ts`, `e2e/visual/no-visual-change.spec.ts`: đăng
     nhập bằng `STUDENT_*` như `learn-shell.spec` đã làm; bỏ `passGuestGateIfPresent` /
     `assertShareLinkStillValid`.
   - `LAYOUT_PLAYER_URL`: đổi nghĩa thành URL player (không token), hoặc bỏ hẳn và dựng từ
     `PROD_BASE_URL` + slug — **builder chọn**, cập nhật `deploy-oracle.yml:85, 98-100, 122`,
     `playwright.layout.config.ts:19-21`, `scripts/check-layout-guard.ts:91`, `ShareLinkNotice.tsx:35-36`
     cho khớp. CI đã đăng nhập bằng secret `LAYOUT_STUDENT_*` cho các spec khác — dùng lại. Ghi việc owner phải làm với secret GitHub vào Decision Log.

### 5.3 Bước 2 — xoá code chết

Theo bảng kiểm kê §8.C–F. Nguyên tắc:

- **Xoá file:** `GuestGate.tsx`, `src/lib/guest-sign.ts`, `guest-progress-claim.ts`, `course-trial.ts`,
  `src/utils/trial-redact.ts`, `quiz-public-result.ts`, và test của chúng.
- **Giữ nhưng thu gọn:** `SimulationSessionContext` / `useSimulationSession` chỉ còn mode `"simulate"`
  (bỏ `"guest"`, `"trial"`, `isGuest`, `name`/`setName`/`hydrated` nếu chỉ khách dùng, fallback
  `mode ?? "guest"`). `GuestAwareRail` / `GuestAwareProgressBar` **giữ** (simulate dùng) — đổi tên
  thành `SimulationAwareRail` / `SimulationAwareProgressBar` là _tuỳ builder_.
- **Bỏ nhánh khách** trong `PlayerShell`, `LessonPane`, `QuizRunner`, `VideoLessonPlayer`,
  `AssignmentSubmit`, `AttachmentList`, `DiscussionThread`, `LessonSideRail`, `PlayerRail`,
  `UnlockForm`, `useLessonNotes`, `CourseSettingsContext`, `LimitedAudioPlayer` (+ pass-through ở
  `QuizQuestionItem`, `QuizFieldMedia`), `useAssignmentAnswerKey`, `EnrollCta`, `CourseOverview`,
  `ShareClaimGate` (bỏ bước migrate + gọi `guest-progress`). Chỗ viết `simulate || isGuest` ⇒ còn
  `simulate`.
- **`share-access.ts`:** xoá `ShareGuest`, `resolveShareGuest`; `verifyShareToken` xoá nếu không còn
  caller (enroll có thể dùng `resolveSharedCourse`) — builder chọn. Giữ `generateShareToken`,
  `resolveSharedCourse`.
- **`validation.ts:1045`:** bỏ `guestTicket` khỏi schema.
- **i18n (vi + en cùng lúc):** xoá `courses.overview.trialCta`, `courses.player.trialEnroll`,
  `trialLocked`, `congratsGuestBody`, `courses.assignment.guestSubmittedNote`, khối `guest.*`,
  `shareLink.migrate.*`. **Viết lại** chữ hiện nói "link cho người khác học không cần tài khoản":
  `teach.share.subtitle`, `anyoneNote`, `statusPublicSub`, `SHARE_DISABLED`, gợi ý giới hạn audio
  (vi ~3985). Nghĩa mới: "Người có link đăng nhập rồi tự ghi danh vào khoá."
- **Comment** nhắc khách ở `SocialButtons.tsx:59`, `UtilityControls.tsx:11, 34`, `MascotFigure.tsx:5`,
  `page-pattern.ts:7`, `theme.ts:325`, `class-schedule.ts:23`, `module-gating.ts:103`,
  `quiz/audio-play/route.ts:32-35`: sửa cho đúng.
- **Tài liệu agent:** `CLAUDE.md` + `AGENTS.md` (giữ đồng nhất; dòng "`?share=` mở player không cần
  tài khoản" ở mục Layout invariants), skill `rbac` (+ bản `.agents`), `docs/auth.md:145, 149`,
  `docs/learning-platform-redesign.md:171`.
- **Pháp lý:** kiểm kê không thấy `/help`, `docs/legal-compliance.md`, trang privacy/terms nhắc khách
  — builder grep lại một lần; nếu sổ pháp lý có dòng về localStorage của khách thì cập nhật (bớt dữ
  liệu là hướng tốt).
- **localStorage/cookie mồ côi** (`guest-*`, `trial-*`, `lh-guest-unlock-*`): không dọn — vô hại, không
  còn code đọc. _(controller chốt)_

### 5.4 Test

- Test chỉ của khách/trial: xoá cùng file nguồn (danh sách §8.F).
- Bộ test hỗn hợp: bỏ ca khách; **thêm** ca chứng minh cửa đã đóng, viết trước (đỏ trước khi sửa):
  - mỗi route trong §8.B: request không phiên (kể cả có `?share=` hợp lệ / `guestTicket` / `trial=1`) ⇒
    401 (hoặc hành vi §5.2 cho `courses/[id]`), không có dữ liệu bài học trong body;
  - `proxy`: `/learn?share=` và `/learn?trial=1` không phiên ⇒ redirect login, `next` giữ nguyên query;
  - `learn/layout` + `learn/page`: không phiên ⇒ redirect, kể cả token hợp lệ;
  - `quiz/start` + `quiz/submit`: người có phiên, chưa ghi danh khoá PRIVATE, có token ⇒ 404 (A3);
    chủ khoá `simulate`/`preview` ⇒ vẫn chấm không lưu, 0 `QuizAttempt` (A1); học sinh tự gắn
    `?simulate=1`/`?preview=1` ⇒ vẫn ghi lượt làm;
  - trang giới thiệu khoá PRIVATE: `?share=` hợp lệ ⇒ redirect `/learn?share=`; token hỏng ⇒ như không
    token.
- Theo D-213: ca đủ vai (không phiên / học sinh ghi danh / học sinh chưa ghi danh có token / chủ khoá /
  co-teacher / admin) ở `getLessonGate` và hai route quiz.
- Bank coverage không hạ (A4). Coverage file mới ≥ ~70%.
- `npm run test:layout` chạy thật với tài khoản học sinh, dán số đo vào Decision Log (D-393). Các file
  `PlayerShell`, `LessonPane`, `PlayerRail` có thể nằm trong `scripts/check-layout-guard.ts` — kiểm.

## 6. Việc owner phải làm (ngoài code)

- Đặt/đổi secret GitHub theo lựa chọn của builder ở §5.2.9 (`LAYOUT_PLAYER_URL` đổi nghĩa hoặc bỏ).
- Chạy `npm run seed:qa-layout` trên production sau deploy để ghi danh tài khoản học sinh test.
- Thông báo giáo viên (nếu muốn): link chia sẻ giờ yêu cầu đăng nhập.

## 7. Để lại cho builder

- Chia bước 1 / bước 2 thành task trong plan; thứ tự task trong mỗi bước.
- Đổi tên `GuestAware*`; giữ hay xoá `verifyShareToken`; cách xử lý `LAYOUT_PLAYER_URL`.
- Cách viết test cụ thể (mock vs gọi handler thật), miễn chứng minh được đỏ trước.

## 8. Kiểm kê (2026-11-22, nhánh `fix/hardening-wave-5`)

Số dòng là tham chiếu lúc kiểm kê; builder đối chiếu lại trước khi sửa.

**A. Cửa vào:** `src/proxy.ts:165-172`; `learn/layout.tsx:5-7, 37-63, 65-74`; `learn/page.tsx:10, 21, 42,
61-66, 76-102, 109-112, 154-159, 188-197, 226-227, 236-300` (giữ `:74, 114-135, 150`);
`course-access.ts:10, 13-14, 292, 317-319, 333, 409-427, 436-440` (giữ `:314-316, 432-435`);
`share-access.ts:6, 42-55, 61-71`; `get-course-player.ts:5, 160, 220-226, 244, 258, 266, 402`;
`src/utils/trial-redact.ts` (cả file).

**B. Route API** (mọi route: rate limit `guest-*:<ip>` + `guestToken` vào `getLessonGate`):

| Route                                                             | Dòng chỉ của khách                                   | Giữ                             |
| ----------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------- |
| `lessons/[id]` GET                                                | 29-42                                                | gate + `canView`                |
| `lessons/[id]/content` GET                                        | 33-42, 46, 51-52                                     | `simulate`                      |
| `lessons/[id]/quiz` GET                                           | 58-67, 71, 77-78, 206                                | `simulate`/`staffBypass`        |
| `quiz/start` POST                                                 | 48-57, 61, 68-70, `!user` ở 83, 171, 280-294, 304    | `preview`/`simulate` 81-86, 106 |
| `quiz/submit` POST                                                | 39-48, 52, 58-60, 73, `!user` ở 95, 133-171, 236     | 94, 172-178, 226-241            |
| `quiz/check` POST                                                 | 27-42                                                | —                               |
| `assignment` GET                                                  | 28-41                                                | —                               |
| `assignment/hints` GET                                            | 26-39, 53-56                                         | 57-73                           |
| `submissions` GET                                                 | 45-58, 66-75                                         | —                               |
| `discussion` GET                                                  | 37-57 (`shapeGuest`), 65-78, 83-90                   | `shape`                         |
| `video-play` POST                                                 | 33-43, 50                                            | rate limit user 45              |
| `modules/[id]` GET                                                | 29-38, 59-61, 87-91, 108                             | —                               |
| `courses/[id]` GET                                                | 30-41, 54-73                                         | 51-52 (bỏ `shareToken`)         |
| `courses/[id]/attachments` GET                                    | 97-110, 137-141                                      | —                               |
| `attachments/[id]/download` GET                                   | 32-48                                                | —                               |
| `courses/[id]/guest-progress`                                     | cả route                                             | —                               |
| `access-unlock.ts` (`modules`/`sections`/`lessons` `[id]/unlock`) | 6, 9, 14, 89-92, 102, 105-111, 123-126, 140, 153-181 | cookie simulate 183-197         |

**C. Client:** như §5.3; dòng cụ thể — `PlayerShell.tsx:49, 70-71, 92-95, 103, 105-121, 129-148, 157-183,
231-232`; `LessonPane.tsx:85-127, 171-187, 253-261, 347-354, 387-432, 614-690, 720-752, 818-838, 872,
1013-1014, 1092-1131, 1176-1273, 1313-1349`; `QuizRunner.tsx:80-141, 177, 255-276, 435-509, 554-556, 601,
607/657/664/685 (giữ simulate), 707, 767, 833, 845, 885`; `VideoLessonPlayer.tsx:203-225, 285, 411,
478-509, 753-756, 961-964, 1060, 1097, 1311, 1337`; `AssignmentSubmit.tsx:104-116, 176-219, 287/353 (giữ
simulate), 294, 423, 561-573, 637-638`; `AttachmentList.tsx:32-42, 77-134`; `DiscussionThread.tsx:321-355`;
`LessonSideRail.tsx:58-59, 84-88, 107, 118, 360-361`; `PlayerRail.tsx:54-86, 396-443`;
`UnlockForm.tsx:40, 45, 64`; `useLessonNotes.ts:33-205`; `CourseSettingsContext.tsx:25-77`;
`LimitedAudioPlayer.tsx:49, 62`; `QuizQuestionItem.tsx:373, 392, 480`; `useAssignmentAnswerKey.ts:23,
32, 48`; `EnrollCta.tsx:32-49, 141-172`; `CourseOverview.tsx:34-44, 334-335`; `ShareClaimGate.tsx:26-40,
52, 55, 76-83, 93-115, 157-176`; `SimulationSessionContext.tsx:25, 41, 44`; `useSimulationSession.ts:12-17,
31-32`.

**D. Lib:** xoá `guest-sign.ts`, `guest-progress-claim.ts`, `course-trial.ts`, `quiz-public-result.ts`;
sửa `access-unlock.ts`, `lesson-attachments.ts:4-5, 39-59`, `validation.ts:1045`,
`get-course-overview.ts:101-103, 203`; **giữ** `client-ip.ts`.

**E. Ngoài mã:** i18n §5.3; tài liệu agent §5.3; cổng layout `package.json:27`,
`playwright.layout.config.ts:19-21`, `scripts/seed-qa-layout-course.ts:5, 13-14, 99, 116, 153-154, 222`,
`scripts/check-layout-guard.ts:91`, `deploy-oracle.yml:85, 88-89, 98-100, 122, 125-126`.

**F. Test chỉ của khách (xoá):** `guest-sign.test.ts`, `course-trial.test.ts`, `guest-progress-claim.test.ts`,
`api/courses/[id]/guest-progress/route.test.ts`, `GuestGate.test.tsx`, `trial-redact.test.ts`,
`quiz-public-result.test.ts`. **E2E sửa:** `e2e/layout/player.spec.ts`, `e2e/layout/measure.ts:86-127`,
`e2e/visual/no-visual-change.spec.ts:240-260`, `scripts/seed-qa-layout-course.test.ts`. **Bộ hỗn hợp
nhiều ca khách nhất:** `quiz/submit` (~59), `LessonPane` (~71), `useSimulationSession` (~39), `QuizRunner`
(~39), `PlayerShell` (~26), `VideoLessonPlayer` (~24+), `learn/page` (~23), `CourseSettingsContext` (~22),
`useLessonNotes` (~22), `quiz/start` (~21), `learn/layout` (~18).
