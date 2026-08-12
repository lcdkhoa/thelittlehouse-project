# Guest Mode & Share Link — Design Spec

**Date:** 2026-07-23
**Status:** Approved design, pending implementation plan
**Related:** D-41 (visibility), D-147 (overview/player split), D-150/151 (enroll rules), D-182 (proctoring), D-227 (full-simulation preview — the no-persist grading path this reuses)

## 1. Mục tiêu

Cho phép giáo viên chia sẻ một khóa học qua **link** (kiểu Google Drive), và cho **bất kỳ ai có link** vào học **với tư cách khách (Guest Mode)** — không cần tài khoản. Khách học nội dung thật, chấm điểm thật, nhưng **hệ thống không lưu tiến độ/điểm** (không ghi DB). Mục tiêu kinh doanh: hạ rào cản trải nghiệm để **thu hút đăng ký** — các hoạt động cần danh tính/lưu trữ (nộp bài, thảo luận, ghi chú, chứng chỉ) bị khóa và hiện CTA đăng ký.

> **Guest Mode ≠ "học thử/thi thử".** Không có nội dung rút gọn hay đề demo. Khách đi qua đúng nội dung thật; điểm khác biệt duy nhất là **ẩn danh + không lưu**.

## 2. Quyết định đã chốt (brainstorm 2026-07-23)

| #                    | Quyết định                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Phạm vi              | **Cấp khóa học** (share cả course, không phải từng bài).                                                                                  |
| Cơ chế link          | **Độc lập với `visibility`** — token riêng trên `Course`, không đụng enum DRAFT/PRIVATE/PUBLIC. Một khóa Riêng tư/Nháp vẫn bật được link. |
| Guest chỉ khi        | **"Bất kỳ ai có link"**. Chế độ "Giới hạn" = chỉ người được mời (email) như hiện tại, bắt buộc đăng nhập, không có guest.                 |
| Loại bài cho guest   | **Mở:** Bài đọc, Video (+ checkpoint), Trắc nghiệm. **Khóa:** Assignment, Discussion, Ghi chú/đánh dấu, Chứng chỉ → CTA đăng nhập.        |
| Lưu trạng thái guest | **localStorage** (theo courseId). F5/mở lại tab vẫn còn; không bao giờ ghi DB.                                                            |
| Chấm quiz guest      | Tái dùng **đường "chấm-không-lưu" của preview D-227** — đáp án ở lại server (không lộ client), không tạo `QuizAttempt`.                   |
| Gate theo tier       | **Không.** Miễn phí cho mọi teacher (mục tiêu growth).                                                                                    |
| Dialog chia sẻ       | **Một dialog chung** — mời email (tái dùng `CourseInvite`) + Quyền truy cập chung (Giới hạn ↔ Ai có link) + Copy link.                    |
| Danh tính guest      | Chỉ hỏi **tên** (xưng hô), lưu localStorage. Người đã đăng nhập mở link → bỏ qua, học bình thường (có lưu).                               |

## 3. Kiến trúc tổng quát

Guest Mode là một biến thể ẩn-danh của **preview mode** đã có: cả hai đều _render player + chấm điểm nhưng không ghi DB_. Khác biệt: preview = owner/admin đã đăng nhập; guest = không có session, được cấp quyền xem bởi **share token hợp lệ**.

```
Teacher                         Guest (ẩn danh)
  │ bật link (POST share)         │ mở /courses/[slug]/learn?share=<token>
  │ → Course.shareToken sinh ra   │ middleware: cho qua vì có ?share
  │ copy link                     │ loader: token khớp → viewer = { kind: "guest" }
  ▼                               │ dialog "Bạn là ai?" → nhập tên (localStorage)
Chia sẻ link  ───────────────────┤ học: content/quiz qua endpoint nhận token, KHÔNG ghi
                                  │ tiến độ hoàn thành: localStorage
                                  ▼ Assignment/Discussion/Notes/Cert → khóa + CTA đăng ký
```

## 4. Data model

Thêm **một** cột nullable vào `Course` (không migration phá hủy):

```prisma
model Course {
  // ...
  shareToken String? @unique   // null = link tắt ("Giới hạn"); có = "Ai có link" (Guest Mode bật)
}
```

- Token sinh bằng chuỗi ngẫu nhiên (crypto, ~16 hex). `@unique` để tra cứu O(1) `findUnique({ where: { shareToken } })`.
- **Bật** share = sinh token (nếu chưa có). **Tắt** = set `null`. **Xoay** (revoke) = sinh token mới → mọi link cũ chết ngay.
- Không thêm bảng, không đụng `CourseInvite`, không đụng `Visibility`.

## 5. Server: cấp quyền cho guest

### 5.1 Kiểu viewer

Hôm nay `CourseViewer` (course-access.ts) luôn là user đã đăng nhập. Thêm khái niệm **guest viewer** ở tầng loader/route, KHÔNG chèn vào `CourseViewer`:

```ts
type ShareGuest = { kind: "guest"; courseId: string }; // resolved từ token, không có id/email
```

Guest **chỉ** có quyền xem-đọc; mọi ghi DB đều từ chối. Việc phân giải:

```ts
// pseudo: src/lib/share-access.ts (server-only)
async function resolveShareGuest(slug, token): Promise<ShareGuest | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: { slug, shareToken: token }, // token khớp đúng khóa
    select: { id: true },
  });
  return course ? { kind: "guest", courseId: course.id } : null;
}
```

### 5.2 Middleware (`src/proxy.ts`)

`/courses/[slug]/learn` hiện session-gated. Cho qua khi có `?share=`:

```ts
// trong proxy(), trước optimistic auth gate:
const sharedLearn = /^\/courses\/[^/]+\/learn$/.test(pathname) && nextUrl.searchParams.has("share");
if (!isPublicPath(pathname) && !sharedLearn && !getSessionCookie(request)) {
  /* redirect login */
}
```

Token thật được kiểm ở loader (middleware chỉ nới cửa; không tin `?share` là hợp lệ).

> **⚠️ Gotcha đã vá (D-236):** middleware KHÔNG phải cổng duy nhất. `/courses/[slug]/learn`
> còn có **layout** `learn/layout.tsx` bọc `<AuthGuard>` (D-147). Next.js chạy **layout trước
> page** và layout **không nhận `searchParams`**, nên AuthGuard không thấy `?share=` → đá guest
> về `/login`. Đã sửa: layout đọc token từ header `x-pathname` (middleware set) và **chỉ** bỏ
> qua guard khi `resolveShareGuest(slug, token)` xác nhận guest hợp lệ; token vắng/sai/đã-xoay
> rơi xuống AuthGuard. Phải kiểm token **hợp lệ**, không chỉ có mặt `?share=` — vì
> `canViewCourse` trả true cho mọi khóa PUBLIC (append `?share=bất-kỳ` sẽ lọt).

### 5.3 Loader player (`learn/page.tsx`)

```ts
const user = await getCurrentUser();
const shareToken = typeof sp.share === "string" ? sp.share : undefined;
// Người đã đăng nhập: bỏ qua token, học bình thường (có lưu).
const guest = !user && shareToken ? await resolveShareGuest(slug, shareToken) : null;
if (!user && !guest) {
  /* middleware đã chặn; notFound() phòng hờ */
}
const data = await getCoursePlayerData(slug, user, { guest }); // guest → progress rỗng, enrolled=false
```

`getCoursePlayerData` nhận thêm `{ guest }`: khi là guest, bỏ qua truy vấn `LessonProgress`/`Enrollment` (guest chưa từng có), trả `progress.completed = 0`, `enrolled = false`, và **canView = true vì token hợp lệ** (bỏ qua visibility như một invite). Module gating (password/schedule) vẫn áp dụng — guest như học sinh chưa unlock.

### 5.4 Route đọc nội dung + quiz

Các route sau phải chấp nhận **guest via token** thay cho `requireAuth`, và **không ghi gì**:

| Route                                                  | Guest behavior                                                                                                                                                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/lessons/[id]/content`                        | Trả body R2 nếu token khớp khóa chứa lesson + module không khóa.                                                                                                                                                        |
| `POST /api/lessons/[id]/quiz/start`                    | Nhánh guest **giống hệt nhánh `preview`** (D-227): `drawServed`, trả câu hỏi đã strip đáp án, `attemptId: null`, **không** `assertLearner`, **không** kiểm enrollment, **không** kiểm cap, **không** tạo `QuizAttempt`. |
| `POST /api/lessons/[id]/quiz/submit`                   | Nhánh guest: chấm subset `servedQuestionIds` client gửi lên (đã có field optional từ D-227), trả kết quả + reveal, **không** tạo/ghi `QuizAttempt`.                                                                     |
| `POST /api/lessons/[id]/quiz/check` (checkpoint video) | Chấm một câu, không ghi (vốn đã client-friendly).                                                                                                                                                                       |

Cách nhận diện guest ở route: đọc `?share=<token>` từ request, `resolveShareGuest`, đối chiếu `courseId` của lesson. Không có token hợp lệ + không có session → 401 như cũ.

**Bảo mật:** guest đi đúng đường strip-đáp-án của học sinh thật (`stripChart`/`stripGroup`/`mathBlanks`…), nên đáp án **không** lộ ra client — khác hẳn phương án "bơm cả khóa xuống client" đã loại.

### 5.5 Route bị khóa cho guest (trả 401 + UI ẩn/CTA)

`submissions`, `submissions/upload`, `assignment` (nộp), `discussion` (post), `notes` (mọi ghi/đọc), `favorite`, certificate issue, `progress` (đánh dấu hoàn thành ghi DB) — guest không có session → giữ nguyên `requireAuth`, tự nhiên 401. UI player ẩn/khóa các mục này để không gọi tới.

## 6. Client: player ở Guest Mode

> **⚠️ Cập nhật kiến trúc (D-237).** §6 ban đầu để guest session trong `LessonPane`.
> Nhưng page remount `LessonPane` theo từng `?lesson=` (`key={lesson.id}`) → gate mở/đóng
> chớp mỗi lần chuyển bài (treo), và tiến độ localStorage không lên được rail/thanh tiến độ
> (chúng ăn dữ liệu **server** = 0 cho guest). Đã sửa: session (tên + tiến độ) nâng lên
> **`GuestSessionProvider`** cấp player (`src/contexts/GuestSessionContext.tsx`, bọc trong
> `PlayerShell`), sống 1 lần cho cả khóa. Gate = **`GuestGate`** full-screen (scrim brand đục
> phủ mascot `hi.webm`, **không** dùng MUI Modal) — thay `GuestEntryDialog` (đã xóa). Tiến độ
> hiển thị qua 2 adapter mỏng **`GuestAwareRail`/`GuestAwareProgressBar`** overlay
> `completedLessonIds` lên `PlayerRail`/`PlayerProgressBar` (giữ nguyên 2 component dùng chung;
> user thật đi thẳng qua). `LessonPane` đọc `useGuestSessionContext()`.

### 6.1 Truyền cờ guest

Loader truyền `isGuest` + `guestCourseId` xuống `PlayerShell`/`LessonPane` (song song với `preview`). Các nhánh render:

- **Băng-rôn Guest** (như băng-rôn preview): "Guest Mode — tiến độ & điểm sẽ không được lưu. Đăng nhập để giữ lại kết quả." + tên khách.
- **Tiến độ hoàn thành**: hook `useGuestProgress(courseId)` đọc/ghi `localStorage` key `guest-progress:<courseId>` → `{ completedLessonIds: string[], quizScores: Record<lessonId, {score,total}> }`. Cấp đúng shape mà `PlayerProgressBar`/`PlayerRail` cần (thay cho progress từ DB).
- **Quiz**: `QuizRunner` gọi start/submit với `?share=<token>`; kết quả hiển thị + lưu điểm vào localStorage; không giới hạn lượt.
- **Video checkpoint**: chấm client như hiện tại; đánh dấu hoàn thành vào localStorage.
- **Đánh dấu bài xong**: thay vì `POST progress`, ghi localStorage.

### 6.2 Bài bị khóa

`LessonPane` khi `isGuest` và lesson thuộc {ASSIGNMENT, DISCUSSION} → render `locked-panel`: icon khóa + "Cần tài khoản để …" + nút **Tạo tài khoản miễn phí** (`/signup?redirect=…`) + **Tôi đã có tài khoản** (`/login?redirect=…`). Notes/highlights UI ẩn hoàn toàn cho guest. Chứng chỉ: không hiện CTA phát chứng chỉ.

### 6.3 Dialog danh tính (`GuestEntryDialog`)

Hiện khi `isGuest && !localStorage['guest-name:<courseId>']`:

1. Hai lựa chọn: **Tôi đã có tài khoản** → `/login?redirect=<current>`; **Vào học với tư cách khách** → bước nhập tên.
2. Nhập tên → lưu `localStorage['guest-name:<courseId>']` → đóng dialog, bắt đầu học.

Tên chỉ để xưng hô; không gửi server, không tạo user.

## 7. Teacher: dialog chia sẻ

### 7.1 Nút

Thêm nút **"Chia sẻ khóa học…"** trong drawer cài đặt khóa (`CourseEditor`/course-detail drawer), dưới mục QUYỀN TRUY CẬP hiện có. Mục visibility cũ giữ nguyên.

### 7.2 `ShareCourseDialog` (dùng `ModernDialog`)

Một dialog gồm 3 phần (theo mockup đã duyệt):

1. **Mời email** — input + nút Mời, list người đã mời. Tái dùng API `CourseInvite` (`/api/courses/[id]/invites`). Vai trò luôn Học sinh.
2. **Quyền truy cập chung** — hàng chọn "Giới hạn" ↔ "Bất kỳ ai có link". Gạt sang "Ai có link" → gọi `POST share` (sinh token) → hiện hộp link + cờ "Ai có link sẽ vào học với tư cách khách (tiến độ không lưu)". Gạt về "Giới hạn" → `DELETE share` (token null).
3. **Copy link** + nút Xong.

### 7.3 API share

```
POST   /api/courses/[id]/share   → bật (sinh token nếu chưa có) | { rotate: true } để xoay. Trả { token, url }.
DELETE /api/courses/[id]/share   → tắt (token = null).
```

- RBAC: `requirePermission(req, "update", "course", { ownerId })` — owner **và co-teacher ACCEPTED** (nhất quán các thao tác course khác). Không gate tier.
- Audit: ghi `AdminAuditLog` (`resource="course"`, action `share_enable`/`share_disable`/`share_rotate`) để có dấu vết.

## 8. i18n

Mọi chuỗi mới (dialog chia sẻ, dialog danh tính, băng-rôn guest, panel khóa, CTA) thêm **cả vi & en** trong `src/i18n/messages/*`. Không hardcode (rule dự án).

## 9. Testing (bắt buộc, theo D-213)

Phủ **từng vai + chế độ**, assert hành vi quan sát được (không assert mock):

- **share-access.ts**: token đúng khóa → guest; token sai/đã xoay/khác khóa → null.
- **Loader/getCoursePlayerData**: guest → progress rỗng, enrolled=false, canView=true; module bị khóa (schedule/password) → guest vẫn bị khóa.
- **quiz/start & submit — parity**: một test **so nhánh guest và nhánh học-sinh-thật ra cùng câu hỏi đã-strip + cùng điểm** trên cùng đề (kiểu D-227), khác biệt duy nhất là guest `attemptId: null` và **không có** `QuizAttempt` nào được tạo (assert `prisma.quizAttempt.count` không đổi).
- **Route khóa**: guest gọi `submissions`/`discussion` post/`notes`/`progress` → 401; không ghi DB.
- **Share API**: owner bật→token xuất hiện; co-teacher ACCEPTED bật được; student/ngoài → 403; tắt→null; xoay→token đổi (link cũ chết); free-tier owner vẫn bật được (không gate).
- **middleware**: `/learn?share=x` không session → cho qua; `/learn` không session không share → redirect login.
- **Client**: `useGuestProgress` ghi/đọc localStorage đúng; `GuestEntryDialog` chỉ hiện khi chưa có tên; `LessonPane` guest khóa ASSIGNMENT/DISCUSSION + ẩn notes; băng-rôn guest hiện tên.

Coverage giữ ratchet ≥ mức hiện tại; file mới trong `src/lib`/`src/app/api`/component có logic đều kèm test.

## 10. Ngoài phạm vi (YAGNI)

- Không có bảng phiên guest, không lưu điểm guest server-side, không analytics guest.
- Không share cấp từng bài (chỉ cấp khóa).
- Không cho guest ở Assignment/Discussion/Notes dù ở dạng tạm.
- Không gate tier, không hạn mức lượt xem link.
- Không "chuyển tiến độ localStorage của guest thành tài khoản" khi họ đăng ký (có thể là follow-up sau).

## 11. Rủi ro & lưu ý

- **Middleware nới cửa `/learn?share`**: token thật vẫn phải kiểm ở loader — đừng tin query ở middleware.
- **Đường guest phải dùng đúng stripper đáp án** như học sinh thật, nếu không sẽ lộ đáp án (đây là lý do loại phương án client-thuần).
- **Không đụng đường persist của học sinh thật**: mọi nhánh guest là _thêm mới_, không sửa hành vi user đã đăng nhập (tránh hồi quy D-227/D-182).
- **Proctoring (D-182)**: nếu khóa bật proctoring, guest vẫn nhận `proctor` policy như học sinh (đường start đã trả `getProctorPolicy`); chấp nhận được vì guest đi đúng luồng thi.
- Xoay token là hành động phá hủy (link cũ chết) → xác nhận trong UI.
