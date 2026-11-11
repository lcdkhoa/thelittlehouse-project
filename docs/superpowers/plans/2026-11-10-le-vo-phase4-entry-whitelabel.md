# Đợt 4 "Lề vở": Cửa vào và white label — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ), agy cho file lớn hoặc khi OrcaRouter 429 (D-440). Controller (Claude Opus effort
> high) kiểm diff, chạy cổng, đột biến, `test:layout`, trình duyệt, review, ghi ledger.

**Goal:** khách học thử được bài đầu của khoá PUBLIC (và chỉ bài đó, cả ở API), hai landing `/teaching` và `/learning` theo board, onboarding
3 bước theo vai, và không còn tên thương hiệu viết cứng.

**Architecture:** Một hàm server duy nhất quyết bài học thử. `getLessonGate` là chốt quyền: người xem không phiên chỉ được `canView` khi có
`?share=` hợp lệ hoặc bài là bài học thử. Route API coi mọi người xem không phiên đã qua cổng là khách V2. `trial=1` chỉ sống ở URL trang
(proxy, layout, page), không cần ở API.

**Spec:** `docs/superpowers/specs/2026-11-10-le-vo-phase4-entry-whitelabel-design.md` (owner duyệt 2026-11-10, commit `ca0c123a`).

**Lệch spec có chủ đích (controller chốt, báo owner):**

- Spec 4.4 nói route nhận thêm `trial=1` làm dấu. Plan **bỏ dấu đó ở API**: route xử lý mọi người xem không phiên như khách và để
  `getLessonGate` quyết. Kết quả an toàn bằng hoặc hơn (rate limit áp cho mọi request không phiên), và client không phải gắn thêm tham số
  ở ~16 chỗ gọi API.
- Spec 5.1 nói "canonical". Root layout không có `metadataBase`, nên canonical dựng URL tuyệt đối bằng helper `siteBaseUrl()` (Task 7).

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, push, tag. Không schema, không migration, không lệnh ghi DB.
- **File chịu lực:** `Header/visibility.ts`, `Footer/visibility.ts`, `PlayerRail.tsx`, `LessonPane.tsx`, `PlayerShell.tsx`. Không đổi
  chuỗi chiều cao/cuộn (D-392). Controller chạy `npm run test:layout` sau Task 6 và Task 7.
- Khách V2: không `create/update/upsert/delete` nào cho request không phiên. Mỗi route mở cho khách có test assert điều đó.
- Người đã đăng nhập: hành vi mọi route **không đổi**. Mỗi route sửa ở Task 3–4 giữ test cũ xanh nguyên văn.
- Chữ vi và en đủ cặp. Không hardcode màu, cỡ chữ, bo góc. Mọi input có `id` và nhãn. Route tiếng Anh không dấu (D-434).
- agy: không đụng `.claude/settings.json`, không `git checkout/restore/stash/reset` toàn repo, không `npm test` toàn bộ, không `next
dev/start/build`, không Playwright, không đọc `.env*`.
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ file đã sửa.

## Review Focus

1. Khách đổi `?lesson=` sang bài thứ hai trên URL học thử ⇒ chuyển về bài học thử, payload RSC không chứa `videoUrl`, `audioUrl`,
   `audioTranscript`, tệp của bài khác. Task 5.
2. Khách `share` hợp lệ trên khoá **PUBLIC** vẫn đọc được mọi bài qua `GET /assignment` và `GET /api/lessons/[id]` (hai route này hôm nay
   không truyền `guestToken`, chỉ sống nhờ lỗ PUBLIC). Task 3.
3. Bài học thử là bài thi có giờ (exam): khách học thử bấm Bắt đầu ⇒ nhận `guestTicket`, nộp ⇒ được chấm, không ghi DB. Task 4 + Task 6.
4. Giáo viên khoá bài đầu bằng lịch đã hết hạn (`availableUntil` quá khứ) ⇒ khoá không có học thử, nút không hiện. Task 1 + Task 5.
5. Tệp cấp **khoá** (lessonId null) không tải được bằng chế độ học thử, và không hiện trong trình học thử. Task 3 + Task 5.
6. `GET /api/modules/<id>` và `GET /api/courses/<id>/attachments` không cookie trên khoá PUBLIC ⇒ không lộ link media hay tên
   tệp của bài khác bài học thử. Task 3.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase4/progress.md`; thử OrcaRouter, `agy-doctor`.

### Task 1: Bài học thử

**Files:** Create `src/lib/course-trial.ts` (+ `.test.ts`). `import "server-only"`.

**Produces:**

```ts
type LockCols = {
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
};
export interface TrialCourseShape {
  visibility: Visibility;
  modules: Array<
    { id: string; sortOrder: number } & LockCols & {
        sections: Array<{ id: string; sortOrder: number } & LockCols>;
        lessons: Array<{ id: string; sortOrder: number; sectionId: string | null } & LockCols>;
      }
  >;
}
export function pickTrialLessonId(course: TrialCourseShape, now: Date): string | null;
export async function getTrialLesson(
  where: { id: string } | { slug: string },
  now?: Date,
): Promise<{ courseId: string; slug: string; lessonId: string } | null>;
```

- Thứ tự = thứ tự trình học (`get-course-player.ts:366-385`): chương theo `sortOrder`; trong chương, bài không nhóm (`sectionId` null)
  theo `sortOrder` trước, rồi từng nhóm theo `sortOrder` với bài của nhóm theo `sortOrder`. Chương rỗng bỏ qua. Lấy bài **đầu tiên**.
- Bài đó khoá ⇒ `null`, không xét bài kế. Khoá tính bằng `computeAccessLock({ tiers: lessonLockTiers({module, section, lesson},
NO_OVERRIDES), unlockedIds: new Set(), isOwnerOrAdmin: false, now })`.
- `visibility !== "PUBLIC"` ⇒ `null`. `getTrialLesson` chỉ select đúng các cột của `TrialCourseShape` rồi gọi `pickTrialLessonId`.

**Test (`course-trial.test.ts`, gọi `pickTrialLessonId` với dữ liệu tay):**

- `picks ungrouped lesson before section lessons in the first module`
- `skips empty first module`
- `returns null when first lesson is locked` — một ca cho mỗi: mật khẩu ở chương, ở nhóm, ở bài; `availableFrom` tương lai;
  `availableUntil` quá khứ. Không trả bài thứ hai.
- `returns null for PRIVATE, DRAFT, and a course with no lessons`
- `getTrialLesson` với prisma mock: `where: {slug}` và `where: {id}` cùng trả `{courseId, slug, lessonId}`.

Đột biến controller: bỏ chốt khoá ⇒ đỏ; đảo thứ tự nhóm/không nhóm ⇒ đỏ.

### Task 2: Chốt `getLessonGate`

**Files:** Modify `src/lib/course-access.ts` (`getLessonGate`, khoảng dòng 406-420), `src/lib/course-access.test.ts` (hoặc file test
gate hiện có — grep `getLessonGate` trong `*.test.ts`).

- Người xem `null`: `canView = isGuestWithShare || isTrialLesson`. `isTrialLesson` = `(await getTrialLesson({ id: mod.courseId }))
?.lessonId === lessonId`. Chỉ tính `isTrialLesson` khi `!user && !isGuestWithShare` (tránh truy vấn thừa).
- Người đã đăng nhập: giữ nguyên `canViewContent(...)`. `getCourseViewAccess`, `canViewOverview`, `canViewContent` **không đổi**.
- Chữ ký `getLessonGate` không đổi.

**Test:** `anonymous + PUBLIC + non-trial lesson ⇒ canView false` (hôm nay true — phải ĐỎ trước khi sửa); `anonymous + trial lesson ⇒
canView true`; `anonymous + valid share on PUBLIC second lesson ⇒ true`; `anonymous + PRIVATE first lesson ⇒ false`; `enrolled student
second lesson ⇒ true` (không đổi); `signed-in not enrolled on PUBLIC ⇒ true` (không đổi).

### Task 3: Route đọc (GET) cho người xem không phiên

**Files (route + test cùng thư mục):** `src/app/api/lessons/[id]/content/route.ts`, `quiz/route.ts` (GET), `discussion/route.ts` (GET),
`assignment/route.ts` (GET), `[id]/route.ts` (GET), `video-play/route.ts`, `src/lib/lesson-attachments.ts` (`canDownloadAttachment`),
`src/app/api/attachments/[id]/download/route.ts`.

Khuôn chung cho mỗi route:

- `anon = !user`. Khi `anon`: rate limit theo IP **trước** khi tính gate (giữ khoá `guest-*` và hạn mức đang có), và luôn truyền
  `guestToken: shareToken` vào `getLessonGate`.
- Từ chối khi `anon && !gate.canView`, giữ đúng mã lỗi route đang dùng cho "không có quyền" (content/quiz trả 404, nơi khác 401).
- Mọi nhánh khách V2 đang rẽ theo `isGuest` (= có `share`) đổi sang rẽ theo `anon && gate.canView`. Ẩn tên/ảnh/id người viết thảo luận
  áp cho mọi `anon`.
- `assignment` GET và `[id]` GET: thêm đọc `share` + truyền `guestToken` (Review Focus 2).
- `canDownloadAttachment`: `anon` không token hợp lệ ⇒ chỉ cho khi `attachment.lessonId !== null` và bằng `lessonId` của
  `getTrialLesson({ id: attachment.courseId })`. Tệp cấp khoá ⇒ từ chối.
- **Hai route không đi qua `getLessonGate` nhưng cùng lỗ (controller rà 2026-11-11):**
  - `src/app/api/modules/[id]/route.ts` GET gác bằng `canViewContent` ⇒ hôm nay người xem không phiên đọc được `videoUrl`,
    `bunnyVideoId`, `audioUrl`, `audioTranscript` của mọi bài chưa khoá trong khoá PUBLIC. Không client nào gọi GET này (chỉ
    `CourseEditor` gọi PATCH/DELETE). Sửa: `anon` không `share` hợp lệ ⇒ bốn trường đó `null` cho mọi bài khác bài học thử.
  - `src/app/api/courses/[id]/attachments/route.ts` GET (gác bằng `canViewContent`) ⇒ `anon` không `share` hợp lệ chỉ nhận dòng
    có `lessonId` bằng bài học thử (không tệp cấp khoá, không tệp bài khác). Payload chỉ là metadata (không URL) nhưng vẫn lộ
    tên tệp.
- Route dùng `requireAuth` (`notes`, `progress`, `resume`, `submissions/upload`, `quiz/audio-play`) đã trả 401 cho người xem
  không phiên — **không đổi**, mỗi route thêm một test chốt 401 cho `anon` nếu chưa có.

**Test mỗi route (bốn ca, assert payload/mã trả, không assert lời gọi mock trừ phần "không ghi DB"):** khách không token + bài học thử ⇒ 200
và không gọi `create/update/upsert/delete`; khách không token + bài thứ hai PUBLIC ⇒ bị từ chối (ĐỎ trên code cũ); khách `share` hợp lệ +
bài thứ hai PUBLIC ⇒ 200; học sinh ghi danh ⇒ 200 như cũ. Tải tệp: thêm ca tệp cấp khoá ở chế độ học thử ⇒ từ chối.

### Task 4: Route làm bài cho người xem không phiên

**Files:** `quiz/start/route.ts`, `quiz/submit/route.ts`, `quiz/check/route.ts`, `submissions/route.ts` (GET), `assignment/hints/route.ts`
(+ test cùng thư mục).

- Cùng khuôn Task 3. Chốt sớm `if (!user && !isGuest) 401` và `if (!user && !validShareToken) 401` đổi thành một chốt sau gate:
  `if (!user && !gate.canView) 401`.
- `guestTicket` (exam) cấp cho mọi `anon && gate.canView`. Payload ticket hiện có trường token chia sẻ ⇒ để trường đó tuỳ chọn; submit
  kiểm ticket khớp `lessonId` + `courseId`, và khớp token chỉ khi ticket có token.
- Không ghi DB cho `anon` (giữ nguyên V2).

**Test:** như Task 3, cộng `trial guest: start exam ⇒ guestTicket; submit with it ⇒ graded, no DB write`; `ticket minted for lesson A
rejected on lesson B`.

### Task 5: Cửa vào học thử (server)

**Files:** `src/proxy.ts` (`sharedLearn`, dòng ~142), `src/app/courses/[slug]/learn/layout.tsx`, `learn/page.tsx`,
`src/app/courses/[slug]/page.tsx`, `src/app/courses/components/overview/EnrollCta.tsx` (+ `CourseOverview` truyền prop), Create
`src/utils/trial-redact.ts` (+ `.test.ts`). Test cùng thư mục cho mỗi file sửa.

**Produces:**

```ts
// src/utils/trial-redact.ts — thuần, không server-only
export function redactForTrial(modules: PlayerModule[], trialLessonId: string): PlayerModule[];
// bài khác trialLessonId: videoUrl, bunnyVideoId, audioUrl, audioTranscript = null; attachments = []; áp cho CẢ groups[].lessons và lessons
export function trialEnrollHref(slug: string): string; // `/login?next=${encodeURIComponent(`/courses/${slug}`)}`
```

- `proxy.ts`: `sharedLearn` nhận cả `searchParams.has("trial")`.
- `layout.tsx`: không phiên, không `share`, có `trial` ⇒ `getTrialLesson({ slug })` có ⇒ render children; không ⇒ `AuthGuard` như cũ.
- `page.tsx`, người xem không phiên, không `share` hợp lệ:
  - không `trial=1` ⇒ `redirect` về `/login?next=<url hiện tại>` (phòng thủ khi proxy bị vượt);
  - `trial=1`, `getTrialLesson({ slug })` null ⇒ `redirect(/courses/${slug})`;
  - `lesson` khác bài học thử (hoặc thiếu) ⇒ `redirect(/courses/${slug}/learn?lesson=<trial>&trial=1)`;
  - hợp lệ ⇒ `isGuest = true`, `shareToken` undefined, `modules = redactForTrial(...)`, `courseAttachments = []`, không đọc nội dung bài
    nào khác, truyền `trial={ lessonId, enrollHref: trialEnrollHref(slug) }` cho `GuestAwareRail` và `trialEnrollHref` cho `LessonPane`
    (Task 6). `prevHref`/`nextHref` = null.
- Có phiên: bỏ qua `trial`. Có cả `share` lẫn `trial`: luồng `share`.
- Trang khoá: `!user && !shared && visibility PUBLIC` ⇒ `getTrialLesson({ id })`; có ⇒ `trialHref =
/courses/${slug}/learn?lesson=<id>&trial=1`, ngược lại `null`. `EnrollCta` nhận `trialHref?: string | null`, hiện nút phụ
  `t("courses.overview.trialCta")` ("Học thử bài đầu" / "Try the first lesson") khi khác null.

**Test:** page — bốn nhánh redirect trên, cộng `trial render passes redacted modules (no videoUrl of lesson 2 in props)`, `signed-in with
trial=1 ⇒ normal flow`, `share + trial ⇒ share flow`. Layout — trial hợp lệ không qua `AuthGuard`, trial không có bài ⇒ `AuthGuard`. Proxy —
`/courses/x/learn?trial=1` không cookie ⇒ cho qua; `/courses/x/learn` không cookie ⇒ chuyển `/login`. Trang khoá — khách thấy nút khi có
bài học thử, không thấy khi `null`; học sinh/giáo viên/admin đã đăng nhập không thấy. `redactForTrial` — bài học thử giữ nguyên, bài khác
bị xoá trường ở cả hai mảng.

### Task 6: Trình học ở chế độ học thử (client, file chịu lực)

**Files:** `src/app/courses/components/PlayerRail.tsx`, `GuestAwareRail.tsx`, `LessonPane.tsx`, `VideoLessonPlayer.tsx`,
`AssignmentSubmit.tsx`, `AttachmentList.tsx`, `DiscussionThread.tsx`, `LessonSideRail.tsx`, `src/components/quiz/LimitedAudioPlayer.tsx`,
`src/hooks/useAssignmentAnswerKey.ts`, `QuizRunner.tsx` (+ test).

- `PlayerRail` / `GuestAwareRail`: prop `trial?: { lessonId: string; enrollHref: string } | null`. Khi có: mọi bài khác `lessonId` hiện
  icon khoá và link tới `enrollHref`; bài học thử như bình thường.
- `LessonPane`: prop `trialEnrollHref?: string | null`. Khi có: chân bài chỉ còn một nút chính `t("courses.player.trialEnroll")`
  ("Đăng nhập để ghi danh" / "Sign in to enroll") trỏ `trialEnrollHref`; không nút Bài trước, Sang bài tiếp, Xong; không banner hoàn thành.
- Điều kiện **hành vi** khách đang viết `isGuest && shareToken` (ví dụ `VideoLessonPlayer.tsx:481, 753, 963, 1066, 1318`) đổi thành
  `isGuest`. Chuỗi query chỉ gắn `share=` khi có `shareToken` (không gắn gì cho học thử). Grep lại toàn bộ `isGuest && shareToken` và
  `isGuest && !!shareToken` trong `src/app/courses`, `src/components`, `src/hooks`; ghi từng chỗ vào commit message là "hành vi" hay
  "query".

**Test:** rail — học thử: bài khác có link `enrollHref` và nhãn khoá, bài học thử link bình thường; không `trial` ⇒ y như cũ. LessonPane —
`trialEnrollHref` ⇒ đúng một nút chính, không "Sang bài tiếp". VideoLessonPlayer — khách học thử (`isGuest`, không token) gặp checkpoint
bắt buộc ⇒ được chấm qua `quiz/check` không có `share` trong URL; không hiện "signInToTake". So **cùng kết quả** với khách `share`.

Controller: `npm run test:layout` sau task này.

### Task 7: Route landing và dữ liệu

**Files:** Create `src/app/teaching/page.tsx`, `src/app/learning/page.tsx`, `src/lib/landing-data.ts`, `src/lib/site-url.ts` (mỗi file

- test). Modify `src/app/page.tsx`, `src/app/sitemap.ts`, `src/proxy.ts` (`PUBLIC_PATHS`), `src/components/Header/visibility.ts`,
  `src/components/Footer/visibility.ts` (+ test).

**Produces:**

```ts
// src/lib/landing-data.ts (server-only) — tách nguyên từ app/page.tsx, bỏ truy vấn heroRail, featured take 3
export interface LandingData {
  featured: LandingFeaturedCourse[];
  plans: LandingPlan[];
  stats: LandingStats;
}
export async function getLandingData(): Promise<LandingData>; // lỗi DB ⇒ danh sách rỗng + LANDING_STATS_FALLBACK
// src/lib/site-url.ts
export function siteBaseUrl(): string; // đúng logic đang có ở sitemap.ts:8-11
```

- `/teaching`, `/learning`: server component, `dynamic = "force-dynamic"`, đọc `getCurrentUser()` **không** redirect, render `<Landing
lane="teacher"|"student" viewerRole={user?.role ?? null} {...data} />`. `generateMetadata`: title + description từ i18n
  (`landing.meta.teaching.*`, `landing.meta.learning.*`), `alternates.canonical = siteBaseUrl() + path`.
- `/`: giữ redirect người đã đăng nhập; khách ⇒ `<Landing lane="teacher" viewerRole={null} {...data} />`.
- `PUBLIC_PATHS` thêm `/teaching`, `/learning`. `isHeaderHidden`, `isFooterHidden` ẩn đúng hai path đó (so khớp bằng, không tiền tố
  trần). Sitemap thêm hai URL, dùng `siteBaseUrl()`.

**Test:** visibility — `/teaching`, `/learning` ẩn; `/teachingx`, `/learning/x` không ẩn. Proxy — hai path không cookie ⇒ cho qua. Page —
có phiên ⇒ không redirect, `viewerRole` truyền đúng; `/` có phiên ⇒ redirect như cũ. Sitemap có hai URL. `getLandingData` lỗi prisma ⇒
fallback.

Controller: `npm run test:layout` sau task này.

### Task 8: Áo landing theo board

**Files:** Modify `src/components/Landing/index.tsx`, `content.ts`, `MarketingSections.tsx`, `GradebookProofCard.tsx` (+ test). Create
`LaneDoors.tsx`, `GradedPaperCard.tsx`, `WeekStrip.tsx` (+ test cho file có nhánh). Delete `HeroChapterRail`, `MascotVideo`,
`MascotFigure`, `AudienceFits`, `LinkSpine`, `LaneSwitch` cùng test — grep trước, chỉ xoá khi không còn ai import. `WeatherScene` ở lại.

- Nguồn thiết kế: `public/artifacts/Landing, hai làn, , teaching và learning-html/Main.dc.html` (cấu trúc 7 khối và `COPY` vi/en). Thứ tự
  khối, chữ và hành vi theo spec mục 5.3.
- `Landing` props: `{ lane: LandingLane; viewerRole: string | null; featured; plans; stats }`. Bỏ state làn.
- `LaneDoors`: hai `Link` tới `/teaching`, `/learning`; link của `lane` có `aria-current="page"`.
- Nút chính: khách ⇒ CTA của làn (giáo viên `/signup`, học sinh `/courses`, như hiện tại). Có phiên ⇒ `homeFor(viewerRole)` với nhãn
  `landing.cta.teacherHome` / `studentHome` / `adminHome` ("Vào Bàn giáo viên" / "Vào Hôm nay" / "Vào trang quản trị").
- Số trong copy ("15 học sinh", "20 môn") lấy từ `stats` qua `factValue` hoặc tham số i18n, không viết cứng. Gói và ghế từ `plans`.
- Lời phê trên `GradedPaperCard` dùng biến font chữ tay của đợt 2b (grep `Playpen`).
- Tên brand: `useBrand().siteName` (cả `alt` của logo).

**Test:** `/teaching` render khối giáo viên (sổ chấm, "Một tuần dạy học", gói); `/learning` render khối học sinh (bài đã chấm, "Bạn không
phải trả đồng nào"); `LaneDoors` `aria-current` đúng cửa; nút chính đủ 4 vai (khách, student, teacher, admin); số ghế miễn phí đổi theo
`stats.freeStudentCap` (đột biến: đổi stats ⇒ chữ đổi).

### Task 9: Chọn vai 3 bước

**Files:** `src/components/Auth/RoleChoiceCard.tsx`, `src/app/onboarding/role/page.tsx`, `src/app/signup/page.tsx`, i18n (+ test).

- `RoleChoiceCard` prop `steps?: string[]`: hiện thành `<ol>` đánh số 1–3 dưới mô tả, ở cả `size` `sm` và `lg`.
- Khoá i18n `auth.roleSteps.teacher` = ["Tạo khoá học", "Soạn bài đầu tiên", "Mở lớp và gửi link"], `auth.roleSteps.student` = ["Mở link
  của thầy cô", "Ghi danh vào khoá", "Học bài đầu tiên"] (en tương ứng). Nếu catalog không chứa mảng thì dùng 3 khoá `step1..3`.
- `/onboarding/role`: tiêu đề "Bạn đến để dạy hay để học?" / "Are you here to teach or to learn?", dòng phụ "Lựa chọn này quyết định trang
  đầu tiên bạn thấy. Bạn đổi lại được trong phần tài khoản." (en tương ứng). Thay câu `auth.onboarding.title` cũ có tên brand.

**Test:** thẻ có `steps` ⇒ 3 `listitem` đúng thứ tự; không `steps` ⇒ không có list. Hai trang truyền đúng bước cho đúng vai.

### Task 10: Hôm nay — bước khởi đầu

**Files:** `src/lib/teacher-today.ts` (+ test), `src/app/teach/components/today/TeacherToday.tsx` (+ test), Create
`src/app/teach/components/today/StarterChecklist.tsx` (+ test), `src/app/my-learning/page.tsx`, Create
`src/app/my-learning/components/today/StudentStarterCard.tsx` (+ test).

**Produces:**

```ts
// thêm vào TeacherToday (cả nhánh hasCourses false)
starter: {
  hasCourse: boolean;
  hasLesson: boolean;
  hasStudent: boolean;
  firstCourseId: string | null;
}
```

- Phạm vi `teacherCourseScope(user)`. `hasLesson`: có `lesson` trong các khoá đó. `hasStudent`: có `enrollment` với `userId != user.id`
  trong các khoá đó. `firstCourseId`: khoá mới tạo nhất trong phạm vi.
- `StarterChecklist` hiện khi còn ít nhất một cờ false. Bước 1 chưa xong ⇒ `CreateCourseButton`. Bước 2 ⇒ link
  `/teach/courses/${firstCourseId}`. Bước 3 ⇒ link `/teach/classroom/${firstCourseId}`. Bước xong có dấu tick và chữ gạch hoặc mờ.
- `TeacherToday`: `hasCourses` false ⇒ checklist thay trạng thái rỗng; `hasCourses` true và còn bước ⇒ checklist đứng đầu trang.
- `StudentStarterCard`: học sinh 0 lượt ghi danh ⇒ thẻ tĩnh 3 bước (cùng khoá i18n Task 9) + nút `/courses` "Tìm khoá học".

**Test:** lib — từng tổ hợp cờ; giáo viên phụ ACCEPTED chỉ có khoá dạy phụ ⇒ `hasCourse` true; lượt ghi danh của chính giáo viên không
tính `hasStudent`. UI — đủ ba cờ ⇒ không render; thiếu bước 2 ⇒ link đúng `firstCourseId`. Student — 0 khoá ⇒ thẻ; ≥1 khoá ⇒ không.

### Task 11: White label

**Files:** `src/components/Footer/content.ts` + `Footer/index.tsx`, `src/i18n/messages/vi.ts` + `en.ts`, nơi gọi các khoá đổi,
`src/lib/email/templates.ts`, `src/app/api/courses/[id]/certificate/revoke-request/route.ts`. Create `src/brands/no-hardcoded-brand.test.ts`.

- Footer `rights` lấy `useBrand().siteName` (bỏ trường `rights` khỏi content nếu không còn dùng).
- i18n: `header.easterEggTitle`, `help.subtitle`, câu `join.intro`, câu còn lại có tên brand ⇒ biến `{brand}`; nơi gọi truyền `siteName`.
  `common.appName`: grep nơi dùng; còn dùng ⇒ thay bằng `siteName`, không ⇒ xoá ở cả vi và en.
- Email admin/thanh toán: tiêu đề và `footnote` dùng hằng tên brand mặc định đã có ở đầu `templates.ts` (`BRAND`); `revoke-request` dùng
  tên brand mặc định từ registry thay `[Little House]`.
- Test quét: duyệt `src/**/*.{ts,tsx}`, bỏ `src/brands/**`, `src/components/Legal/content.ts`, `*.test.*`; bỏ comment (`//…` và
  `/*…*/`) trước khi so; tìm chính xác `Ngôi Nhà Nhỏ`, `Nhà Nhỏ`, `Little House` (phân biệt hoa thường; tên skin "Nhà nhỏ" không khớp).
  Ngoại lệ thêm vào allowlist phải kèm lý do trong file. Kiểm test khớp một project trong `vitest.config.ts` (chạy riêng thấy 1 test).

**Test:** test quét xanh sau khi dọn; đột biến controller: thêm lại chữ "Ngôi Nhà Nhỏ" vào `Landing/index.tsx` ⇒ đỏ.

### Task 12: [Controller] Cổng, trình duyệt, ghi nhận

- lint, typecheck, `test:i18n`, `test:new-files`, `test:style-literals`, input-labels, toàn bộ vitest, build.
- `npm run test:layout` (giết `next start` cũ theo CommandLine trước build), dán số đo.
- Trình duyệt 1440 và 390: `/`, `/teaching`, `/learning`, `/signup`, `/onboarding/role` (cần tài khoản chưa chọn vai — không có thì ghi
  rõ là chưa kiểm), không tràn ngang, không request ≥ 400. Học thử trên một khoá PUBLIC thật: bài đầu mở; sửa `lesson` ⇒ về bài đầu;
  `curl` không cookie tới `/api/lessons/<bài 2>/content` ⇒ bị từ chối; tới bài học thử ⇒ 200.
- Review Opus 4 vai (tối đa 3 vòng), Decision Log D-444, memory.
