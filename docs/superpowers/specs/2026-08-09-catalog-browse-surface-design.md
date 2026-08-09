# Bề mặt khám phá catalog — design

**Date:** 2026-08-09
**Status:** **thi hành xong** 2026-08-09 (nhánh `feat/catalog-browse-surface`, 11 commit code).
Còn nợ kiểm tay: mega-menu 20 mục/5 cột và bề rộng mobile — xem D-363.
**Decision Log entry:** D-363
**Plan:** `docs/superpowers/plans/2026-08-09-catalog-browse-surface.md`
**Nguồn:** khảo sát ý kiến người dùng (owner, 2026-08-09) về mega-menu "Khám phá" và hàng chip lọc
ở `/courses`.

---

## 1. Problem

Bốn quan sát của owner, và cái thứ hai kéo theo một mâu thuẫn kiến trúc mà ba cái kia không thấy:

| #   | Quan sát                                                                 | Hiện trạng trong code                                                                                                                             |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mega-menu "Khám phá" chỉ hiện môn **có khoá học**, trông hẹp hơn thực tế | `getNavCategories` lọc `where: { courses: { some: courseListWhere(user) } }` — `src/lib/nav-categories.ts:68-75`                                  |
| 2   | Hàng chip lọc ở `/courses` rối, trùng việc với chính mega-menu           | ba hàng chip `CoursesIndexClient.tsx:513-602`, nằm ngay trên rail "Khám phá theo lĩnh vực" (`:209-222`) vốn đã làm đúng việc duyệt                |
| 3   | "Khám phá" nên đứng trước trong header                                   | thứ tự JSX `Header/index.tsx:143-149`: Góc học tập → Khám phá → Bảng giá                                                                          |
| 4   | Nút `?` help thấp hơn nút ngôn ngữ                                       | help không đặt kích thước, rơi về hộp mặc định `size="small"` ≈ 30×30 không viền (`HeaderHelpMenu.tsx:41-50`); hàng xóm đều 36 + viền + radius 10 |

**Mâu thuẫn phải giải trước khi làm.** Toàn bộ mega-menu trỏ tới `/courses?category=<slug>`
(`HeaderExploreMenu.tsx:160`) và `/courses?level=<level>` (`:223`). Nếu `/courses` bỏ lọc (quan sát
#2) thì 12 liên kết ấy đổ về cùng một trang duyệt không phân biệt — và quan sát #3 còn làm nặng
thêm, vì ta đang đưa lên đầu một menu vừa mất tác dụng. Quan sát #1 nhân đôi mâu thuẫn: rail ở
`/courses` gom theo **nhóm** chứ không theo **môn**, và chỉ dựng từ môn **có** khoá học, nên một môn
rỗng như "Vật lý" không có rail nào để cuộn tới.

Nói cách khác, câu hỏi thật không phải "gỡ chip hay không" mà là **"môn học có trang riêng của nó
không"**. Owner chốt: **có**.

## 2. Decisions (owner chốt 2026-08-09)

| Quyết định                   | Giá trị                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------- |
| Mega-menu hiện môn rỗng      | **có** — hiện **toàn bộ** taxonomy, không lọc theo người xem                     |
| Đếm số khoá học cạnh tên môn | **không** — và **không** làm mờ/disable môn rỗng                                 |
| `/courses` còn lọc không     | **không**: gỡ hẳn chip **và** gỡ luôn việc đọc `?category=` / `?level=`          |
| Đích đến của mega-menu       | **route riêng** `/courses/category/[slug]`                                       |
| Hàng "Theo cấp học"          | **giữ**, trỏ tới route song song `/courses/level/[level]`                        |
| Chip "Yêu thích" (`?fav=1`)  | **giữ** — là chế độ xem cá nhân, không phải taxonomy; dời cạnh ô tìm kiếm        |
| Thứ tự header                | **Khám phá → Góc học tập → Bảng giá**                                            |
| Nút `?` help                 | lấy đúng hộp của chuông thông báo: 36×36, viền 1px `divider`, radius 10, icon 20 |
| Thứ tự nhóm trong menu       | sửa luôn: bỏ `{ group: "asc" }`, sắp theo `sortOrder` — xem §3.4                 |

Đã cân và **loại**:

- **Neo cuộn tới rail nhóm** (`/courses#khtn-cong-nghe`): chỉ tới được **nhóm**, không tới **môn**,
  và môn rỗng không có rail ⇒ phải loại môn rỗng khỏi menu, tức đảo ngược chính quyết định #1.
- **Giữ `?category=` chỉ ẩn chip**: rẻ nhất, nhưng owner chọn route riêng vì nó cho môn một trang
  thật (tiêu đề, icon, mô tả về sau) và cho môn rỗng một chỗ hạ cánh tử tế.
- **Cấp học thành bộ lọc con trong trang môn**: làm chip quay lại, và giết cấp học như một trục
  duyệt độc lập — trong khi "con tôi học tiểu học" là câu hỏi có thật, không đi qua môn nào cả.

## 3. Invariants

Bốn bất biến này là phần chịu lực. Vi phạm #2 là lỗi bảo mật, không phải lỗi hiển thị.

1. **Môn rỗng hạ cánh vào trang có nội dung rỗng, KHÔNG phải 404.** Slug không tồn tại trong DB ⇒
   `notFound()`. Slug tồn tại nhưng không có khoá học nào người xem thấy được ⇒ trang vẫn dựng, với
   empty state gọi đúng tên môn. Đây là toàn bộ lý do quyết định #1 tồn tại; trả 404 cho môn rỗng là
   xoá sạch giá trị của nó.
2. **Hai route mới BẮT BUỘC đi qua `courseListWhere(user)`** (`src/utils/get-course.ts:29-42`), đúng
   cùng vị từ `/courses` dùng. Viết tay một `where` khác là lỗ rò `DRAFT`/`PRIVATE`. Hệ quả: số đếm
   trong tiêu đề ("1 khoá học") là **theo người xem** — giáo viên chủ khoá thấy cả bản nháp của
   mình, học sinh thì không.

   **Sửa 2026-08-09 (khi viết plan):** hai route mới cũng bọc `<AuthGuard>` y như `/courses`
   (`courses/page.tsx:222` — _"listing stays login-only"_), nên khách chưa đăng nhập **không** vào
   tới nơi; nhánh anon của `courseListWhere` vẫn đúng nhưng không phải đường đi thật ở đây.

3. **Taxonomy không phụ thuộc người xem; danh sách khoá học thì có.** `getNavCategories` sau thay
   đổi là hằng số theo DB seed ⇒ cache được. Trang `/courses/category/*` và `/courses/level/*` thì
   **không** ⇒ giữ `dynamic = "force-dynamic"`. Đừng cache nhầm chiều.
4. **Liên kết cũ không được chết.** `?category=` / `?level=` còn nằm trong link đã chia sẻ và trong
   ba nơi gọi nội bộ; chúng chuyển hướng (`redirect`) sang route mới thay vì bị bỏ qua im lặng.

### 3.4. Ghi chú về thứ tự nhóm (không phải bất biến, là bug sẵn có)

`SEED_CATEGORIES` gán `sortOrder = gi * 100 + ii` (`prisma/seed-content/categories.ts:88`) — một thứ
tự **toàn cục** mã hoá đúng thứ tự nhóm của seed thành các khối 100 liền nhau. Nhưng cả
`nav-categories.ts:72` lẫn `courses/page.tsx:79` đều sắp `[{ group: "asc" }, { sortOrder: "asc" }]`,
và `group: "asc"` **đè** mất thứ tự ấy bằng thứ tự **chữ cái của slug nhóm**.

Hệ quả đang thấy được: menu hiện KHTN → KHXH → Kỹ năng → Ngoại ngữ, trong khi seed định
KHTN → KHXH → **Ngoại ngữ** → Nghệ thuật → Kỹ năng. Bug này hôm nay còn kín đáo; khi nhóm thứ 5
(`nghe-thuat-the-chat`) xuất hiện theo quyết định #1 thì nó thành thấy rõ.

**Cách sửa: bỏ `{ group: "asc" }`, sắp theo `sortOrder` một mình** — ở **cả hai** chỗ, để rail ở
`/courses` không lệch thứ tự với menu. `groupNavCategories` dựng cột theo thứ tự gặp lần đầu
(`nav-categories.ts:36-57`) nên các khối `sortOrder` liền nhau vẫn cho ra cột đúng và không vỡ.
Không cần hằng số mới, không cần migration.

## 4. Kiến trúc điều hướng sau thay đổi

```
Khám phá ▾  (mega-menu, hiện TOÀN BỘ taxonomy)
├── cột nhóm × 5
│     └── môn ──────────────→ /courses/category/<slug>     (mới)
└── hàng "Theo cấp học"
      └── cấp ──────────────→ /courses/level/<level-slug>  (mới)

/courses            duyệt thuần: tìm kiếm + Yêu thích + rail theo nhóm. Không lọc.
/courses?category=x → redirect → /courses/category/x       (tương thích ngược)
/courses?level=y    → redirect → /courses/level/<slug(y)>  (tương thích ngược)
```

Hai route mới khác nhau **đúng ba thứ**: vị từ lọc, phần đầu trang (icon + tên + số đếm), và câu
empty state. Vì vậy chúng dùng chung một helper server và một shell client, thay vì thành hai bản
sao gần giống của `courses/page.tsx` — vốn đã gánh nhiều việc (facet, tính tiến độ, lưới thẻ).

## 5. Chi tiết thi hành

### 5.1. `src/lib/nav-categories.ts` — bỏ lọc, sửa thứ tự

- `getNavCategories()` **bỏ tham số** `user`; bỏ `where`; bỏ import `courseListWhere` (và type
  `NavViewer` nếu không còn chỗ dùng).
- `orderBy: [{ sortOrder: "asc" }]` — xem §3.4.
- **Viết lại doc comment `:59-67`.** Nó đang phát biểu đúng bất biến ta vừa đảo ("menu không bao giờ
  dẫn tới một trang lọc rỗng"). Để nguyên là ra lệnh sai cho phiên sau.
- `src/app/layout.tsx:94` — `getNavCategories()` không còn nhận `user`. Giữ nguyên trong
  `Promise.all` (comment D-355 ở `:83-90` vẫn đúng về mặt độ trễ; chỉnh lại câu chữ chỗ nói menu phụ
  thuộc `user`).

**Về caching:** hàm giờ độc lập với người xem nên bọc cache được. **Cố ý chưa làm trong đợt này** —
nó là tối ưu riêng, đo được, không nên trộn vào thay đổi hành vi. Ghi lại ở đây để phiên sau không
tưởng là bỏ sót.

### 5.2. `src/app/courses/category/[slug]/page.tsx` (mới)

- `runtime = "nodejs"`, `dynamic = "force-dynamic"` (bất biến #3).
- Tra `Category` theo `slug`; không có ⇒ `notFound()`.
- Khoá học: `AND: [courseListWhere(user), { category: { slug } }]`.
- `generateMetadata` lấy tên môn đã `resolveLocale`.
- Breadcrumb "Khoá học › <tên môn>" — **sửa 2026-08-09:** repo **không có** component `Breadcrumb`
  riêng (đã tìm). Thứ tồn tại là `PageHeader` (`src/components/PageHeader/index.tsx`) với prop
  `breadcrumbs?: Crumb[]`, bên trong dùng `ModernBreadcrumb`. Dùng `PageHeader`.
- Rỗng ⇒ `ModernEmptyState` gọi đúng tên môn + CTA quay lại `/courses` (bất biến #1).

### 5.3. `src/app/courses/level/[level]/page.tsx` (mới)

Y hệt §5.2, đổi vị từ thành `{ level: <enum> }` và phần đầu trang thành nhãn cấp học.

Cần một module đổi qua lại `TIEU_HOC ↔ tieu-hoc` (hạ chữ + `_`→`-` và chiều ngược lại), **một chỗ
duy nhất**, kiểm chứng với `COURSE_LEVELS` (`src/lib/validation.ts:101-108`); slug lạ ⇒ `notFound()`.

### 5.4. `/courses` — gỡ lọc

**Gỡ:**

- `CoursesIndexClient.tsx:513-602` — hàng chip "Tất cả" + nhóm môn + "Cấp độ:".
- `levelOptions` memo (`:192-195`).
- `courses/page.tsx:53-60` (hai nhánh where), facet `levels` (`:81`), prop `levels` (`:231`).
- Hai `<input type="hidden" name="category">` / `name="level">` trong form tìm kiếm mobile
  (`:361-364`, `:484-487`) — nếu để lại, form sẽ bơm lại tham số vừa gỡ.

**GIỮ (dễ xoá nhầm — đã kiểm chứng từng chỗ dùng):**

- `categories` prop và memo `categoryGroups` (`:181-189`) — nuôi `courseSections` (`:209-222`), tức
  chính các rail theo nhóm mà ta đang giữ lại làm bề mặt duyệt.
- `levelLabel` (`:177`) — truyền xuống `CourseCard` (`:689`, `:717`) và dùng ở `:919` cho badge cấp
  học trên từng thẻ.
- `hasFilters` (`:197`) — vẫn cần cho `q` và `fav`.
- Nhánh `q`/`fav` của `buildFilterLink` (`:165-175`); bỏ hai nhánh `category`/`level`.

**Điều kiện bọc `:496`** hạ xuống chỉ còn `isSignedIn` (khối chỉ còn chip Yêu thích).

**Chuyển hướng tương thích ngược** (bất biến #4): trong `courses/page.tsx`, nếu `sp.category` ⇒
`redirect(/courses/category/<slug>)`; nếu `sp.level` ⇒ `redirect(/courses/level/<slug>)`. Có cả hai
thì ưu tiên `category`.

**Ba nơi gọi nội bộ** trỏ thẳng sang route mới thay vì dựa vào redirect:
`courses/components/overview/CourseOverview.tsx`, `.../SeriesCoursesTab.tsx`,
`app/instructor/components/InstructorProfileClient.tsx`.

**Chip "Yêu thích"** dời lên cạnh ô tìm kiếm.

### 5.5. Header

- `Header/index.tsx:143-149`: `HeaderExploreMenu` lên trước `HeaderMyLearningLink`. Đổi thứ tự JSX,
  không đổi gì khác. (Lợi thêm: `HeaderMyLearningLink` trả `null` cho giáo viên **và** trong lúc
  session đang tải — `HeaderMyLearningLink.tsx:19` — nên hôm nay mục đầu tiên nhảy chỗ mỗi lần tải
  nguội. Đưa Khám phá lên đầu làm nav đứng yên. Drawer mobile vốn đã Khám phá trước.)
- `HeaderHelpMenu.tsx:41-50`: thêm `width: 36, height: 36, borderRadius: "10px", border: "1px solid",
borderColor: "divider"`; giữ `HelpIcon size={20}`.
- Ba control cạnh nhau (`HeaderHelpMenu`, `HeaderNotificationBell:163-175`,
  `HeaderLanguageToggle:18-30`) khi ấy dùng chung một hộp đang bị chép tay ở ba file ⇒ tách hằng số
  `sx` dùng chung, đặt cạnh `UtilityControls.tsx`.

### 5.6. i18n (`src/i18n/messages/vi.ts` + `en.ts`, cả hai)

- **Bỏ:** `courses.index.allCategories`, `allLevels`, `levelLabel` (`vi.ts:1107-1109`) — hết chỗ dùng
  sau khi gỡ chip. Kiểm `levelLabel` bằng grep trước khi xoá: tên khoá i18n dễ trùng với biến cùng
  tên đang được giữ ở §5.4.
- **Thêm:** tiêu đề + empty state cho hai route mới, ở **cả** vi & en (D-200).

## 6. Rủi ro & bẫy

1. **Route mới che mất khoá học** — Next.js ưu tiên segment tĩnh, nên một khoá học có slug đúng bằng
   `category` hoặc `level` sẽ **vĩnh viễn không mở được** ở `/courses/<slug>`. Validator slug
   (`src/lib/validation.ts:92-95`) chấp nhận cả hai, và **repo không có danh sách slug cấm nào**
   (đã grep). **Đã chạy truy vấn DB 2026-08-09: không có khoá học nào mang hai slug ấy** ⇒ rào chắn
   trong validator là **phòng ngừa**, không phải dọn dẹp, và không có dữ liệu nào phải xử lý trước.
2. **Viết tay `where` ở route mới** — lỗi hiển nhiên nhất ở đây, và là lỗi bảo mật. Xem bất biến #2.
3. **Số đếm theo người xem** — "1 khoá học" khác nhau tuỳ ai đọc. Đúng như thiết kế, nhưng nghĩa là
   đừng hứa SEO tĩnh cho hai route mới: metadata vẫn có ích, ISR thì không.
4. **Menu rò ÍT đi, không nhiều lên** — cần nói rõ vì comment cũ khẳng định ngược lại. Taxonomy là
   seed cố định, độc lập mọi khoá học, nên hiện hết không lộ gì. Hành vi **hiện tại** mới là cái rò
   một tín hiệu yếu ("có ai đó đang có khoá Vật lý xem được").
5. **Test vỡ rộng hơn diff** — xem §7.
6. **Menu to gần gấp ba — đã đo, không phải ước lượng.** Truy vấn DB 2026-08-09: **20 `Category`
   nhưng chỉ 7 đang có khoá học** (`vat-ly, khtn, lich-su, gdkt-pl, lien-mon, tieng-anh, toan`). Menu
   đi từ **7 mục / 4 cột** lên **20 mục / 5 cột** (lưới `repeat(auto-fit, minmax(178px, 1fr))`,
   `HeaderExploreMenu.tsx:134`), và drawer mobile dài gấp ba. Đây là thay đổi thị giác lớn nhất của
   cả đợt — bắt buộc xem lại bằng mắt ở màn hẹp trước khi đóng.
7. **Empty state của mega-menu** (`:112-125`) thành gần như không thể chạm tới sau thay đổi (luôn có
   môn từ seed). **Giữ lại** làm lưới an toàn cho DB trắng, đừng xoá.

## 7. Test

Theo D-213 (phủ **đủ vai**, assert **hành vi quan sát được**) và ngưỡng D-234 (~70% trên code mới).

| Đơn vị                                  | Phải phủ                                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nav-categories.test.ts` (**sửa**)      | trả **mọi** môn kể cả rỗng; kết quả **giống nhau** cho guest / student / teacher / admin; thứ tự nhóm theo `sortOrder` (Ngoại ngữ trước Nghệ thuật trước Kỹ năng)                 |
| `/courses/category/[slug]` (**mới**)    | 4 vai: guest chỉ `PUBLIC`; student thêm khoá đã ghi danh; teacher-owner thấy `DRAFT` của mình; co-teacher ACCEPTED; admin thấy tất — **và** môn rỗng ⇒ empty state, slug lạ ⇒ 404 |
| `/courses/level/[level]` (**mới**)      | như trên + slug cấp học lạ ⇒ 404                                                                                                                                                  |
| module đổi slug cấp học (**mới**)       | khứ hồi cả 6 giá trị `COURSE_LEVELS`; đầu vào rác                                                                                                                                 |
| `courses/page.tsx` redirect (**mới**)   | `?category=x` và `?level=y` chuyển hướng đúng đích; có cả hai ⇒ ưu tiên `category`                                                                                                |
| `CoursesIndexClient.test.tsx` (**sửa**) | assert chip ở `:53`, `:164`, `:210`, `:268-269`, `:654`; chip Yêu thích vẫn còn và vẫn chạy                                                                                       |
| `HeaderExploreMenu.test.tsx` (**sửa**)  | đích liên kết mới; môn rỗng vẫn render                                                                                                                                            |
| `HeaderMobileNav.test.tsx` (**sửa**)    | như trên                                                                                                                                                                          |
| `Header/index.test.tsx` (**sửa**)       | Khám phá đứng trước Góc học tập                                                                                                                                                   |

## 8. Thứ tự thi hành

1. §6.1 — truy vấn DB tìm slug đụng (`category`/`level`) + thêm danh sách cấm vào validator. **Làm
   trước**: nếu có khoá học đang mang slug ấy thì phải xử lý trước khi route mới tồn tại.
2. §5.1 — `nav-categories` (bỏ lọc + thứ tự) và thứ tự `orderBy` ở `courses/page.tsx:79`.
3. §5.3 module slug cấp học → §5.2 + §5.3 hai route mới (dùng chung helper + shell).
4. §5.4 — gỡ lọc ở `/courses` + redirect + ba nơi gọi nội bộ.
5. §5.5 — header (thứ tự + hộp nút help). Độc lập, làm lúc nào cũng được.
6. §5.6 — i18n.
