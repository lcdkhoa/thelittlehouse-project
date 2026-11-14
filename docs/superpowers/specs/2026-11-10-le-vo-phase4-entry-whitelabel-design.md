# Lề vở — Đợt 4: Cửa vào và white label

- **Ngày:** 2026-11-10
- **Trạng thái:** chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` (mục 3, 6).
- **Board thiết kế (đã tải về, gitignore):**
  - `public/artifacts/Landing, hai làn, , teaching và learning-html/Main.dc.html`: landing hai làn.
  - `public/artifacts/Đăng nhập và chọn vai-html/Auth.dc.html`: chọn vai với 3 bước.
  - `public/artifacts/Theme và white label-html/Skins.dc.html`: mục "Dọn đường cho white label".
- **Nhánh:** chồng tiếp trên `feat/le-vo-phase2-teacher-desk` (sau `701bca19`). Chỉ merge khi xong
  cả epic.

## 1. Vì sao làm

- Quảng cáo và tìm kiếm chưa trỏ thẳng được tới giáo viên hay học sinh, vì `/` dùng một công tắc
  trên cùng một URL.
- Khách xem được trang khoá học, nhưng không thử được một bài nào nếu không có link chia sẻ.
- Người mới vào chưa thấy việc đầu tiên phải làm. Giáo viên mới chỉ thấy một dòng chữ và một nút.
- Tên "Ngôi Nhà Nhỏ" viết cứng ở landing, footer, i18n và email admin. Một brand white label sẽ hiện
  sai tên.

## 2. Quyết định owner đã chốt (2026-11-10)

| #   | Chủ đề      | Quyết định                                                                                                                                                                |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Học thử     | Khách chưa đăng nhập mở được bài đầu của mọi khoá PUBLIC, không cần link chia sẻ. Dùng lại cơ chế khách hiện có. Không ghi DB, không migration. Học tiếp phải ghi danh.   |
| 2   | Landing     | Hai trang `/teaching` và `/learning` dùng chung component Landing. Công tắc ở `/` thành hai link. Người đã đăng nhập vẫn xem được, nút chính đổi theo vai. Áo theo board. |
| 3   | Onboarding  | Thẻ 3 bước ở trang chọn vai và bước chọn vai của Đăng ký. Hôm nay của giáo viên có danh sách 3 bước tự tick. Hôm nay của học sinh 0 khoá có hướng dẫn 3 bước.             |
| 4   | White label | Thay tên viết cứng bằng tên brand. Giữ nguyên điều khoản (Legal). Email admin và thanh toán vẫn mang brand mặc định (D-154), nhưng đọc tên từ registry.                   |
| 5   | Lỗ API      | Bịt. Người xem không phiên chỉ đọc được nội dung của đúng bài học thử, hoặc cả khoá khi có `?share=` hợp lệ. Hôm nay API mở mọi bài PUBLIC cho khách (mục 4.4).           |
| 6   | Tiến độ thử | Không chuyển tiến độ hay kết quả bài học thử vào tài khoản sau khi ghi danh. `guest-progress` không nhận `trial`.                                                         |
| 7   | Hướng dẫn   | Nội dung Hướng dẫn dạng `.html` để sau. Test quét chỉ soi `.ts/.tsx`.                                                                                                     |

## 3. Không làm và điều không được xảy ra

- Không thêm cột, bảng hay migration nào.
- Không cho khách học thử bài thứ hai. Không cấp chứng chỉ cho khách. Không chuyển tiến độ học thử.
- Không đưa copy landing vào `BrandConfig`. Hiện chỉ có một brand (D-378).
- Không sửa `src/components/Legal/content.ts`.
- Không đổi luồng link chia sẻ `?share=` của đợt 3.
- **Thất bại dù chạy được:**
  - Khách mở được bài thứ hai bằng cách sửa URL hoặc gọi thẳng API.
  - Link `/?…` hoặc `/courses/[slug]/learn?share=` cũ bị gãy.
  - Trang học bài mất chiều cao (D-392).
  - Người đã đăng nhập mở `/teaching` hoặc `/learning` mà bị chuyển hướng đi chỗ khác.

## 4. Học thử bài đầu

### 4.1 Bài học thử là bài nào

- Bài học thử là **bài đầu tiên** của khoá theo đúng thứ tự trình học: chương theo `sortOrder`, rồi
  bài theo thứ tự `get-course-player.ts` đang dùng.
- Khoá phải `PUBLIC`.
- Bài đó phải **không bị khoá** với khách tại thời điểm gọi. Khoá 3 tầng (chương, nhóm, bài; mật
  khẩu hoặc lịch, D-410) được tính như cho một khách không có cookie mở khoá.
- Bài đầu bị khoá ⇒ khoá **không có** bài học thử. Hệ thống không nhảy sang bài kế. Lý do: giáo viên
  khoá bài đầu nghĩa là giáo viên không muốn mở nó (CLAUDE.md, giáo viên làm chủ lớp mình).
- Một hàm server duy nhất trả id bài học thử hoặc `null`. Trang và mọi API đều gọi hàm này. Không
  nơi nào tự tính lại.

### 4.2 Lối vào

- Trang khoá `/courses/[slug]`, khách chưa đăng nhập, khoá có bài học thử: thêm nút phụ
  **"Học thử bài đầu"** cạnh nút ghi danh. Nút trỏ tới trình học với tham số `trial=1` và id bài.
- Người đã đăng nhập không thấy nút này. Họ ghi danh miễn phí như hiện tại.
- `src/proxy.ts`: cho `/courses/[slug]/learn` đi qua khi URL có `trial`, giống cách đang làm với
  `share`.

### 4.3 Trình học ở chế độ học thử

- `learn/page.tsx`: khách (không phiên, không `share`) có `trial=1`:
  - Khoá có bài học thử ⇒ hiện đúng bài đó. URL xin bài khác ⇒ chuyển hướng về bài học thử.
  - Khoá không có bài học thử, hoặc không PUBLIC ⇒ chuyển hướng về trang khoá.
- Người đã đăng nhập kèm `trial=1`: bỏ qua tham số, đi luồng hiện tại.
- Có cả `share` lẫn `trial`: `share` thắng.
- Rail hiện cả cấu trúc khoá. Mọi bài khác hiện khoá, bấm vào dẫn tới đăng nhập rồi về trang khoá.
- Chân bài: nút chính là **"Đăng nhập để ghi danh"**. Không có "Sang bài tiếp".
- Trong bài học thử, khách được làm đúng những gì khách link chia sẻ làm được ở đợt 3: làm bài kiểm
  tra (chấm không ghi DB), đọc thảo luận với tên người viết bị ẩn, tải tệp qua link R2 ký ngắn hạn,
  ghi chú và giới hạn lượt lưu ở localStorage, lượt xem video tính vào egress của chủ khoá.

### 4.4 Chặn ở server

**Hiện trạng (đã kiểm 2026-11-10).** `canViewContent` trả `true` cho khoá PUBLIC kể cả khi người
xem là `null` (`src/lib/course-access.ts:86`). Vì vậy hôm nay khách không phiên, không token đã gọi
được `GET /api/lessons/<id>/content`, `/quiz`, `/discussion` của **mọi bài** chưa khoá trong khoá
PUBLIC. Chỉ proxy và `learn/page.tsx` đang chặn khách. Bot lấy được cả link video, và lượt xem đó
tính vào egress của chủ khoá.

**Quy tắc mới cho người xem không phiên** (owner chốt, quyết định 5):

- `getLessonGate` trả `canView = true` cho người xem `null` **chỉ** khi:
  - `?share=` hợp lệ cho khoá đó (như đợt 3), hoặc
  - bài là bài học thử của khoá (mục 4.1).
- Mọi trường hợp khác của người xem `null` ⇒ `canView = false`, kể cả khoá PUBLIC.
- Người đã đăng nhập: không đổi gì.
- `canViewContent` và `canViewOverview` dùng ở nơi khác (trang tổng quan, danh sách khoá, favorite,
  ghi danh). **Không** đổi trang tổng quan: khách vẫn xem được trang khoá PUBLIC. Thay đổi chỉ nằm ở
  đường nội dung bài.
- Plan phải grep **mọi** route gọi `getLessonGate` hoặc `canViewContent` (ví dụ `content`, `quiz`,
  `quiz/start`, `quiz/submit`, `quiz/check`, `quiz/audio-play`, `discussion`, `submissions`,
  `assignment`, `assignment/hints`, `video-play`, `notes`, `progress`, tải tệp) và ghi rõ hành vi
  của người xem `null` ở từng route.

**Tham số `trial`:**

- Route khách đang rẽ vào nhánh khách V2 khi thấy `share`. Các route đó nhận thêm `trial=1` làm dấu
  vào nhánh khách. Quyền thật vẫn do `getLessonGate` quyết, không do tham số.
- `guest-progress` **không** nhận `trial` (quyết định 6).
- Mở khoá bằng mật khẩu (`access-unlock.ts`) **không** nhận `trial`. Bài học thử không bị khoá nên
  không cần mở.
- Giới hạn tần suất theo IP của route khách áp cho `trial` y như `share`.
- Ghi danh (`enroll`) vẫn cần phiên.

## 5. Landing `/teaching` và `/learning`

### 5.1 Route

- `/teaching` = làn giáo viên. `/learning` = làn học sinh. Cả hai là `page.tsx` mới, dùng chung
  `Landing` với prop chọn làn.
- `/` giữ nguyên: khách thấy làn giáo viên, người đã đăng nhập về `homeFor(role)` (đợt 1).
- Thêm hai route vào `PUBLIC_PATHS`, `isHeaderHidden`, `isFooterHidden` (landing tự dựng thanh trên
  và chân trang). Hai file visibility là file chịu lực ⇒ `npm run test:layout`.
- Người đã đăng nhập mở hai trang này: **không chuyển hướng**.
- Thêm hai route vào `src/app/sitemap.ts`. Mỗi trang có `metadata` riêng (title, description) và
  canonical.

### 5.2 Cửa hai làn

- Công tắc `LaneSwitch` (đổi state) thay bằng hai link: "Tôi là giáo viên" → `/teaching`, "Tôi là học
  sinh" → `/learning`. Link của trang đang đứng mang `aria-current="page"`.
- Trên `/`, link giáo viên là trang đang đứng vì `/` hiện làn giáo viên.

### 5.3 Áo theo board

Theo `Main.dc.html`, từ trên xuống:

1. Thanh trên: tên brand, hai cửa, link Thư viện khoá học và Bảng giá, nút ngôn ngữ, nút đăng nhập
   hoặc tài khoản.
2. Hero: tiêu đề, dòng phụ, hai nút, một dòng bằng chứng. Bên phải là một tờ giấy:
   - Làn giáo viên: tờ sổ chấm 5 học sinh với điểm, "Chờ chấm", "Chưa nộp" và dòng số ghế.
   - Làn học sinh: bài làm đã chấm, điểm và lời phê viết bằng nét chữ tay (Playpen Sans, đợt 2b).
   - Tên học sinh trên tờ giấy là dữ liệu minh hoạ cố định, giống `GradebookProofCard` hiện tại.
3. "Một tuần dạy học" (giáo viên) hoặc "Một ngày học của bạn" (học sinh): 4 mốc.
4. Khoá học đang mở: 3 khoá PUBLIC thật (truy vấn có sẵn ở `app/page.tsx`), link "Xem cả thư viện".
5. Tiền:
   - Giáo viên: các gói thật từ DB, số ghế thật từ `MAX_ACTIVE_STUDENTS` (như D-387).
   - Học sinh: "Bạn không phải trả đồng nào".
6. Lời mời cuối: tiêu đề, một câu, nút chính.
7. Chân trang: tên brand, Hướng dẫn, Điều khoản, Bảo mật.

- Copy vi và en lấy từ `COPY` trong board, đặt vào i18n hoặc `Landing/content.ts` theo khuôn hiện
  có. Số liệu trong copy (ví dụ "15 học sinh", "20 môn") phải lấy từ `LandingStats`, không viết
  cứng.
- **Nút chính theo vai** khi đã đăng nhập: giáo viên "Vào Bàn giáo viên", học sinh "Vào Hôm nay",
  admin "Vào trang quản trị". Cả ba trỏ `homeFor(role)`. Nút phụ giữ nguyên.
- Component cũ không còn dùng thì xoá cùng test của nó: `HeroChapterRail`, `MascotVideo`,
  `MascotFigure`, `AudienceFits`, `LinkSpine`, `LaneSwitch`, và truy vấn `heroRail` ở `app/page.tsx`.
  `WeatherScene` ở lại vì `GuestGate` còn dùng. Kiểm bằng grep trước khi xoá.
- Màu nhấn theo làn giữ `LANE_COLOR`. Không chế độ tối. Không màu viết cứng.

## 6. Onboarding theo vai

### 6.1 Chọn vai

- `RoleChoiceCard` nhận thêm danh sách bước (tuỳ chọn) và hiện thành 3 dòng đánh số.
  - Giáo viên: Tạo khoá học, Soạn bài đầu tiên, Mở lớp và gửi link.
  - Học sinh: Mở link của thầy cô, Ghi danh vào khoá, Học bài đầu tiên.
- Trang `/onboarding/role`: tiêu đề "Bạn đến để dạy hay để học?" và dòng phụ "Lựa chọn này quyết định
  trang đầu tiên bạn thấy. Bạn đổi lại được trong phần tài khoản." (board).
- Trang `/signup`: hai thẻ chọn vai cũng hiện 3 bước. Ở 390px trang không tràn ngang.

### 6.2 Hôm nay của giáo viên: "Bắt đầu trong 3 bước"

- `getTeacherToday` trả thêm ba cờ, tính trên phạm vi `teacherCourseScope(user)` (khoá sở hữu và
  khoá dạy phụ ACCEPTED):
  - `hasCourse`: có ít nhất một khoá.
  - `hasLesson`: có ít nhất một bài trong các khoá đó.
  - `hasStudent`: có ít nhất một lượt ghi danh của người khác vào các khoá đó.
- Danh sách hiện khi còn ít nhất một bước chưa xong. Đủ ba bước thì danh sách biến mất.
- Khi chưa có khoá, danh sách thay cho trạng thái rỗng hiện tại. Bước 1 giữ `CreateCourseButton`.
- Bước 2 và 3 có link tới chỗ làm việc đó. Plan chọn đích cụ thể từ route đang có.

### 6.3 Hôm nay của học sinh: 0 khoá

- Học sinh chưa ghi danh khoá nào thấy thẻ hướng dẫn 3 bước, cùng nội dung với 6.1, kèm nút "Tìm khoá
  học" trỏ `/courses`.
- Thẻ này tĩnh, không tick. Ghi danh khoá đầu tiên xong thì thẻ biến mất.

## 7. White label

- Thay tên viết cứng bằng `siteName` của brand đang chạy (`useBrand()` ở client, `getRequestBrand()`
  ở server):
  - `Landing/index.tsx` (chữ và `alt` của logo).
  - `Footer/content.ts` (`rights`).
  - i18n vi và en: các câu chứa tên brand đổi sang biến `{brand}`, nơi gọi truyền `siteName`. Ví dụ:
    câu chọn vai, `easterEggTitle`, mô tả trang Hướng dẫn. `common.appName` thì grep nơi dùng, rồi
    thay bằng `siteName` hoặc xoá nếu không còn ai dùng.
- Email admin và thanh toán: `src/lib/email/templates.ts` (các tiêu đề `[Ngôi Nhà Nhỏ]`) và
  `revoke-request/route.ts` (`[Little House]`) đọc tên **brand mặc định** từ registry, không gõ tay.
- Tên hiển thị là `siteName` (tên đầy đủ "Ngôi Nhà Nhỏ"). Các câu đang ghi tắt "Nhà Nhỏ" sẽ thành
  tên đầy đủ. Đây là quyết định của người viết spec.
- Nội dung `src/app/help/content/**/*.html` để sau (quyết định 7).
- Thêm một test chặn tái phát: quét `src/**/*.{ts,tsx}` tìm "Ngôi Nhà Nhỏ", "Nhà Nhỏ", "Little
  House". Bỏ qua `src/brands/**`, `Legal/content.ts`, comment và file test. Test phải khớp một
  project trong `vitest.config.ts`.

## 8. Ràng buộc

- File chịu lực bị đụng: `Header/visibility.ts`, `Footer/visibility.ts`, và có thể `PlayerRail.tsx`,
  `LessonPane.tsx` (rail và chân bài ở chế độ học thử). ⇒ `npm run test:layout`, dán số đo vào
  Decision Log.
- i18n đủ vi và en. Route tiếng Anh không dấu (D-434).
- Thi hành theo D-435/D-440: agy hoặc OrcaRouter implement, controller kiểm cổng và đột biến,
  reviewer Opus 4 vai tối đa 3 vòng.

## 9. Test theo vai và chế độ

- **Bài học thử (hàm server):** bài đầu mở ⇒ trả id. Bài đầu bị khoá (mật khẩu, lịch chưa tới, lịch đã
  hết; ở tầng chương, nhóm, bài) ⇒ `null`. Khoá PRIVATE hoặc DRAFT ⇒ `null`. Khoá không có bài ⇒
  `null`.
- **`getLessonGate` cờ học thử:** khách + bài học thử ⇒ `canView`. Khách + bài thứ hai ⇒ không.
  Có phiên + cờ ⇒ cờ không đổi kết quả. Khoá PRIVATE ⇒ không.
- **Mỗi API khách nhận `trial`:** bài học thử ⇒ cùng kết quả với khách `share` (V1) và không ghi DB
  (V2). Bài thứ hai ⇒ bị từ chối.
- **Lỗ API đã bịt:** với mỗi route gọi `getLessonGate`, người xem không phiên, không token, gọi bài thứ
  hai của khoá PUBLIC ⇒ bị từ chối (hôm nay trả 200). Cùng bài đó, học sinh đã ghi danh ⇒ vẫn 200.
  Khách `share` hợp lệ ⇒ vẫn 200. Trang tổng quan khoá PUBLIC cho khách ⇒ vẫn 200.
- **`learn/page.tsx`:** khách `trial` xin bài thứ hai ⇒ chuyển về bài học thử. Khoá không có bài học
  thử ⇒ về trang khoá. Có phiên + `trial` ⇒ luồng cũ. `share` + `trial` ⇒ luồng `share`.
- **Trang khoá:** khách thấy "Học thử bài đầu" khi có bài học thử, không thấy khi không có. Học sinh,
  giáo viên, admin đã đăng nhập không thấy.
- **Landing:** `/teaching` và `/learning` hiện đúng làn. Cửa đang đứng có `aria-current`. Nút chính
  theo từng vai: khách, học sinh, giáo viên, admin.
- **visibility:** `/teaching`, `/learning` ẩn header và footer. `/teachingx` không bị ẩn.
- **Danh sách 3 bước GV:** từng tổ hợp cờ. Giáo viên dạy phụ ACCEPTED có khoá dạy phụ ⇒ bước 1 xong.
  Đủ ba ⇒ không hiện.
- **White label:** test quét đỏ khi thêm lại tên viết cứng (đột biến).

## 10. Kiểm trên trình duyệt (controller)

- `npm run test:layout` 12/12.
- 1440px và 390px: `/`, `/teaching`, `/learning`, `/signup`, `/onboarding/role` không tràn ngang và
  không có request nào ≥ 400.
- Học thử trên một khoá PUBLIC thật (đọc, không ghi DB): mở được bài đầu, bài thứ hai bị chặn cả ở
  trang lẫn ở API.

## 11. Để lại cho người lập plan

- Tên prop, tên hàm, tên file mới, nơi đặt copy.
- Đích link cụ thể của bước 2 và bước 3 trong danh sách GV.
- Cách chia task và thứ tự task.
