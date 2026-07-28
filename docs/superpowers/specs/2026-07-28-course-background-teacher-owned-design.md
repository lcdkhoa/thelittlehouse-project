# Nền nội dung trở thành thuộc tính của khóa học (giáo viên sở hữu)

Ngày: 2026-07-28

## Bối cảnh

Hôm nay `bgType`/`bgColor`/`bgImage` nằm trên `CourseSetting` — bảng **theo từng (user, khóa học)**.
Học viên tự đổi nền trong dialog "Cài đặt khóa học" của player; dòng của chủ khóa đóng vai trò mặc
định mà học viên kế thừa lần đầu (`courseDefaultsFromOwner`). Quyền dùng nền tùy chỉnh được gate bằng
`customize_appearance` **theo tier của chủ khóa** (D-152), nên học viên không bị chào nâng cấp.

Khách hàng muốn nền nội dung xuất hiện trong drawer "Cài đặt cho khóa học" → mục "Tùy chỉnh giao diện"
của giáo viên (chỗ hiện chỉ có "Màu sắc chủ đạo"). Lý do owner đưa ra: học viên về cơ bản không mua gói,
nên cài đặt của học viên chỉ nên liên quan tới **việc học** (cỡ chữ, độ rộng); còn **màu sắc bài học là
quyền của giáo viên**.

## Quyết định

Nền nội dung không còn là sở thích cá nhân của người xem — nó là **thuộc tính của khóa học**, lưu trên
`Course` cạnh `accentKey`, sửa cùng phần còn lại của meta khóa học.

## 1. Mô hình dữ liệu

`Course` nhận 3 cột mới:

```prisma
bgType   String  @default("none")  // "none" | "color" | "image"
bgColor  String?
bgImage  String?
```

`CourseSetting` **bỏ** 3 cột cùng tên.

### Migration (viết tay)

`prisma migrate dev` từ chối drop cột trên bảng có dữ liệu trong môi trường non-interactive
(xem CLAUDE.md § Migrations note), nên hand-author `prisma/migrations/<ts>_course_background/migration.sql`
rồi áp bằng `npm run db:migrate:deploy`. Thứ tự bắt buộc:

1. `ALTER TABLE littlehouse.course ADD COLUMN "bgType" TEXT NOT NULL DEFAULT 'none', ADD COLUMN "bgColor" TEXT, ADD COLUMN "bgImage" TEXT;`
2. Backfill từ dòng `CourseSetting` của **chủ khóa**:
   ```sql
   UPDATE littlehouse.course c
   SET "bgType" = cs."bgType", "bgColor" = cs."bgColor", "bgImage" = cs."bgImage"
   FROM littlehouse.course_setting cs
   WHERE cs."userId" = c."ownerId" AND cs."courseId" = c."id";
   ```
   Nhờ vậy giao diện các khóa đang chạy **không đổi** sau deploy.
3. `ALTER TABLE littlehouse.course_setting DROP COLUMN "bgType", DROP COLUMN "bgColor", DROP COLUMN "bgImage";`

Chạy `npm run db:generate` sau khi sửa schema.

### Kéo theo

- `src/lib/course-settings.ts`: `CourseSettings` bỏ 3 field; `DEFAULT_COURSE_SETTINGS` và
  `normalizeCourseSettings` bỏ theo; `courseDefaultsFromOwner` chỉ còn kế thừa `fontScale` +
  `contentWidth` (`focusMode`/`hideWidgets` vẫn là riêng tư như cũ).
- `src/lib/owner-transfer.ts`: bỏ `bgType/bgColor/bgImage` khỏi object `appearance` được copy sang
  chủ mới (nền đã nằm trên `Course` nên tự đi theo khóa); vẫn copy `fontScale`/`contentWidth`.
- Sao lưu/khôi phục khóa học (D-155) **không đổi**: nó liệt kê cột tường minh và hiện đã không mang
  `accentKey`, nền nằm ngoài phạm vi snapshot.

## 2. Phía giáo viên — drawer `/teach/courses/[id]`

Component mới `src/app/teach/components/CourseBackgroundPicker.tsx`, đặt ngay dưới ô "Màu sắc chủ đạo"
trong `DrawerSection title={t("teach.course.sectionAppearance")}` sẵn có. Giao diện bê nguyên khối
"MÀU NỀN NỘI DUNG" từ `CourseSettingsDialog`:

- `ToggleButtonGroup` 3 nhánh: `Không có` / `Dùng màu` / `Hình ảnh`.
- Nhánh màu: hàng swatch dựng từ brand ramp (`buildSwatches` chuyển từ `CourseSettingsDialog` sang
  đây), nút palette mở `<input type="color">` ẩn, ô xem trước màu hiện tại.
- Nhánh ảnh: `ImagePickerDialog` (thư viện media) + ảnh thu nhỏ đang chọn.

### Luồng lưu

Là **state trong `meta`** của `CourseEditor`, lưu chung khi bấm "Lưu chi tiết" qua
`PATCH /api/courses/[id]`. Không có nút lưu riêng. Phải khai 3 field mới ở **cả bốn** chỗ trong
`CourseEditor.tsx`, thiếu chỗ nào là hỏng lặng lẽ:

1. khởi tạo `useState` của `meta`;
2. `useEffect` reset khi `course` đổi;
3. mảng `changes` tính dirty — **quên chỗ này thì nút "Lưu chi tiết" không bao giờ sáng**;
4. payload gửi lên trong `save()`.

Ô nào lệch so với giá trị đã lưu thì bọc `dirtyContainerSx` như ô accent đang làm.

### Quyền & gate `customize_appearance`

Nền nội dung là **owner-only**, đúng như ô accent ngay bên cạnh (`route.ts` hiện có khối
"Owner-only settings: re-scoping (visibility), re-branding (accent) or re-shelving (series)" —
trợ giảng bị 403). Quyết định của owner ngày 2026-07-28: nền là thương hiệu khóa học, không phải
nội dung soạn thảo.

Hệ quả làm mọi thứ đơn giản hơn: vì người sửa **luôn là chủ khóa** (hoặc admin), tier của actor
bằng tier của owner, nên **không cần** `requireFeatureForTier`/`useOwnerFeature`:

- **Server** (`PATCH /api/courses/[id]`):
  - thêm `changingBg` vào khối owner-only sẵn có → trợ giảng đổi nền bị 403;
  - `requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE)` (actor, admin bỏ qua) **chỉ khi** đặt nền
    khác `none`. Hạ về `none` không bao giờ bị chặn, để chủ khóa xuống hạng vẫn tắt được nền —
    cùng nguyên tắc với `module_access_lock` và `quiz_proctoring`.
- **Client**: `useFeature(FEATURES.CUSTOMIZE_APPEARANCE)` + badge `ModernPremiumFeature`, y hệt
  `CourseAccentPicker`; bấm khi khóa thì mở modal nâng cấp. Với trợ giảng thì ẩn cả ô (như series).
- `saveMeta` gửi 3 field **không điều kiện** giống `accentKey`: server chỉ chặn khi giá trị **đổi**,
  nên trợ giảng gửi lại giá trị cũ không bị 403 — đây là hành vi sẵn có của accent, giữ nguyên.

## 3. Phía học viên & player

- `CourseSettingsDialog` (`src/app/courses/components/`) **xóa hẳn** khối nền, prop `canCustomizeBg`,
  `ImagePickerDialog`, `buildSwatches`, `colorInputRef`, state `picker`. Còn lại đúng phần thuộc về
  việc học: ngôn ngữ, cỡ chữ, độ rộng nội dung, chế độ tập trung, ẩn đồng hồ.
- `PlayerShell` nhận nền qua prop mới `courseBg: { bgType; bgColor; bgImage }` (đọc từ `Course` ở
  `/courses/[slug]/learn/page.tsx`) thay cho `settings.bgType/...`; phần tính `sx` nền giữ nguyên logic.
- `player-chrome.ts`: bỏ `canCustomizeBg` khỏi `PlayerChrome` và khỏi giá trị trả về, nhưng **giữ**
  `ownerThemeCanUse` vì `resolveSkinId` (D-181) vẫn cần.
- `PUT /api/courses/[id]/settings`: bỏ khối gate `customize_appearance` (không còn field bị gate) —
  endpoint trở lại đúng nghĩa "sở thích cá nhân, miễn phí"; không cần đọc `course.owner` nữa.
- `courseSettingSchema` bỏ 3 field; `courseSchema`/`courseUpdateSchema` nhận thêm
  `bgType: z.enum(["none","color","image"]).optional()`, `bgColor: z.string().trim().max(64).nullable().optional()`,
  `bgImage: z.string().trim().url().nullable().optional()`.
- Nút "Thiết lập lại" của học viên không còn đụng tới nền — reset không xóa được màu giáo viên đặt.
- i18n: chuỗi `courses.settings.background|bgNone|bgColor|bgImage|pickColor|chooseImage|changeImage`
  chuyển sang không gian `teach.*` (giữ cả `vi` và `en` theo quy tắc D-200).

**Hệ quả chấp nhận:** học viên nào trước đây tự đặt nền riêng sẽ mất lựa chọn đó và thấy nền của giáo
viên. Đây đúng là chủ ý của owner.

## Test

Pause test D-245 (mở rộng 2026-07-25) vẫn còn hiệu lực: **không viết test mới**, không chạy suite đầy đủ.
Nhưng các file test hiện có sẽ đỏ vì đổi hình dạng dữ liệu và phải được **sửa cho khớp, không xóa**:
`CourseSettingsDialog.test.tsx`, `PlayerShell*.test.tsx`, `LessonPane.branches.test.tsx`,
`course-settings.test.ts`, `api/courses/[id]/settings/route.test.ts`, `owner-transfer.test.ts`,
`validation.test.ts`, `CourseEditor*.test.tsx`.

Cổng chất lượng trước khi push: `npm run build` + `npm run lint` (cả hai phải xanh).

## Việc phải làm khi đóng phiên

- Thêm entry Decision Log mới vào `docs/changelogs.html` (nền nội dung thành thuộc tính khóa học,
  đảo một phần D-152: gate vẫn theo tier chủ khóa nhưng chỗ chỉnh chuyển sang `/teach`).
- Cập nhật CLAUDE.md ở đoạn mô tả `customize_appearance` (đang ghi "gates the player's content-background
  … in `PUT /api/courses/[id]/settings`") cho khớp thực tế mới.
- Blueprint docs (`docs/html/` + `docs/md/`): **không** đụng — đây không phải thay đổi cấu trúc lớn.
