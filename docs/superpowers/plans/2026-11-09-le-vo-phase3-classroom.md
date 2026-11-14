# Đợt 3 "Lề vở": Phòng học — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ), agy cho file lớn / khi OrcaRouter 429 (D-440). Controller (Claude Opus effort high)
> kiểm diff, chạy cổng, đột biến, `test:layout`, trình duyệt, review, commit ledger.

**Goal:** trang Hôm nay + Lịch cho học sinh, thư viện và trang khoá mở cho khách, trình học có lề, và khách qua link chia sẻ ngang quyền học
sinh (trừ ghi DB).

**Spec:** `docs/superpowers/specs/2026-11-09-le-vo-phase3-classroom-design.md` (owner duyệt 2026-11-09). Mục 8 của spec là bảng 21 chỗ guest.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge/push/tag. Không schema, không migration, không lệnh ghi DB.
- **File chịu lực** (`scripts/check-layout-guard.ts`): `PlayerShell`, `LessonPane`, `PlayerRail`, `LessonSideRail`, `LearnShell`,
  `Header/visibility`, `Footer/visibility`, `player-route`. Không đổi chuỗi chiều cao/cuộn (D-392); controller chạy `npm run test:layout`
  sau Task 6, 7, 3 và dán số đo vào Decision Log.
- Guest: chỉ khi **chưa đăng nhập** mới đọc `?share=` (`verifyShareToken(courseId, token)`); người đã đăng nhập không dùng token. V2: không
  `create/update/upsert/delete` nào cho dữ liệu của khách — mỗi route mở cho khách có test assert điều đó.
- Chữ vi/en đủ cặp; không hardcode màu/cỡ chữ/bo góc; mọi input có `id` + nhãn; không `sticky` mới.
- agy: KHÔNG đụng `.claude/settings.json`, không `git checkout/restore/stash` toàn repo, không chạy `npm test` toàn bộ (controller chạy).
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ file đã sửa.

## Review Focus

1. Học sinh thuộc lớp MANAGED có hạn đè muộn hơn: Sắp tới / Lịch hiện hạn của lớp, không phải hạn khoá. Task 1.
2. Khách mở `/courses` thấy khoá PRIVATE/DRAFT? Không được. Task 4.
3. Cookie mở khoá của khách bị sửa tay (đổi đích, đổi token) ⇒ không mở. Task 8.
4. Khách gửi bộ câu / `startedAt` giả ở submit ⇒ bị từ chối. Task 9.
5. Thảo luận khách đọc không lộ tên, ảnh, id người viết (kể cả trong payload JSON). Task 9.

---

### Task 0: [Controller] Commit spec + plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase3/progress.md`; thử OrcaRouter, `agy-doctor`.

### Task 1: `getStudentToday` (lib dữ liệu)

**Files:** Create `src/lib/student-today.ts` (+ `.test.ts`).
**Produces:**
```ts
export type UpcomingKind = "DUE" | "OPENS" | "LIVE";
export interface UpcomingItem {
  kind: UpcomingKind; at: Date; courseId: string; courseSlug: string; courseTitle: string;
  className: string | null;               // lớp MANAGED của học sinh, null = tự học
  lessonId: string | null; title: string;
  status?: "NOT_SUBMITTED" | "SUBMITTED" | "OVERDUE";   // chỉ DUE
  liveUrl?: string | null;                // chỉ LIVE, chỉ khi trong khung giờ (khuôn sessions/route.ts:89-94)
}
export interface RemarkItem {
  submissionId: string; lessonId: string; courseSlug: string; lessonTitle: string;
  grade: number | null; maxPoints: number; feedback: string; status: "GRADED" | "RETURNED";
  gradedAt: Date; teacherName: string | null;
}
export interface StudentToday { overdue: UpcomingItem[]; upcoming: UpcomingItem[]; remarks: RemarkItem[]; dueTodayCount: number }
export async function getStudentToday(
  userId: string, now: Date, opts?: { rangeDays?: number; upcomingLimit?: number; remarksLimit?: number },
): Promise<StudentToday>
```
- Phạm vi: các Enrollment của học sinh, khoá không DRAFT (khuôn `my-learning/data.ts`). Đè của lớp: một truy vấn
  `classScheduleOverride` theo `viewerOverrideWhere(userId)` cho mọi khoá, nhóm theo khoá; hạn = `resolveDueAt`; mở bài = `availableFrom`
  sau khi `applyLockOverride` (bài, nhóm, chương — lấy mốc sớm nhất còn trong tương lai). Mặc định `rangeDays` 7, `upcomingLimit` 5,
  `remarksLimit` 3. `overdue` = DUE đã qua hạn mà chưa có Submission (không giới hạn trong `rangeDays`, tối đa 20). `dueTodayCount` = DUE
  trong ngày hôm nay giờ VN (`vnDayStart`) chưa nộp. LIVE: `LiveSession` của khoá, `classId` null hoặc lớp của học sinh, trong khoảng.
  Lời phê: Submission của học sinh GRADED/RETURNED, `feedback` không rỗng (trim), `gradedAt` ≥ now − 14 ngày.
- Số truy vấn cố định, không vòng lặp theo khoá.
- [ ] Test (prisma mock): hạn đè lớp MANAGED vs hạn khoá; lớp OPEN theo hạn khoá; `dueSet:true dueAt:null` ⇒ không có DUE; bài đã nộp ⇒
  SUBMITTED; quá hạn chưa nộp ⇒ overdue; OPENS chỉ khi trong khoảng; LIVE lớp khác bị loại, url null ngoài khung; lời phê > 14 ngày / rỗng
  bị loại; khoá DRAFT bị loại; giới hạn số dòng; `dueTodayCount` theo giờ VN (mốc 23:30 UTC = sáng hôm sau ở VN).

### Task 2: Trang Hôm nay của học sinh

**Files:** `src/app/my-learning/page.tsx`, components mới trong `src/app/my-learning/components/today/` (`StudentTodayHeader`, `UpcomingList`,
`RemarksList`, `SideCourses`, `MomentumMini`) (+ test mỗi component có logic), `ResumeHero.tsx` (vẽ lại), `ClassInvitesPanel.tsx` (cho phép
đặt ở cột phụ — chỉ đổi bố cục), `vi.ts`, `en.ts`.
- Theo spec §4. Lưới `{ md: "minmax(0,1fr) 320px" }`, một cột dưới `md`. Khối dùng khuôn lề (lề trái cố định, phải nội dung) như
  `TeacherToday`. Chữ tay `var(--lh-font-hand)` cho điểm + lời phê. `MomentumMini` dùng lại `utils/momentum.ts`, link "Xem thành tích" mở
  dialog chứa `MomentumPanel` cũ (không mất huy hiệu).
- [ ] Test: lời chào theo `dueTodayCount` (0 / 2); Sắp tới hiện nhãn đúng trạng thái và link đúng; LIVE có nút "Vào buổi học" chỉ khi có
  `liveUrl`; Lời phê hiện điểm + lời phê có `data-hand`; rỗng mỗi khối có câu rỗng; "Xem lịch" ⇒ `/my-learning/schedule`.

### Task 3: Trang Lịch + nav học sinh

**Files:** Create `src/app/my-learning/schedule/page.tsx` (+ test), component `ScheduleList` (+ test); Modify `src/components/AppShell/LearnShell.tsx`
(chịu lực) (+ test), `vi.ts`, `en.ts`.
- Spec §5. `getStudentToday(userId, now, { rangeDays: 14, upcomingLimit: 200 })`; nhóm theo ngày giờ VN ("Hôm nay", "Ngày mai", "Thứ Năm,
  12 tháng 11"); "Quá hạn" đầu trang.
- Nav desktop: Hôm nay `/my-learning` · Khoá học `/courses` · Lịch `/my-learning/schedule` · Ghi chú · Chứng chỉ. Tab điện thoại: Hôm nay ·
  Khoá học · Lịch · Tài khoản. Không đổi chiều cao thanh tab (`--lh-tabbar-h`).
- [ ] Test: nhóm ngày đúng ranh giới VN; rỗng; nav có 5 mục đúng href và mục hiện tại `aria-current`.

### Task 4: Mở thư viện cho khách

**Files:** `src/proxy.ts` (+ test), `src/app/courses/page.tsx`, `courses/category/[slug]/page.tsx`, `courses/level/[level]/page.tsx` (+ test),
`src/components/AuthGuard/index.tsx` (thêm chế độ cho phép khách) (+ test), các component trình bày thư viện, `vi.ts`, `en.ts`.
- `proxy.ts`: `PUBLIC_PATHS` thêm `/courses`; `PUBLIC_REGEX` thêm `^/courses/(category|level)/[^/]+$`.
- `AuthGuard` thêm prop `allowAnonymous?: boolean`: không có phiên ⇒ render children (không redirect); có phiên ⇒ chạy đúng cổng chọn vai
  + vai như cũ. Ba trang dùng `allowAnonymous`.
- Truy vấn thư viện cho khách: chỉ `visibility: PUBLIC` (kiểm hàm dựng where hiện có; nếu đang dựa vào user thì thêm nhánh `null`).
- Trình bày theo spec §6 (board `Catalog`), giữ dữ liệu/bộ lọc D-363.
- [ ] Test: proxy cho `/courses`, `/courses/category/x`, `/courses/level/y` đi qua khi không cookie, `/courses/x/learn` vẫn 307; AuthGuard
  `allowAnonymous` không phiên ⇒ children, có phiên chưa chọn vai ⇒ redirect cổng chọn vai; truy vấn khách chỉ PUBLIC.

### Task 5: Trang khoá học

**Files:** `src/app/courses/[slug]/page.tsx` (+ test), `src/app/courses/components/overview/*` (`CourseOverview`, `EnrollCta`,
`SyllabusAccordion` → `CurriculumLedger`) (+ test), `vi.ts`, `en.ts`.
- Spec §6 (board `Course`): một trang dọc, bỏ tab, bỏ thẻ "Hỏi đáp — sắp ra mắt", series thành mục khi > 1 khoá. Chương trình kiểu lề.
- Khách: CTA "Ghi danh miễn phí" ⇒ `/login?next=/courses/{slug}`.
- **Guest #9:** `searchParams` nhận `share`; không đăng nhập + `resolveSharedCourse(slug, share)` hợp lệ ⇒ render tổng quan (cả PRIVATE), CTA
  khách = "Tiếp tục học" ⇒ `/courses/{slug}/learn?share=…`; redirect tương thích (`?lesson=`…) giữ `share`.
- [ ] Test: khách PUBLIC thấy "Ghi danh miễn phí" đúng href; khách + share hợp lệ trên PRIVATE thấy tổng quan + "Tiếp tục học" mang share;
  share sai ⇒ hành vi cũ (redirect login); học sinh đã ghi danh / chủ khoá / giáo viên giữ CTA cũ; không còn tab.

### Task 6: Trình học — thanh trên + rail lề

**Files:** `PlayerShell.tsx`, `PlayerRail.tsx`, `PlayerProgressBar.tsx` (+ test), `learn/page.tsx` (`backHref` mang share — guest #9), `vi.ts`, `en.ts`.
- Spec §7: thanh trên = nút về khoá · thanh tiến độ "N/M bài" · "Ghi chú" · "Tệp" · (chip giờ thi, tập trung, cài đặt) · menu "⋯" (chia sẻ).
  Bỏ đồng hồ. "Ghi chú"/"Tệp" mở `LessonSideRail` đúng tab (đưa trạng thái tab đang mở lên context dùng chung, không đổi chiều cao).
- Rail: dòng lề (ký hiệu trạng thái ở lề, tên + loại bài ở phải), đầu chương "x/y bài"; giữ thu gọn, khoá lịch, tiến độ.
- [ ] Test: nút về khoá mang `share` khi khách; "Ghi chú" mở rail tab Ghi chú; rail hiện ký hiệu trạng thái đúng (xong/đang/chưa/khoá);
  menu ⋯ có chia sẻ; không còn đồng hồ.

### Task 7: Trình học — thân bài có lề + chân bài

**Files:** `LessonPane.tsx` (+ test), `src/styles/css/index.css` hoặc `sx` cục bộ cho lề, `vi.ts`, `en.ts`.
- Bài đọc từ `lg`: thân có cột lề trái 160px; `[data-callout="reminder"]` nổi vào lề (`float:left; width:160px; margin-left:-176px`), dưới
  `lg` hiện tại chỗ. Đầu bài: "{loại}, {N} phút" + h1.
- Chân bài: "Bài trước" + nút chính theo 3 trạng thái (spec §7); bài cuối "Hoàn thành khoá".
- [ ] Test: 3 trạng thái nút; bài cuối; lời nhắc có class/thuộc tính để CSS nổi ra lề (assert thuộc tính, phần đo lề do `test:layout`/trình duyệt).

### Task 8: Hạ tầng guest — ký, IP, mở khoá, egress

**Files:** Create `src/lib/guest-sign.ts`, `src/lib/client-ip.ts` (+ test); Modify `src/lib/access-unlock.ts`, `src/lib/course-access.ts`,
`src/utils/get-course-player.ts`, unlock routes, `src/app/api/lessons/[id]/video-play/route.ts`, `VideoLessonPlayer.tsx` (+ test).
**Produces:**
```ts
// guest-sign.ts (server-only). Khoá = HMAC-SHA256(BETTER_AUTH_SECRET, "lh-guest:" + purpose).
export function signGuest(payload: Record<string, unknown>, purpose: string, ttlSec?: number): string;   // base64url(payload).sig
export function verifyGuest<T>(token: string | null | undefined, purpose: string): T | null;           // timingSafeEqual, hết hạn ⇒ null
// client-ip.ts
export function clientIp(req: Request): string;   // x-forwarded-for đầu tiên, rỗng ⇒ "anonymous"
```
- Guest #8: nhánh khách của `handleUnlock` (chưa đăng nhập + token hợp lệ): kiểm mật khẩu như cũ, **không** `recordUnlock`, đặt cookie
  httpOnly `lh-guest-unlock-{courseId}` = `signGuest({ courseId, token, ids: [...] }, "unlock")` (gộp id cũ); rate limit
  `enforceRateLimit("guest-unlock:" + clientIp(req), { name: "guest-unlock", limit: 10, windowSec: 60 })`. `getLessonGate` /
  `loadUnlockedIds` / loader đọc cookie đã ký **chỉ cho khách** và chỉ khi `token` trong cookie khớp token hiện tại.
- #23: `video-play` nhánh khách cộng egress vào chủ khoá (`recordVideoPlay` như học sinh), rate limit theo IP; client đo cả khi khách.
- [ ] Test: ký/kiểm (sửa 1 ký tự ⇒ null, sai purpose ⇒ null, hết hạn ⇒ null); cookie khách mở đúng đích, cookie sửa tay / token khác ⇒ không
  mở; nhánh khách không ghi `ModuleUnlock`/`SectionUnlock`/`LessonUnlock`; video-play khách ghi egress chủ khoá, không đăng nhập + token sai ⇒ 404.

### Task 9: API cho khách (guest #1, 3, 4, 7, 18, 19, 20, 21 + rate limit)

**Files:** `api/lessons/[id]/submissions/route.ts`, `.../assignment/hints/route.ts`, `.../discussion/route.ts`, `api/attachments/[id]/download/route.ts`
+ `src/lib/lesson-attachments.ts`, `.../quiz/route.ts`, `.../quiz/start/route.ts`, `.../quiz/submit/route.ts`, `.../quiz/check/route.ts`,
`.../content/route.ts` (+ test mỗi route).
- #1 `GET submissions` nhánh khách ⇒ `{ role:"student", assignment: publicAssignment, submission: null }`.
- #3 hints nhánh khách: chỉ mở khi `dueAt && !allowLate && now > dueAt` (hạn khoá), còn lại `locked: true`.
- #4 `GET discussion` nhánh khách: mọi tin nhắn bỏ `userId`/tên/ảnh, chỉ giữ nhãn vai (`STUDENT`/`TEACHER`); POST/DELETE vẫn `requireAuth`.
- #7 download: `?share=` + `verifyShareToken(attachment.courseId)` + khoá bài như học sinh; presign TTL 300 giây cho khách.
- #18 quiz GET / start: gửi ngân sách lượt nghe cho khách. #19 `quiz/check` nhánh khách (không ghi gì).
- #20/#21 `start` nhánh khách trả `guestTicket = signGuest({ lessonId, startedAt, served: [ids] }, "quiz", durationSec + 600)`; `submit` khách
  bắt buộc `guestTicket` hợp lệ, cùng `lessonId`, chấm theo `served` trong vé, kiểm quá giờ như học sinh; thiếu/sai vé ⇒ 400.
- Rate limit `guest-<route>:` + IP cho mọi nhánh khách (content, quiz GET/start/submit/check, submissions GET, hints, discussion GET, download).
- [ ] Test mỗi route: khách token đúng ⇒ cùng payload học sinh (đã lược); token sai/thiếu ⇒ 404 như cũ; người đã đăng nhập gửi token ⇒
  không được nâng quyền; **không gọi ghi DB** ở nhánh khách; discussion payload không chứa `userId`/tên/ảnh; submit với vé sửa tay / bộ câu
  khác ⇒ 400; quá giờ ⇒ từ chối như học sinh.

### Task 10: Client cho khách (guest #1, 2, 5, 6, 9-client, 10–18)

**Files:** `LessonPane.tsx`, `LessonSideRail.tsx`, `AssignmentSubmit.tsx`, `DiscussionThread.tsx`, `AttachmentList.tsx`, `UnlockForm.tsx`,
`QuizRunner.tsx`, `VideoLessonPlayer.tsx`, `notes/useLessonNotes.ts`, `src/hooks/useAssignmentAnswerKey.ts`, `src/hooks/useSimulationSession.ts`,
`src/contexts/CourseSettingsContext.tsx`, `src/components/quiz/LimitedAudioPlayer.tsx`, `learn/page.tsx` (+ test mỗi file).
- Theo bảng spec §8: bỏ `GuestLockedPanel` cho Bài tập/Thảo luận/mật khẩu; mọi fetch mang `share` khi khách; nộp Bài tập theo đường mô phỏng
  không lưu + câu "Bài nộp của khách không được lưu"; tab Phụ đề; ghi chú localStorage `guest-notes:{courseId}` (không đụng khoá `guest-`
  đang "đóng băng" của `useSimulationSession`); banner hoàn thành từ tiến độ cục bộ (không chứng chỉ); quiz đã làm + xem lại từ
  localStorage; video `completed` tính tiến độ cục bộ; điểm học tiếp localStorage; cài đặt đọc localStorage; khôi phục bài làm dở; đếm
  lượt làm/lượt nghe cục bộ; gửi `guestTicket` khi nộp.
- [ ] Test theo hành vi cho từng mục, so khách với học sinh ở cùng màn; khách không gọi API ghi (notes POST, progress, resume, settings PUT).

### Task 11: [Controller] Kiểm, đo, review, ghi nhận

- [ ] Đột biến mỗi task. Toàn bộ cổng + build. `npm run test:layout` (export biến tài khoản + `LAYOUT_PLAYER_URL`) — dán số đo.
- [ ] Trình duyệt (chỉ đọc): `/my-learning`, `/my-learning/schedule` (học sinh), `/courses` + trang khoá (ẩn danh), trình học (học sinh + link
  chia sẻ) ở 1440px/390px.
- [ ] Review Opus 4 vai (≤ 3 vòng); D-443 vào Decision Log; memory.
