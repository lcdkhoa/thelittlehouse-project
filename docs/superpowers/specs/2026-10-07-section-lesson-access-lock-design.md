# Design Spec: Khoá quyền truy cập cho Nhóm và Bài học (mật khẩu + lịch)

**Ngày:** 2026-10-07
**Trạng thái:** Owner duyệt spec + plan 2026-10-07; quyết định §6.2 và §6.6 ở D-411
**Nhánh:** `feat/section-lesson-access-lock` (tách từ `master` @ `d2f7f8c8`)
**Decision Log:** D-409 (quy tắc model khi thi hành), D-410 (spec này), D-411 (quyết định §6.2 + §6.6)

---

## 1. Bối cảnh

Khách hàng yêu cầu khoá được **Nhóm** (`Section`) và **từng Bài học** (`Lesson`), không chỉ Chương
(`Module`). Hiện nay chỉ `Module` có cấu hình khoá:

- Cột `passwordHash`, `availableFrom`, `availableUntil` ở `prisma/schema.prisma:788-790`.
  `Section` (`:1066-1079`) và `Lesson` (`:802-…`) không có.
- Bộ máy tính khoá `computeModuleLock` (`src/lib/module-gating.ts:20-48`) là hàm thuần, chỉ biết
  ba lý do `schedule_before` / `schedule_after` / `password`.
- Mở khoá mật khẩu ghi `ModuleUnlock` (`schema.prisma:1495-1507`) qua
  `POST /api/modules/[id]/unlock`.

North Star (`docs/learning-platform-redesign.md` §5) đã viết cấu hình khoá áp cho "each module (and
optionally course/lesson)". Mô hình Moodle có restrict-access ở mọi hoạt động. Yêu cầu này **không**
mâu thuẫn quyết định nào trong Decision Log.

## 2. Phạm vi

**Làm:**

1. Mật khẩu và lịch (`availableFrom`/`availableUntil`) cho **Nhóm** và **Bài học**.
2. Một hàm tính khoá gộp 3 tầng (chương → nhóm → bài), mọi nơi tính khoá đều đi qua nó.
3. API mở khoá cho nhóm và bài; form trong editor; hiển thị khoá trong player.
4. Phần phụ bắt buộc: đặt lại tiến độ, backup/restore, chuyển quyền sở hữu, i18n, tài liệu.

**Không làm (owner chốt 2026-10-07):**

- Điều kiện "phải hoàn thành X trước" — **bỏ hẳn**, không để lại cột, bảng hay nhánh code dở dang.
- Khoá theo lớp (`Class`), mật khẩu dùng chung giữa các tầng, khoá cấp khoá học.
- Hiển thị khoá nhóm/bài trong `StudentJourney` của teacher hub (`src/lib/teacher-hub.ts:516`
  vẫn chỉ tính khoá chương).

## 3. Quy tắc hành vi

| ID        | Quy tắc                                                                                                                                                                                                                                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BR-1**  | Chương, nhóm và bài là **ba tầng độc lập**. Mỗi tầng có `passwordHash`, `availableFrom`, `availableUntil`, đều nullable. Null ở cả ba nghĩa là tầng đó mở.                                                                                                                                                                                    |
| **BR-2**  | **Khoá hiệu lực** của một bài = tầng chương, cộng tầng nhóm (nếu bài thuộc nhóm), cộng tầng bài. Bài bị khoá khi **bất kỳ** tầng nào khoá. Bài không thuộc nhóm chỉ có hai tầng.                                                                                                                                                              |
| **BR-3**  | **Tầng chặn** là tầng **ngoài cùng** đang khoá (chương trước nhóm, nhóm trước bài). Player và API báo lý do của tầng chặn đó. Học sinh mở tầng ngoài trước, rồi mới thấy form của tầng trong.                                                                                                                                                 |
| **BR-4**  | Mỗi tầng có mật khẩu riêng. Trạng thái "đã mở" lưu theo **từng người** và **từng tầng**: mở chương không mở nhóm, mở nhóm không mở bài.                                                                                                                                                                                                       |
| **BR-5**  | Chủ khoá, co-teacher `ACCEPTED` và admin **bỏ qua mọi tầng**. Chế độ mô phỏng học sinh (`simulate=1`, D-349) **chịu khoá như học sinh**: mở khoá ghi vào cookie phiên, không ghi DB.                                                                                                                                                          |
| **BR-6**  | Khách vào bằng link `?share=` chịu cả khoá lịch lẫn khoá mật khẩu, và **không** mở được mật khẩu (route mở khoá đòi đăng nhập). Đây là hành vi hiện có của chương, nay áp cho nhóm và bài.                                                                                                                                                    |
| **BR-7**  | Server từ chối cửa sổ lịch đảo ngược (`availableFrom > availableUntil`) ở nhóm và bài, cùng luật với chương (`moduleWindowRefine`, `src/lib/validation.ts:320-326`).                                                                                                                                                                          |
| **BR-8**  | Cổng gói dùng lại `FEATURES.MODULE_ACCESS_LOCK`, tính trên **tier của chủ khoá** (`requireFeatureForTier`, D-219). Chỉ gác khi **bật**: đặt mật khẩu mới, hoặc một mốc lịch chuyển từ null sang có giá trị. **Gỡ** không bao giờ bị gác. Key không đổi; chỉ đổi nhãn hiển thị thành "khoá chương / nhóm / bài học".                           |
| **BR-9**  | `passwordHash` của nhóm và bài **không bao giờ** rời server. Mọi response trả `hasPassword: boolean` thay thế. Ngoại lệ duy nhất: file backup, giống chương hiện nay.                                                                                                                                                                         |
| **BR-10** | Khi bài bị khoá với người xem, server giữ lại: thân bài R2 (route `content` **và** lần đọc trực tiếp trong `learn/page.tsx:159`), `videoUrl`, `bunnyVideoId`, `audioUrl`, `audioTranscript`, `attachments`, cùng mọi API ghi/đọc qua `getLessonGate` (quiz, bài tập, thảo luận, ghi chú, tiến độ, resume, video-play, nộp bài, tệp đính kèm). |
| **BR-11** | "Đặt lại tiến độ" (`resetLearnerProgress`) xoá thêm `SectionUnlock` và `LessonUnlock` trong khoá đó.                                                                                                                                                                                                                                          |
| **BR-12** | Backup mang ba cột mới của nhóm và bài. File backup cũ không có các cột này vẫn restore được, và giá trị thiếu thành null. Hàng unlock không vào backup (giống `ModuleUnlock`).                                                                                                                                                               |
| **BR-13** | Chuyển quyền sở hữu: cờ `hasModuleLock` (`src/lib/owner-transfer.ts:165-173`) đếm cả nhóm và bài có khoá, để người nhận thiếu gói vẫn được cảnh báo.                                                                                                                                                                                          |
| **BR-14** | Xoá một nhóm đưa bài của nó về "không nhóm" (`onDelete: SetNull`), nên các bài đó **mất khoá cấp nhóm**. Chuyển bài sang nhóm khác đổi khoá hiệu lực của bài. Đây là hành vi chấp nhận, ghi rõ trong help text của form.                                                                                                                      |

## 4. Kiến trúc

### 4.1 Dữ liệu

Migration thuần cộng thêm (`prisma/migrations/20261007120000_section_lesson_access_lock/`):

- `sections`, `lessons`: thêm `passwordHash TEXT`, `availableFrom TIMESTAMP(3)`,
  `availableUntil TIMESTAMP(3)`, đều nullable, không default.
- Bảng mới `section_unlocks` và `lesson_unlocks`, cùng hình dạng `module_unlocks`
  (`prisma/migrations/20260622045647_course_model/migration.sql:142-239`): `id`, khoá ngoại tới
  đích và `users`, `unlockedAt`, unique `(đích, userId)`, index `userId`, `ON DELETE CASCADE`.

Hai bảng riêng thay vì một bảng chung `(loại, id)`, vì bảng riêng giữ được khoá ngoại và cascade.
Code cũ không đọc các cột mới, nên áp migration trước hay sau deploy đều an toàn.

### 4.2 Bộ máy tính khoá (thuần, `src/lib/module-gating.ts`)

`computeModuleLock` giữ nguyên chữ ký (đã có test). Thêm:

```ts
export type LockScope = "module" | "section" | "lesson";

export interface LockTier {
  scope: LockScope;
  id: string;
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
}

/** ModuleLock của tầng chặn, cộng tầng nào và id nào. `scope`/`targetId` null khi mở. */
export interface AccessLock extends ModuleLock {
  scope: LockScope | null;
  targetId: string | null;
}

export function computeAccessLock(opts: {
  tiers: LockTier[]; // thứ tự ngoài → trong
  unlockedIds: ReadonlySet<string>;
  isOwnerOrAdmin: boolean;
  now?: Date;
}): AccessLock;

/** Dựng danh sách tầng của một bài từ hàng module/section/lesson đã select. */
export function lessonLockTiers(input: {
  module: { id: string } & LockColumns;
  section: ({ id: string } & LockColumns) | null;
  lesson: { id: string } & LockColumns;
}): LockTier[];
```

`computeAccessLock` gọi `computeModuleLock` cho từng tầng theo thứ tự và trả tầng **đầu tiên** bị
khoá (BR-3). `AccessLock` là **siêu tập** của `ModuleLock`, nên mọi nơi đang đọc `gate.lock.locked`
không phải đổi kiểu.

Tập `unlockedIds` chứa id của cả ba loại. Id là cuid nên không trùng giữa các bảng.

### 4.3 Nạp trạng thái đã mở (server)

Thêm `loadUnlockedIds(userId, courseId, { simulate })` vào `src/lib/course-access.ts`: một
`Promise.all` đọc ba bảng unlock trong phạm vi khoá học, cộng id trong cookie mô phỏng khi
`simulate`. Cookie mô phỏng (`src/lib/sim-unlock.ts`) giữ nguyên tên cookie, tên hàm
`readSimUnlockedModuleIds` và trần 50; nó chứa thêm id nhóm và bài. Loader player, route
attachments và guest-progress dùng `loadUnlockedIds`; `getLessonGate` đọc unlock qua `select` lồng
nhau (một truy vấn) như hiện nay.

### 4.4 Các nơi tính khoá phải chuyển sang hàm gộp

| Nơi                                                              | Hiện tại                          | Sau                                                                                                                                                                                            |
| ---------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getLessonGate` (`src/lib/course-access.ts:267-353`)             | khoá chương                       | `computeAccessLock` 3 tầng — 16 route lesson + `lesson-attachments.ts` được bảo vệ mà không sửa từng route                                                                                     |
| `getCoursePlayerData` (`src/utils/get-course-player.ts:270-345`) | khoá chương                       | `PlayerModule.lock` giữ khoá chương; thêm `PlayerGroup.lock` (khoá tầng nhóm, null cho nhóm "không nhóm") và `PlayerLesson.lock: AccessLock`; mọi phép giữ lại nội dung đổi sang `lesson.lock` |
| `learn/page.tsx:159`                                             | `current.module.lock.locked`      | `current.lesson.lock.locked` — **đây là chỗ rò rỉ thân bài nếu quên**                                                                                                                          |
| `toSafeModule` (`src/utils/get-course.ts:82-108`)                | khoá chương, chỉ strip `videoUrl` | khoá hiệu lực từng bài; strip `passwordHash` của nhóm và bài                                                                                                                                   |
| `GET /api/modules/[id]` (`route.ts:22-64`)                       | khoá chương                       | khoá hiệu lực từng bài; strip `passwordHash`                                                                                                                                                   |
| `GET /api/courses/[id]/attachments` (`route.ts:117-152`)         | khoá chương                       | khoá hiệu lực từng bài                                                                                                                                                                         |
| `POST /api/courses/[id]/guest-progress` (`route.ts:48-86`)       | khoá chương                       | khoá hiệu lực từng bài; `isOwnerOrAdmin: false` giữ nguyên                                                                                                                                     |

### 4.5 API

**Ghi cấu hình khoá** — tách luật gác của `PATCH /api/modules/[id]` (`route.ts:77-112`) thành helper
dùng chung `src/lib/access-lock-write.ts` (server-only):

```ts
export async function resolveLockWrite(input: {
  password?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
  loadCurrent: () => Promise<{ availableFrom: Date | null; availableUntil: Date | null } | null>;
  ownerTier: string;
}): Promise<{
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}>;
```

Helper này gọi `requireFeatureForTier(ownerTier, FEATURES.MODULE_ACCESS_LOCK)` đúng theo BR-8 và
trả object `data` để ghi. `PATCH /api/modules/[id]`, `PATCH /api/sections/[id]`,
`POST /api/modules/[id]/sections`, `PATCH /api/lessons/[id]` dùng nó (`loadCurrent` trả null khi
tạo mới). `POST /api/courses/[id]/modules` giữ nguyên: luật gác lúc tạo của nó đã đúng BR-8.
Tạo bài (`POST /api/modules/[id]/lessons`) **không** nhận trường khoá (form tạo bài không có các ô
này).

Zod: thêm `accessLockShape` (`password`, `availableFrom`, `availableUntil`) cùng refine cửa sổ
lịch vào `sectionCreateShape` và vào **bản update** của bài (`lessonUpdateSchema`). `getSectionContext`
cần thêm `ownerTier` (hiện chỉ có `getModuleContext` và `getLessonContext` có).

**Mở khoá** — tách thân `POST /api/modules/[id]/unlock` thành `handleUnlock(req, target)` trong
`src/lib/access-unlock.ts`, rồi thêm `POST /api/sections/[id]/unlock` và
`POST /api/lessons/[id]/unlock`. Hành vi của route chương phải giữ nguyên từng nhánh (test hiện có
là thước đo). Khoá rate-limit: `${userId}:${targetId}`, tên `module-unlock` / `section-unlock` /
`lesson-unlock`, cùng trần 10 lần / 300 giây.

**Không lộ hash (BR-9)** — tổng quát `serializeModule` thành `serializeLockable` và áp ở: `toSafeModule`
(cả `sections` và `lessons`), `GET /api/modules/[id]`, `GET`/`PATCH /api/lessons/[id]`,
`POST /api/modules/[id]/lessons`, `POST /api/modules/[id]/sections`, `PATCH /api/sections/[id]`.
Phải có test assert `passwordHash` **không có** trong body của từng route này.

### 4.6 Player

- `UnlockForm` nhận `{ scope, targetId, simulate }` và gọi
  `/api/{modules|sections|lessons}/{id}/unlock`, thêm `?simulate=1` khi mô phỏng.
- `LessonPane`: mọi chỗ đọc `module.lock` (`:148`, `:153`, `:226`, `:230`, `:573`, `:626`, `:695`)
  đổi sang `lesson.lock`. `LockedView` nhận `AccessLock` và chọn `UnlockForm` theo `lock.scope`.
- `PlayerRail`: tiêu đề nhóm (`:340-354`) thêm icon khoá và chú thích lý do khi `group.lock?.locked`;
  icon hàng bài (`:377`) đọc `lesson.lock.locked`. Đầu chương giữ nguyên.

`LessonPane.tsx` và `PlayerRail.tsx` là **file chịu lực layout** (D-393): bắt buộc `npm run
test:layout` và ghi số đo vào Decision Log.

### 4.7 Editor

- Tách khối "Khoá quyền truy cập" của `ModuleDialog` (`CourseEditor.tsx:2869-2931`) thành component
  `AccessLockFields` (cùng file hoặc file riêng trong `src/app/teach/components/`). Component nhận
  `hasPassword`, giá trị, `canLock` (từ `useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK)`), `busy`,
  và chuỗi help text theo `scope`.
- `ModuleDialog` dùng component đó, hành vi không đổi.
- `SectionDialog` (`:3057-3105`) thêm `AccessLockFields`; `onSubmit` đổi từ `(title)` sang
  `(body)`; dialog nới `maxWidth` từ `xs` lên `sm`.
- `LessonEditor` drawer "Cấu hình bài học" thêm một `DrawerSection` dùng `AccessLockFields`. Chỉ lần
  **lưu cấu hình** gửi trường khoá. Ba lần PATCH khác (`LessonEditor.tsx:651`, `:703`, `:769`)
  **không** được gửi `password`. Danh sách theo dõi thay đổi (`:571-579`) thêm các trường khoá.
- Cửa sổ lịch sai ở nhóm và bài: báo lỗi tầng 1 (viền đỏ + helper text ngay ô "Tự động đóng vào"),
  **không** disable nút Lưu (quy ước báo lỗi form). `ModuleDialog` đang disable nút Lưu; giữ nguyên
  để không đổi hành vi chương trong epic này, ghi thành nợ.
- Hàng nhóm và hàng bài trong `CourseEditor` hiện chip `teach.module.passwordChip` /
  `teach.module.scheduleChip` khi có khoá, như hàng chương (`:1594-1601`).
- `teach/lessons/[id]/page.tsx` truyền thêm `hasPassword`, `availableFrom`, `availableUntil` cho
  `LessonEditor` (trang này tự chọn trường nên không lộ hash).

### 4.8 i18n (vi + en)

Thêm `teach.section.accessSection`, `teach.section.passwordHelper`, `teach.lesson.accessSection`,
`teach.lesson.passwordHelper`, `teach.access.sectionRemovedHint` (BR-14), và
`courses.player.lock.sectionLocked`, `courses.player.lock.lessonLocked`. Đổi nội dung
`features.names.module_access_lock` và `features.gate.moduleLock` cho đúng phạm vi mới. Chạy
`npm run test:i18n`.

## 5. Kế hoạch test (theo hành vi, đủ vai — D-213)

| Đơn vị                                                 | Phải chứng minh                                                                                                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `computeAccessLock`                                    | mọi tổ hợp tầng mở/khoá; tầng chặn là tầng ngoài cùng; `unlockedIds` mở đúng tầng của nó và không mở tầng khác; nhân sự bỏ qua; `now` biên                                            |
| `getLessonGate`                                        | học sinh bị chặn bởi khoá nhóm, bởi khoá bài; owner / co-teacher ACCEPTED / admin không bị chặn; `simulate` bị chặn như học sinh                                                      |
| Player loader                                          | `PlayerLesson.lock` khớp `getLessonGate` cho **cùng** bài, cùng người xem (một test so cả hai đường); nội dung bị giữ lại khi khoá nhóm hoặc khoá bài                                 |
| `learn/page.tsx`                                       | thân bài không được đọc khi bài bị khoá bởi tầng nhóm/bài                                                                                                                             |
| Route unlock nhóm, bài                                 | đúng mật khẩu ghi unlock; sai → 403; không có mật khẩu → 400; không xem được nội dung → 404; giáo viên ngoài đội ngũ → 403; nhánh mô phỏng ghi cookie, không ghi DB                   |
| Route ghi cấu hình                                     | owner free đặt khoá → `FEATURE_LOCKED`; co-teacher trên khoá của owner premium → được; gỡ khoá khi owner đã hạ gói → được; cửa sổ đảo ngược → 400; `passwordHash` không có trong body |
| `UnlockForm`                                           | gọi đúng URL theo `scope`; mô phỏng thêm `?simulate=1` (**bug có sẵn — xem §6, viết test đỏ trước**)                                                                                  |
| `AccessLockFields` / `SectionDialog` / `LessonEditor`  | padlock theo **owner-tier**; gửi `password` chỉ khi đổi; gỡ mật khẩu gửi `null`; lịch sai báo lỗi ở ô, nút Lưu vẫn bấm được                                                           |
| `resetLearnerProgress`, backup/restore, owner-transfer | xoá đủ ba bảng unlock; round-trip cột mới; file backup cũ vẫn hợp lệ; cờ `hasModuleLock` bật khi chỉ có bài bị khoá                                                                   |

Mỗi test viết sau code phải được **đột biến** code để thấy nó đỏ được (bài học D-384/D-385).
Ngưỡng coverage trên code mới: ~70% (D-234).

## 6. Rủi ro và câu hỏi mở

1. **Bug có sẵn, chưa chạy thử:** `UnlockForm` (`src/app/courses/components/UnlockForm.tsx:31`) không
   gửi `?simulate=1`. Route mở khoá chỉ hoãn `assertLearner` khi có cờ đó (`route.ts:28-33`), nên
   chủ khoá đang mô phỏng sẽ nhận 403 khi nhập mật khẩu chương. Epic này phải sửa vì form mới cần
   chạy được ở chế độ mô phỏng. Theo quy tắc bug fix: test đỏ trước.
2. **Owner chốt 2026-10-07: SỬA (D-411).** `toSafeCourse` (`src/utils/get-course.ts:111-113`) tính
   `isOwnerOrAdmin` **không** tính co-teacher. Hệ quả: co-teacher mở `CourseEditor` thấy `videoUrl`
   của bài trong chương khoá bị xoá. Tính năng mới mở rộng hiện tượng này sang nhóm và bài. Cách sửa:
   `fetchCourseTree` select thêm `teachers` ACCEPTED của người xem, và `toSafeCourse` dùng cờ
   team-aware giống `getCourseViewAccess` (`course-access.ts:244-247`); `teachers` không có trong
   output. Plan Task 8.
3. Thêm hai truy vấn unlock vào loader player (gộp trong một `Promise.all`), nên độ trễ tăng ít.
4. BR-14: giáo viên xoá nhóm có thể vô tình mở khoá các bài trong nhóm.
5. `npm run test:layout` cần `LAYOUT_PLAYER_URL` trỏ tới link `?share=` của khoá `qa-layout`.
6. **Mở rộng hành vi cũ — owner DUYỆT 2026-10-07 (D-411):** `toSafeModule` (`get-course.ts:99`) và
   `GET /api/modules/[id]` (`route.ts:53`) hiện chỉ xoá `videoUrl` của bài bị khoá, trong khi player
   xoá bốn trường (`videoUrl`, `bunnyVideoId`, `audioUrl`, `audioTranscript`). Plan cho hai đường này
   xoá đủ bốn trường như player (BR-10). Hệ quả: `audioUrl` của bài khoá không còn lộ qua
   `GET /api/courses/[id]`.
