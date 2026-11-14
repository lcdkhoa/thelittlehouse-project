# Đợt 3 "Lề vở": Phòng học

- **Ngày:** 2026-11-09
- **Trạng thái:** owner chốt làm gộp một đợt và các quyết định ở mục 3. Spec chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` mục 6 (đợt 3).
- **Thiết kế (board tải về):** `public/artifacts/Học sinh, Hôm nay-html/StudentHome.dc.html`, `Học sinh trên điện thoại-html`,
  `Thư viện khoá học-html/Catalog.dc.html`, `Trang khoá học-html/Course.dc.html`, `Trình học-html/Player.dc.html`.
- **Nhánh:** `feat/le-vo-phase2-teacher-desk` (chồng tiếp; tên nhánh giữ nguyên để khỏi tách chuỗi). Không merge.
- **Implementer:** OrcaRouter khi gọi được, không thì agy (D-440). File lớn (`LessonPane` 1268 dòng, `PlayerShell` 496) ⇒ agy.
- **Cổng thêm:** đụng file chịu lực (`PlayerShell`, `LessonPane`, `PlayerRail`, `LessonSideRail`, `LearnShell`, có thể `Header/visibility`,
  `Footer/visibility`) ⇒ **bắt buộc `npm run test:layout`** và dán số đo vào Decision Log (D-393).

## 1. Mục tiêu

Học sinh mở `/my-learning` và thấy việc của hôm nay: học tiếp, hạn nộp sắp tới, lời phê mới. Khách mở thư viện và trang khoá mà không bị
bắt đăng nhập. Trình học có lề kiểu vở. Khách vào bằng link chia sẻ làm được mọi thứ học sinh làm được, trừ việc ghi DB.

## 2. Hiện trạng đã đo (khảo sát 2026-11-09)

- `/my-learning` (`page.tsx:23-60`): `ClassInvitesPanel`, `MomentumPanel` (chuỗi ngày, XP, huy hiệu), `ResumeHero`, `CourseList`. Dữ liệu
  `getMyLearning()` (`data.ts:12-92`) **không có** hạn nộp, buổi học, bài nộp, điểm, lời phê. Không có helper "sắp tới" nào cho học sinh.
  Khung là `LearnShell` (chịu lực): nav Đang học / Đã hoàn thành / Ghi chú / Chứng chỉ / Thư viện; thanh tab điện thoại 4 mục.
- Hạn nộp của chính học sinh đã được tính theo từng bài (`submissions/route.ts:83`, `resolveDueAt` + `getLessonGate().lessonOverride`).
  Lớp đè hạn: `ClassScheduleOverride` (`dueSet/dueAt`, `windowSet/availableFrom/availableUntil`). Loader theo người xem:
  `loadViewerOverrides(userId, courseId)` (một khoá), `viewerOverrideWhere(userId)` (bộ lọc Prisma tái dùng được).
- Buổi học trực tiếp: **không có UI học sinh nào**; `GET /api/courses/[id]/sessions` lọc đúng lớp và ẩn `url` ngoài khung giờ.
- Lời phê: chỉ thấy trong trình học (`AssignmentSubmit.tsx:568-662`) và chuông thông báo.
- Khách: `/courses`, `/courses/category/*`, `/courses/level/*` bị chặn hai lớp (`proxy.ts` 307 + `AuthGuard` trong page). `/courses/[slug]`
  công khai với khoá PUBLIC. `EnrollCta` khách: "Đăng nhập để ghi danh".
- Trình học: `PlayerShell` (thanh trên có đồng hồ, chip đếm giờ thi, thanh tiến độ, chia sẻ, chế độ tập trung, cài đặt), `PlayerRail` (cây
  chương), `LessonPane` (đầu bài ghim, thân cuộn, chân Trước / Đánh dấu xong / Sau), `LessonSideRail` (Gợi ý, Phụ đề, Ghi chú, Tệp — đóng mặc
  định, chỉ desktop). Bài đọc: `renderDoc` trong `Box`; ghi chú/đánh dấu tô bằng CSS Highlight API, danh sách ở rail phải.
- Guest mode: 21 chỗ khách lệch học sinh (mục 7), 2 lỗ hạ tầng (rate limit, egress).

## 3. Quyết định của owner (2026-11-09)

| # | Quyết định |
| - | - |
| 1 | Làm gộp một đợt. |
| 2 | Lịch là trang `/my-learning/schedule`: danh sách theo ngày, 14 ngày tới + mục "Quá hạn"; không làm lịch lưới tháng. |
| 3 | Không làm "Học thử bài đầu" (để đợt 4). |
| 4 | Trình học: khung lề + khối "Lời nhắc" của giáo viên ra lề trái trên màn rộng; ghi chú học sinh vẫn ở rail phải. |
| 5 | Sửa hết lỗi guest V1 trong đợt này. |
| 6 | Khách đọc thảo luận, **ẩn tên + ảnh người viết**; không đăng bài. |
| 7 | Khách tải tệp qua link R2 ký hết hạn ngắn. |
| 8 | Ghi chú của khách + bộ đếm lượt làm (D-226) / lượt nghe (D-250) lưu localStorage (chỉ mang tính nhắc). |
| 9 | Cookie mở khoá chương của khách ký HMAC; route khách rate limit theo IP; lượt xem video của khách cộng egress của chủ khoá. |

## 4. Hôm nay của học sinh (`/my-learning`)

Theo board `StudentHome` (desktop 2 cột: chính + cột phụ; điện thoại 1 cột).
- **Đầu trang:** ngày (giờ VN, theo ngôn ngữ) + lời chào "Chào {tên}," và một câu theo số việc đến hạn trong ngày: có ⇒ "hôm nay còn N bài
  trước hạn", không ⇒ "hôm nay chưa có hạn nộp nào". Tên lấy phần tên gọi (từ cuối) khi có.
- **Học tiếp:** thẻ của `ResumeHero` vẽ lại theo board (môn, khoá, tên bài, thanh tiến độ "N/M bài", nút chính "Học tiếp"). Không có khoá
  đang học ⇒ thẻ gợi ý mở thư viện.
- **Sắp tới** (khối lề): tối đa 5 dòng, sắp theo thời điểm, trong 7 ngày tới, cộng mọi Bài tập **quá hạn mà chưa nộp**. Loại dòng:
  (a) hạn nộp Bài tập — hạn của **chính học sinh** (đè của lớp MANAGED đang học nếu có, `resolveDueAt`), nhãn "Chưa nộp" / "Đã nộp" / "Quá
  hạn" (màu bút đỏ ở lề); (b) bài/chương **mở** trong 7 ngày tới (`availableFrom` sau bây giờ, đã áp đè lớp), nhãn "Sắp mở"; (c) buổi học
  trực tiếp của khoá (lớp null hoặc lớp của học sinh), nhãn "Có lịch", có nút "Vào buổi học" khi trong khung giờ. Lề trái ghi "Hôm nay,
  20:00" / "Thứ Năm, 15:00". Mỗi dòng link tới bài (hoặc URL buổi học). Cuối khối: "Xem lịch" ⇒ `/my-learning/schedule`.
- **Lời phê mới** (khối lề): bài nộp GRADED/RETURNED có `feedback` không rỗng, `gradedAt` trong 14 ngày, tối đa 3, mới nhất trước. Lề trái
  là điểm (`grade`, định dạng theo ngôn ngữ) **chữ tay**; phải là tên bài, lời phê **chữ tay**, "Giáo viên {tên}, {thời gian tương đối}".
  RETURNED có nhãn "Cần sửa". Link tới bài.
- **Cột phụ:** ô chuỗi ngày nhỏ (D-433: chuỗi ngày, XP, huy hiệu hạ xuống ô nhỏ — một dòng chuỗi ngày + một dòng "Cấp N · X XP", huy hiệu
  đi vào link "Xem thành tích" mở danh sách cũ); lời mời vào lớp (`ClassInvitesPanel` dời sang cột phụ, giữ chấp nhận/từ chối); "Khoá đang
  học" (tên, lớp hoặc "Tự học", % tiến độ, thanh tiến độ; link vào khoá) + link "Khoá đã hoàn thành" ⇒ `/my-learning/completed`.
- Bỏ khỏi trang này: danh sách thẻ khoá lớn (`CourseList`) — huỷ ghi danh vẫn làm được ở trang khoá (`EnrollCta`). `CourseList` vẫn dùng ở
  `/my-learning/completed`.
- Dữ liệu: lib mới `getStudentToday(userId, now)` (server-only) trả `{ upcoming, remarks, dueTodayCount }`; dùng lại `resolveDueAt`,
  `applyLockOverride`, `viewerOverrideWhere`; số truy vấn không tăng theo số khoá (gom theo lô).

## 5. Lịch (`/my-learning/schedule`)

- Cùng nguồn `getStudentToday` (mở rộng tham số `rangeDays`), 14 ngày tới, nhóm theo ngày ("Hôm nay", "Ngày mai", "Thứ Năm, 12 tháng 11"),
  mục "Quá hạn" đầu trang. Dòng giống khối Sắp tới. Rỗng ⇒ một câu "14 ngày tới chưa có hạn nộp hay buổi học nào".
- **Nav `LearnShell`** (chịu lực) theo board: Hôm nay (`/my-learning`) · Khoá học (`/courses`) · Lịch · Ghi chú · Chứng chỉ. Thanh tab điện
  thoại: Hôm nay · Khoá học · Lịch · Tài khoản. "Đã hoàn thành" vào từ cột phụ.

## 6. Thư viện mở cho khách + trang khoá

- **Mở:** `proxy.ts` thêm `/courses` và regex `^/courses/(category|level)/[^/]+$` vào danh sách công khai; bỏ `AuthGuard` bắt buộc đăng
  nhập ở `courses/page.tsx`, `category/[slug]/page.tsx`, `level/[level]/page.tsx` — nhưng người **đã đăng nhập mà chưa chọn vai** vẫn đi qua
  cổng chọn vai (D-326) như cũ. Khách chỉ thấy khoá PUBLIC (kiểm truy vấn, có test). `/courses/[slug]/learn` vẫn cần ghi danh hoặc link chia sẻ.
- **Thư viện** theo board `Catalog`: đầu trang "Hôm nay muốn học gì?", ô tìm, hàng chip cấp học, các nhóm theo môn ("Xem tất cả N khoá"),
  thẻ khoá (môn, tên, meta "Giáo viên, N bài"). Giữ nguyên dữ liệu và bộ lọc hiện có của trang (D-363), chỉ đổi trình bày.
- **Trang khoá** theo board `Course`: breadcrumb "Thư viện, {môn}, {cấp}"; h1 + mô tả ngắn + "Giáo viên {tên}, N bài, khoảng H giờ học";
  "Chương trình học" kiểu lề (số chương ở lề, tên, "N bài, M phút", nhãn "Có bài kiểm tra"/"Có bài tập" khi có); phần giới thiệu (mô tả,
  "Bạn sẽ học được gì"); thẻ giáo viên ("Xem trang giáo viên"); cột phụ: bìa, CTA, bảng "Cấp học / Ngôn ngữ / Chứng chỉ". Bỏ tab (một trang
  dọc); chuyên đề (series) thành một mục khi có > 1 khoá. Bỏ thẻ "Hỏi đáp — sắp ra mắt". Giữ: yêu thích, chia sẻ, `ClassInviteBanner`, mọi
  trạng thái `EnrollCta`. Khách: nút **"Ghi danh miễn phí"** ⇒ `/login?next=/courses/{slug}`.

## 7. Trình học có lề

- **Thanh trên** theo board: nút về khoá (giữ `share` cho khách), thanh tiến độ "N/M bài" (popover chi tiết giữ nguyên), nút "Ghi chú" (mở
  rail phải tab Ghi chú) và "Tệp" (tab Tệp); giữ chip đếm giờ thi, chế độ tập trung, cài đặt đọc; nút chia sẻ vào menu "⋯"; bỏ đồng hồ.
- **Rail trái** kiểu lề: tên chương + "x/y bài"; mỗi bài một dòng lề (lề = ký hiệu trạng thái ✓/●/○/khoá; phải = tên + loại bài); giữ thu gọn
  chương, khoá lịch, tiến độ chương.
- **Thân bài đọc:** từ `lg` có cột lề trái (~160px). Khối callout `reminder` (D-442) nổi vào cột lề (chữ tay), dưới `lg` hiện tại chỗ.
  Đầu bài: "{loại bài}, {N} phút" + h1. Ghi chú/đánh dấu của học sinh giữ nguyên cơ chế.
- **Chân bài:** "Bài trước" (ghost) và nút chính: bài tự đánh dấu được ⇒ **"Xong, sang bài tiếp"** (đánh dấu xong rồi chuyển); đã xong ⇒
  "Sang bài tiếp"; còn điều kiện chưa đạt (xem đủ video, qua bài kiểm tra) ⇒ nút phụ "Sang bài tiếp" + dòng trạng thái. Bài cuối ⇒ "Hoàn
  thành khoá" về trang khoá.
- Không đổi luật cuộn/chiều cao (D-392); đo bằng `test:layout`.

## 8. Guest mode — sửa 21 chỗ lệch V1

Luật: **V1** khách làm được mọi thứ học sinh ghi danh làm được; **V2** khách không ghi gì của mình vào DB. Mọi route mở cho khách: chấp nhận
`?share=` qua `verifyShareToken(courseId, token)` chỉ khi **chưa đăng nhập**, rồi đi đúng đường học sinh (payload đã lược đáp án).

| # | Chỗ | Cách sửa |
| - | - | - |
| 1 | Đề/hướng dẫn Bài tập bị khoá | `LessonPane` không thay bằng `GuestLockedPanel`; `GET submissions` có nhánh khách trả `publicAssignment`, `submission: null`. |
| 2 | Nộp Bài tập | Dùng đường "nộp không lưu" sẵn có của chế độ mô phỏng cho khách; ghi rõ "Bài nộp của khách không được lưu"; đánh dấu xong cục bộ. |
| 3 | Gợi ý/đáp án mẫu | Khách chỉ mở được theo nhánh thời gian (quá hạn + không cho nộp muộn); nhánh "đã nộp" không áp (không chứng minh được). |
| 4 | Đọc thảo luận | `GET discussion` có nhánh khách; tên + ảnh người viết thay bằng nhãn vai ("Học sinh"/"Giáo viên"). |
| 5 | Đăng thảo luận | Ô soạn thay bằng lời mời đăng nhập (đã có sẵn chế độ đọc). |
| 6 | Tab Phụ đề | Hiện cho khách (dữ liệu đã gửi xuống). |
| 7 | Tải tệp | Route tải nhận `?share=`; link R2 ký TTL ngắn cho khách; vẫn áp khoá bài. |
| 8 | Mở khoá mật khẩu | Nhánh khách của `handleUnlock` không ghi DB, đặt cookie **ký HMAC** (khoá tách từ `BETTER_AUTH_SECRET` + nhãn riêng) gắn (khoá, đích, token); `getLessonGate`/`loadUnlockedIds`/loader đọc cookie này cho khách; rate limit theo IP. |
| 9 | Nút về khoá đẩy ra /login | Mang `share` theo; trang khoá nhận `?share=` hợp lệ để hiện tổng quan (cả khoá PRIVATE), CTA khách "Tiếp tục học". |
| 10 | Ghi chú/đánh dấu | Bản localStorage của `useLessonNotes` (khoá `guest-notes:{courseId}`). |
| 11 | Banner hoàn thành | Tính từ tiến độ cục bộ; không có chứng chỉ (V2 — giới hạn chấp nhận), câu "Đăng ký để nhận chứng chỉ". |
| 12 | Quay lại bài kiểm tra đã làm | Thẻ đã làm + xem lại từ lần làm lưu localStorage. |
| 13 | Quay lại video đã xong | `completed` tính cả tiến độ cục bộ của khách. |
| 14 | Điểm học tiếp | Lưu bài cuối ở localStorage, chuyển trang phía client khi không có `?lesson`. |
| 15 | Cài đặt đọc | localStorage cho khách, không gọi PUT. |
| 16 | Khôi phục bài làm dở | Bỏ điều kiện `isAuthenticated` khi khôi phục. |
| 17 | Trần lượt làm | Đếm cục bộ như chế độ mô phỏng (chỉ nhắc). |
| 18 | Trần lượt nghe | Server gửi ngân sách lượt nghe cho khách; đếm cục bộ. |
| 19 | Checkpoint video không chấm | `quiz/check` có nhánh khách. |
| 20 | Giờ thi không kiểm ở server | `/start` trả `startedAt` đã ký cho khách, `submit` kiểm. Bằng chứng giám sát của khách không lưu (V2 — chấp nhận). |
| 21 | Server tin bộ câu do client gửi | `/start` trả bộ câu đã ký cho khách, `submit` kiểm chữ ký. |

Hạ tầng: rate limit theo IP (lấy `x-forwarded-for` đầu tiên, khuôn `device-link/route.ts:21`) cho mọi route khách vào được; `video-play` có
nhánh khách cộng egress vào chủ khoá (ghi vào dòng sử dụng của **chủ khoá**, không phải dữ liệu của khách).

## 9. Không làm

- Học thử bài đầu; lịch lưới tháng; ghi chú học sinh ra lề; chứng chỉ cho khách; nhận/đăng thảo luận của khách.
- Không đổi mô hình quyền của học sinh/giáo viên; không schema, không migration.

## 10. Test theo vai và chế độ

- `getStudentToday`: hạn đè của lớp MANAGED đang học vs hạn khoá; lớp OPEN theo hạn khoá; bài đã nộp; quá hạn chưa nộp; bài mở trong 7 ngày
  (đã áp đè); buổi học lớp khác không hiện; lời phê ngoài 14 ngày không hiện; khoá DRAFT không lộ.
- Khách: `/courses`, trang môn, trang cấp học trả 200, chỉ khoá PUBLIC; người đăng nhập chưa chọn vai vẫn qua cổng chọn vai.
- Mỗi chỗ ở mục 8: test khách (token đúng / sai / thiếu) so với học sinh cho **cùng kết quả** (V1) và **không ghi DB** (V2: assert không gọi
  `create/update/upsert`); người đã đăng nhập không dùng được token.
- Trình học: nút "Xong, sang bài tiếp" theo 3 trạng thái; lời nhắc ra lề chỉ từ `lg`.

## 11. Tiêu chí xong

- Cổng: lint, typecheck, `test:i18n`, `test:input-labels`, `test:style-literals`, `test:new-files`, `npm test`, build exit 0.
- `npm run test:layout` xanh (export `TEACHER_*`/`STUDENT_*`/`LAYOUT_PLAYER_URL`), số đo dán vào Decision Log.
- Trình duyệt: `/my-learning`, `/my-learning/schedule` (học sinh), `/courses` + trang khoá (khách ẩn danh), trình học (học sinh + link chia
  sẻ) ở 1440px và 390px.
- Review Opus 4 vai sạch hoặc chỉ còn lỗi nhỏ.
