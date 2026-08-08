# Media trash + image usage — design

**Date:** 2026-08-08
**Status:** designed, chưa thi hành
**Decision Log entry:** cấp khi merge pha A
**Extends** `docs/superpowers/specs/2026-07-17-multimedia-library-design.md` (D-196/D-198). Không
đảo quyết định nào của spec đó, **trừ một điểm**: §6 của nó chốt "IMAGE không tính lượt dùng" —
pha B + C ở đây bỏ giới hạn ấy, bằng đúng cơ chế §"Consequences for later" đã dự trù (index cho
block JSON trên R2).

---

## 1. Problem

Cột **ĐANG DÙNG** ở `/teach/multimedia` hiện trả `Không xác định` cho mọi ảnh. Đó là quyết định có
chủ đích (spec 2026-07-17 §6: ảnh nhúng trong block JSON mà SQL không đọc được, nên nói "Chưa dùng"
là lời nói dối làm hỏng bài học). Nhưng hiện trạng còn một lỗ **nặng hơn** việc thiếu con số:

| #   | Vấn đề                                                                                                                                                                                      | Bằng chứng                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Xoá ảnh **phá nội dung ngay, không cảnh báo riêng, không undo**: route xoá thật object trên Cloudinary trong khi URL vẫn nằm trong thân bài học / `Course.coverImage` / `Question.mediaUrl` | `src/app/api/media/assets/[id]/route.ts:153-158` (_"Images always report unknown, so they are never blocked here"_) + `:209-210` (`cloudinary.uploader.destroy`) |
| 2   | Nhánh `?force=1` của admin chỉ null-out **cột DB**; nó **không** gỡ được ảnh khỏi block JSON trên R2                                                                                        | `route.ts:173-198` — chỉ `lesson`/`question`/`questionOption`/`bankQuestion`/`bankQuestionOption`                                                                |
| 3   | Thanh dung lượng trên trang media và cổng chặn upload nói **hai số khác nhau**                                                                                                              | thanh: `assets/route.ts:133-136` (`mediaAsset.aggregate`) ≠ cổng: `media-storage.ts:16-27` (`usedBytesForOwner`, cộng cả `LessonAttachment`)                     |
| 4   | Preflight chuyển chủ khoá học đếm thiếu dung lượng người nhận (cùng họ lỗi #3)                                                                                                              | `owner-transfer.ts:176` — `mediaAsset.aggregate`, bỏ `LessonAttachment`                                                                                          |
| 5   | Tệp đính kèm **không bao giờ** chuyển chủ, dù schema nói quota luôn thuộc chủ khoá học                                                                                                      | `owner-transfer.ts` không hề chạm `lessonAttachment`; schema `prisma/schema.prisma:880-881`                                                                      |
| 6   | `findUsage` trả tên bài học + slug khoá học **không kiểm quyền** người hỏi; ref chéo chủ sở hữu là có thật vì restore copy `mediaUrl` nguyên văn                                            | `media-usage.ts:173-197` + `course-backup-restore.ts:241,248`                                                                                                    |

Nói cách khác: câu hỏi thật không phải "hiển thị con số" mà là **"làm sao để số 0 đáng tin, và làm
sao để một câu trả lời sai không phá nội dung của giáo viên"**.

## 2. Decisions (owner chốt 2026-08-08)

| Quyết định                       | Giá trị                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| Thùng rác áp cho                 | **cả 3 loại** (VIDEO/AUDIO/IMAGE) — một luật xoá duy nhất                                  |
| File trong thùng rác tính quota  | **có**, kèm nút "Xoá vĩnh viễn ngay"                                                       |
| Thời hạn giữ                     | **7 ngày**                                                                                 |
| Auto-purge                       | **có** (cron) + **thông báo trước** khi còn **2 ngày**                                     |
| Bỏ vào thùng rác                 | **ẩn ngay khỏi bài học** (chốt sau, thay cho phương án "nội dung vẫn chạy tới ngày purge") |
| Admin vượt rào xoá ảnh đang dùng | **được** — chỉ là bỏ qua 409 lúc bỏ vào thùng rác, vẫn có 7 ngày hoàn tác                  |
| Trần upload ảnh                  | **4 MB** + nén ở client — trần body của Vercel là 4.5 MB (§5.5)                            |
| Phạm vi spec                     | **cả 3 pha** (A: thùng rác · B: đếm ảnh từ cột SQL + chặn xoá · C: index thân bài học)     |
| Cơ chế index (pha C)             | bảng ref `MediaBodyRef` khoá theo `usageKey` chuẩn hoá, `assetId` late-binding             |

Đã cân và **loại**: cột `Lesson.bodyMediaKeys String[]` (đếm phải raw SQL, lọc "chưa dùng" quay lại
bẫy `notIn` hàng nghìn tham số) và cột đếm sẵn `MediaAsset.usageCount` (đảo nguyên tắc "computed
live" của spec 2026-07-17 §3, và mở drift ở đúng chỗ chết người: số 0 sai ⇒ purge mất ảnh).

## 3. Invariants

Bốn bất biến này là phần chịu lực của thiết kế. Vi phạm bất kỳ cái nào là quay về đúng lỗ đang có.

1. **Bỏ vào thùng rác là ẩn ngay khỏi mọi bề mặt học tập** (owner chốt 2026-08-08). Không chờ tới
   ngày purge: hậu quả của lệnh xoá phải **thấy được lập tức** và **hoàn tác được**, thay vì im lặng
   7 ngày rồi hỏng đúng lúc không ai xem. Bits vẫn còn trên provider — cái bị chặn là **đường đọc**,
   nên khôi phục là tức thì và không mất gì. Danh sách bề mặt ở §5.4.
2. **Hết 7 ngày là purge thật, không kiểm lại lượt dùng.** Vì bất biến #1 đã làm hậu quả hiện ra
   ngay và có thông báo ở ngày thứ 5, giáo viên đã có đủ hai lần để nhận ra. Tự khôi phục ở ngày
   purge lại là một cú thay đổi nội dung bất ngờ cho một quyết định họ đã thấy hậu quả rồi. Hệ quả
   tốt: **không cần** cờ `forcePurge`, không cần logic kiểm-lượt-dùng trong cron — admin vượt rào chỉ
   đơn giản là bỏ qua 409 lúc bỏ vào thùng rác.
3. **Không có đường hard-delete tức thì trong hệ thống.** Mọi lệnh xoá đều đi qua thùng rác; chỗ
   duy nhất gọi provider cleanup là `?permanent=1` và cron purge. Sai sót nào cũng cứu được trong 7 ngày.
4. **Số 0 chỉ được nói ra khi chứng minh được.** Còn bất kỳ bài học nào chưa index
   (`Lesson.bodyIndexedAt = null`) trong phạm vi owner ⇒ ảnh hiện `Không xác định`, **không bao giờ**
   `Chưa dùng`.

## 4. Data model

```prisma
model MediaAsset {
  // ... giữ nguyên
  deletedAt     DateTime?  // null = đang hoạt động; có giá trị = trong thùng rác + mốc đếm 7 ngày
  deletedById   String?    // ai bỏ vào (cần cho audit khi admin vượt rào)
  purgeWarnedAt DateTime?  // đã gửi cảnh báo "còn 2 ngày" chưa — thiếu cột này cron spam mỗi ngày
  usageKey      String?    // khoá chuẩn hoá để join với MediaBodyRef (pha C)
  @@index([ownerId, deletedAt])
  @@index([usageKey])
}

model Lesson {
  // ... giữ nguyên
  bodyIndexedAt DateTime?  // cầu chì của bất biến #4; backfill dùng chính cột này để resume
}

// Pha C — lượt dùng ở những chỗ SQL không đọc được: thân bài học (block JSON trên R2)
// và media nằm trong Question.data / BankQuestion.data.
model MediaBodyRef {
  id             String  @id @default(cuid())
  lessonId       String?  // FK Cascade
  bankQuestionId String?  // FK Cascade — câu hỏi ngân hàng không thuộc bài học nào
  usageKey       String
  assetId        String?  // FK SetNull; điền sau (late binding, §7)
  // HAI unique riêng, KHÔNG phải một unique ba cột: trong Postgres `NULL != NULL`,
  // nên `@@unique([lessonId, bankQuestionId, usageKey])` cho phép chèn trùng đúng
  // lúc một trong hai anchor là NULL — tức là luôn. Mỗi ref chỉ có một anchor
  // non-null, nên mỗi unique dưới đây chặn được đúng họ ref của nó.
  @@unique([lessonId, usageKey])
  @@unique([bankQuestionId, usageKey])
  @@index([usageKey])
  @@index([assetId])
  @@map("media_body_refs")
  @@schema("littlehouse")
}
```

**Không** thêm `TRASHED` vào `enum MediaStatus` (`schema.prisma:917`): `status` đang mô tả _vòng đời
upload_ (UPLOADING/READY/FAILED); nhồi trục thứ hai vào cùng cột buộc mọi filter `status` sẵn có
phải nhớ một nghĩa mới. `deletedAt` là trục độc lập.

Migration: `prisma migrate dev` **không chạy được** trong môi trường này (shadow DB thiếu schema
`auth` của Supabase). Hand-author SQL dưới `prisma/migrations/<ts>_media_trash/migration.sql` rồi
`npm run db:migrate:deploy` — cả 4 cột `MediaAsset` + `Lesson.bodyIndexedAt` đều nullable/có default
nên không cần backfill dữ liệu cho migration.

## 5. Phase A — thùng rác

### API

| Endpoint                                    | Hành vi                                                                                                                                            |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DELETE /api/media/assets/[id]`             | **Đổi nghĩa thành bỏ vào thùng rác**: set `deletedAt`/`deletedById`. **Gỡ** provider cleanup (`:204-214`) khỏi đường này                           |
| `POST /api/media/assets/[id]/restore`       | `deletedAt = null`, `purgeWarnedAt = null`                                                                                                         |
| `DELETE /api/media/assets/[id]?permanent=1` | Chỉ chạy khi **đã** ở thùng rác (chưa ⇒ 409): tránh xoá vĩnh viễn bằng một cú bấm. **Chỗ duy nhất** còn gọi provider cleanup + `mediaAsset.delete` |
| `GET /api/media/assets?trashed=1`           | Liệt kê thùng rác. List mặc định thêm `deletedAt: null`                                                                                            |
| `PATCH /api/media/assets/[id]`              | 409 nếu đang ở thùng rác                                                                                                                           |
| `POST /api/media/assets/[id]/replace`       | 409 nếu A **hoặc** B ở thùng rác (`replace/route.ts:38-39`)                                                                                        |

RBAC không đổi (đã xác minh): student ⇒ 403 (`route.ts:143`); giáo viên khác **kể cả co-teacher
ACCEPTED** ⇒ 404 vì scope cứng theo `ownerId` (`:147`); owner ⇒ OK; admin bypass (D-196).

### Dung lượng

- `usedBytesForOwner` giữ nguyên — nó không lọc `deletedAt` nên trashed đã được tính, đúng quyết định.
- Thêm `trashedBytesForOwner(ownerId)` để UI hiện tách.
- **Sửa lỗi #3:** `assets/route.ts:133-136` đổi sang `usedBytesForOwner`, trả thêm `trashedBytes`.
- Thanh dung lượng: `Đã dùng 41 MB / 59 GB · 3 MB trong thùng rác` + link sang tab thùng rác.

### Cron + thông báo

- `/api/cron/media-purge`, auth `Bearer CRON_SECRET` theo đúng mẫu
  `cron/notifications-cleanup/route.ts:16-20` (thiếu secret ⇒ 401, không bao giờ để cron destructive mở),
  lịch `0 5 * * *` thêm vào `vercel.json`.
- Mỗi lần chạy, theo thứ tự:
  1. **Cảnh báo:** row có `deletedAt <= now - 5 ngày`, `purgeWarnedAt = null` ⇒ một notification
     **gộp theo owner** (không phải mỗi file một cái) qua `createTransactionalNotification`, rồi
     stamp `purgeWarnedAt`. Text tiếng Việt cứng theo tiền lệ `classes/[id]/invites/route.ts:91-96`;
     `icon: null` vì bell luôn vẽ `BellIcon` (`HeaderNotificationBell.tsx:184`) và không map icon per-row.
  2. **Purge:** row có `deletedAt <= now - 7 ngày` ⇒ provider cleanup + xoá row. **Không** kiểm lại
     lượt dùng (bất biến #2): nội dung đã ẩn từ ngày 0 và đã có thông báo ở ngày 5.

Chặn khi đang dùng áp ngay từ pha A: 409 `IN_USE` sẵn có (`route.ts:160`) giờ chặn **bước bỏ vào
thùng rác**, không phải bước xoá vĩnh viễn. Admin `?force=1` bỏ qua đúng cái 409 đó (audit như D-198).

### 5.4 Ẩn khỏi bề mặt học tập (bất biến #1)

Bốn điểm chặn. Mỗi điểm là **một** nơi, không được nhân bản theo vai (D-213):

| Bề mặt                        | Điểm chặn                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Video bài học                 | `lessons/[id]/video-play/route.ts:60` — asset `deletedAt != null` ⇒ trả lỗi "nội dung không còn"                                                                                                  |
| Âm thanh bài học              | `get-course-player.ts:242,293` đã gom mọi `audioUrl` và tra `MediaAsset` sẵn (qua `audio-transcript-server.ts:22`) ⇒ mở rộng cùng query đó để `audioUrl = null` khi trashed. Không thêm query nào |
| Ảnh trong thân bài            | Một helper dùng chung bọc `readLessonContent`, gọi từ **cả** `content/route.ts:36` và `learn/page.tsx:109`: rút URL ảnh trong doc ⇒ 1 query `MediaAsset` ⇒ thay node bằng placeholder             |
| Ảnh bìa / nền / media câu hỏi | Cùng cách: chỗ server đọc `coverImage`/`bgImage`/`mediaUrl` để dựng payload cho học viên (điểm chặn chính xác chốt khi lên plan, không đoán trước)                                                |

Placeholder là **một** thành phần trung tính, **giống nhau cho mọi vai** — không làm bản riêng cho
giáo viên. Hai đường render theo vai là đúng lỗi D-213 đã trả giá.

### 5.5 Trần 4.5 MB của Vercel (sửa luôn trong pha A)

Vercel giới hạn body của function ở **4.5 MB** và trả `413 FUNCTION_PAYLOAD_TOO_LARGE`
(`vercel.com/docs/functions/limitations`, 2026-07-01). `/api/media/upload-image` đang cho tới **5 MB**
(`route.ts:32-33`) ⇒ ảnh 4.6–5 MB bị chặn **trước khi** vào code, client chỉ thấy 413 mơ hồ. Hai route
ảnh còn lại an toàn: thảo luận 2 MB (`discussion/upload-image/route.ts:16`), avatar 1 MB
(`account/avatar/route.ts:30`). Ảnh là đường duy nhất đi qua body function — audio và tệp đính kèm
dùng presigned URL lên R2, video qua Bunny.

Sửa: (a) hạ trần xuống **4 MB** — không phải 4.5, vì body multipart lớn hơn chính file (boundary +
header); (b) **thu nhỏ ở client trước khi gửi** (canvas, cạnh dài ≤ 2000px, JPEG q0.85) — thiếu bước
này thì trần 4 MB chặn đúng ảnh chụp điện thoại, vốn 3–8 MB là bình thường; (c) lỗi trả về theo 3
tầng (`specs/2026-08-03-form-error-handling-design.md`): lỗi thuộc ô chọn tệp ⇒ helper text đỏ dưới
ô, không phải toast.

Hướng tương lai (không làm bây giờ): browser upload thẳng lên Cloudinary bằng signature — bỏ hẳn trần
4.5 MB, nhưng phải chẻ quota check thành hai bước (trước khi cấp signature + khi register).

### UI

`MediaManager` thêm tab **Thùng rác** (dùng `ModernTabs` sẵn có), mỗi dòng có _Khôi phục_ +
_Xoá vĩnh viễn_, cột **CÒN LẠI** hiện số ngày tới hạn purge. Nút xoá ở tab chính đổi nhãn thành
"Chuyển vào thùng rác". Mọi chữ mới vào `src/i18n/messages/{vi,en}.ts` — cả hai ngôn ngữ (D-200).

**Hồi quy phải sửa cùng lúc:** `MediaManager.tsx:275,280,351` đang dùng `usedCount ?? 0`. Khi pha B
làm ảnh trả số thật, ba chỗ này lặng lẽ đổi hành vi (xoá hàng loạt bắt đầu **skip** ảnh; admin **tự
động** gửi `force=1`). Không được tách pha cho ba chỗ này.

## 6. Phase B — đếm ảnh từ cột SQL + chặn xoá

**Nguyên tắc chọn cột: đếm MỌI cột SQL có thể chứa URL ảnh, không loại trừ bằng suy đoán "đường UI
đó không tới được".** Bỏ sót một cột ⇒ số 0 sai ⇒ mất ảnh. Thêm một query song song ⇒ vài ms.

| Cột                                                    | Ghi chú                                                                                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Course.coverImage` (`schema:496`)                     | ảnh bìa                                                                                                                                                                     |
| `Course.bgImage` (`schema:516`)                        | nền player (D-278)                                                                                                                                                          |
| `Question.mediaUrl`, `QuestionOption.mediaUrl`         | khớp theo URL nên không cần xét `mediaKind`                                                                                                                                 |
| `BankQuestion.mediaUrl`, `BankQuestionOption.mediaUrl` | ngân hàng câu hỏi                                                                                                                                                           |
| `User.image`                                           | dialog avatar tắt tab thư viện (`ProfileSection.tsx:653`) **nhưng tab "URL trực tiếp" vẫn còn** (`ImagePickerDialog.tsx:126`) ⇒ dán URL ảnh thư viện làm avatar là làm được |
| `DiscussionMessage.imageUrl` (`schema:1391`)           | đếm theo cùng nguyên tắc                                                                                                                                                    |

`findUsage` sửa hai việc:

1. Thêm nhánh ảnh: cover/bg ⇒ khoá học; media câu hỏi ⇒ bài học (qua `quiz.lesson`); bank ⇒ ngân
   hàng câu hỏi; `User.image` ⇒ nhãn "ảnh đại diện", không link.
2. **Bịt lỗi #6:** chỉ liệt kê nơi người hỏi được phép xem; phần còn lại gộp thành _"và n nơi khác"_.
   Vẫn **đếm đủ** tất cả (con số phục vụ an toàn khi xoá), chỉ giới hạn phần **liệt kê**.

### Chặn xoá

`countUsage` trả số cho IMAGE ⇒ 409 `IN_USE` tự áp qua `route.ts:160`, không cần nhánh mới. Chặn ở
**bước bỏ vào thùng rác** — đó là lúc nội dung bắt đầu ẩn, nên đó là lúc phải chặn.

Admin `?force=1` vượt đúng cái 409 đó, kèm `logAdminAction` như D-198. Không cần cờ nào trên row:
vì purge không kiểm lượt dùng (bất biến #2), hành vi force chỉ khác ở bước chặn.

Ảnh bị chặn thì giáo viên gỡ khỏi bài học trước rồi xoá — và vì `findUsage` liệt kê đúng những bài
học đó, đường đi rõ ràng chứ không phải đoán.

**Cố ý KHÔNG ở pha B:** `Question.data.classification.cards[].mediaUrl` (`validation.ts:597`) — nằm
trong JSONB; gom vào pha C cùng cơ chế index thay vì viết một câu `jsonb` riêng.

## 7. Phase C — index thân bài học

- **Chuẩn hoá khoá.** `mediaUsageKey(urlOrKey)` trong `src/lib/media-usage-key.ts` (+ test riêng):
  URL Cloudinary ⇒ `public_id`; URL khác ⇒ URL đã trim. Nhờ vậy cùng một ảnh dán tay kèm
  transformation vẫn ra một khoá. Bằng chứng cần thiết: `ImagePickerDialog.tsx:126` (tab URL trực
  tiếp) và `ImageNode.tsx:390` (`parseHTML: img[src]`, dán HTML từ ngoài) đều tạo được URL lệch.
  Đường upload chuẩn thì khớp tuyệt đối — `upload-image/route.ts:58` lưu `secure_url` và
  `ImageNode.tsx:316` nhúng đúng URL đó; grep toàn repo không có transformation Cloudinary nào.
- **Hook.** `syncBodyMediaRefs(anchor, doc)` gọi từ `content/route.ts:62`,
  `course-backup-restore.ts:124`, và các route lưu `Question.data` / `BankQuestion.data`. Hai chốt
  bắt buộc: **no-op khi tập khoá không đổi** (autosave tối thiểu **3 giây** —
  `autosave-pref.ts:11` ⇒ nếu không, mỗi 3s một lần ghi lại index), và `deleteMany` + `createMany`
  theo anchor **trong một transaction** để hai lần autosave chồng nhau không sinh trạng thái lai.
- **Xoá: không cần hook.** `lessonId`/`bankQuestionId` cascade ⇒ xoá bài học/module/khoá học tự dọn
  index. Bốn call-site `deleteLessonContent` (`courses/[id]/route.ts:160`, `lessons/[id]/route.ts:142`,
  `modules/[id]/route.ts:139`, `course-backup-restore.ts:313`) không phải biết gì về index.
- **Late binding.** Ảnh có thể được nhúng **trước khi** tồn tại row `MediaAsset` (ảnh Cloudinary cũ
  — backfill Cloudinary vẫn chưa làm, spec 2026-07-17 §213; hoặc URL dán tay). Ref vẫn được ghi với
  `assetId = null`; `createMediaAsset` sau đó `updateMany` nối `assetId` cho mọi ref cùng `usageKey`.
  Thiếu bước này chính là bẫy "index rỗng ⇒ báo Chưa dùng".
- **Backfill.** `scripts/backfill-media-body-refs.ts`: 1 R2 GET/bài học, idempotent, `--dry-run`,
  resume bằng `Lesson.bodyIndexedAt`. Body không đọc được / không phải JSON ⇒ coi là không có ref
  **nhưng KHÔNG stamp `bodyIndexedAt`** (bất biến #4: chưa chứng minh được thì đừng nói 0).
- **`unusedOnly` cho ảnh.** `bodyRefs: { none: {} }` (0 tham số, index được) **và** URL không nằm
  trong tập lấy từ các cột ở pha B. Tập sau vẫn là `notIn` — nhỏ hơn nhiều so với việc nhồi cả body
  vào (chỉ ảnh làm cover/bg/media câu hỏi), nhưng là **điểm cần đo lại nếu dữ liệu phình** (§10).

## 8. Owner transfer fixes

Ba lỗi, đều nằm trong tầng kế toán dung lượng mà epic này đang sửa:

1. **Rác của người cũ làm fail preflight** (lỗi mới do thùng rác). `mediaAgg` (`owner-transfer.ts:155`)
   chỉ lọc `status: { not: "FAILED" }`. Sửa: loại `deletedAt` khỏi `mediaAgg` **và** thêm
   `deletedAt: null` vào `updateMany` (`:397`) — phải đi cùng nhau, loại khỏi preflight mà vẫn
   chuyển thì người nhận vượt cap ngay lúc nhận. Asset trong thùng rác mà khoá học **vẫn đang dùng**
   ⇒ **khôi phục rồi mới chuyển**: ý định xoá của chủ cũ không được phép purge mất nội dung của khoá
   học giờ đã thuộc người khác. Phạm vi thực tế chỉ video/âm thanh — ảnh không
   bao giờ chuyển chủ (`:395-396`, ảnh luôn `courseId: null`, xác nhận ở `upload-image/route.ts:66`).
2. **Preflight đếm thiếu dung lượng người nhận** (lỗi #4). `recipientUsedAgg` (`:176`) ⇒ dùng
   `usedBytesForOwner(recipient.id)`, cùng một hàm với cổng chặn upload.
3. **Tệp đính kèm không chuyển chủ** (lỗi #5). Thêm `tx.lessonAttachment.updateMany({ where: { courseId },
data: { ownerId: toUserId } })` trong cùng transaction, và cộng byte đính kèm của khoá học vào
   `mediaBytes` phía incoming.

## 9. Out of scope (cố ý)

- **Đăng ký avatar / ảnh thảo luận / logo-chữ ký chứng chỉ vào `MediaAsset`.** Avatar và ảnh thảo
  luận do **học sinh cũng upload** (`ImagePickerDialog.tsx:34`) ⇒ thư viện giáo viên sẽ ngập ảnh chat
  và phải bịa `ownerId`; logo/chữ ký/mẫu chứng chỉ lưu bằng **R2 key**
  (`CourseCertConfig.logoKey/signatureKey/uploadKey`) còn `MediaAsset` khoá theo `url @unique` ⇒ phải
  bịa URL. Thay vào đó **sửa câu mô tả trang** cho đúng phạm vi ("media dùng trong nội dung khoá học").
- **Lỗ metering riêng, ghi nhận nhưng không sửa ở đây:** `/api/discussion/upload-image` và
  `/api/account/avatar` **không** gọi `assertStorageWithin` ⇒ giáo viên free upload ảnh 2 MB không
  giới hạn số lượng qua thảo luận, lách `storage_max_mb`. Bug riêng, cấp entry Decision Log riêng.
- **Index thân bài làm của học sinh** (`submissions/route.ts:180`). Học sinh không upload ảnh được
  (403 tại `upload-image/route.ts:24`); rủi ro còn lại là học sinh dán URL ảnh của giáo viên — nhỏ,
  và thùng rác đã đỡ.
- **Replace cho ảnh** vẫn 400 (`replace/route.ts:49`) — không thuộc epic này.

## 10. Risks & measurements

| Rủi ro                                                                                                      | Xử lý                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backfill không hoàn chỉnh ⇒ `Chưa dùng` sai                                                                 | Cầu chì `bodyIndexedAt` (bất biến #4). Không có cầu chì thì **không được** bật pha C                                                                                                                                                        |
| `notIn` phình tham số ở `unusedOnly` (ảnh dùng làm cover/bg/media câu hỏi)                                  | Chấp nhận ở pha C như đường audio hiện tại; **đo lại** khi số ảnh loại này vượt ~2000, khi đó chuyển sang `NOT EXISTS` raw                                                                                                                  |
| Chi phí backfill = 1 R2 GET/bài học                                                                         | Chạy `--dry-run` + `prisma.lesson.count()` trước để biết quy mô; script resumable nên chạy nhiều lần được                                                                                                                                   |
| Trashed bytes làm preflight chuyển chủ chặt hơn                                                             | Đúng theo quyết định "vẫn tính quota"; §8.1 xử lý phần rác **không** đang dùng                                                                                                                                                              |
| Ref chéo chủ sở hữu sau restore                                                                             | §6 giới hạn phần **liệt kê**, vẫn đếm đủ                                                                                                                                                                                                    |
| **Học sinh thấy nội dung hỏng ngay** khi giáo viên bỏ file vào thùng rác (hệ quả trực tiếp của bất biến #1) | Ba lớp giảm thiểu: 409 chặn khi phát hiện được đang dùng (pha A cho video/âm thanh, pha B+C cho ảnh) · placeholder là chữ trung tính, không phải icon ảnh hỏng · thông báo ngày 5. Cửa sổ còn lại chỉ là ảnh trong thân bài **trước** pha C |
| Ẩn ảnh cần 1 query mỗi lần đọc thân bài (§5.4)                                                              | Chỉ chạy khi doc có ảnh; sau pha C thay bằng `MediaBodyRef` (đã có index) nên hết cả query rút URL                                                                                                                                          |

## 11. Testing

Ngưỡng: ~70% coverage trên code mới (D-234). Ma trận vai rẻ vì scope media cứng theo `ownerId`:
student ⇒ 403, **co-teacher ACCEPTED ⇒ 404**, owner ⇒ OK, admin ⇒ bypass + force. Ngoài ma trận vai,
phải có test chốt từng bất biến:

- trashed ⇒ video **không** phát được, `audioUrl` về null, ảnh trong thân bài thành placeholder,
  và **khôi phục thì trở lại đúng như trước** — bất biến #1, test cả hai chiều
- placeholder **giống nhau** cho học sinh và cho giáo viên (chống tái diễn D-213)
- trashed **vẫn tính** vào `usedBytesForOwner`
- purge sau 7 ngày **xoá thật kể cả khi còn đang dùng**, không tự khôi phục — bất biến #2
- `?permanent=1` trên row **chưa** ở thùng rác ⇒ 409 — bất biến #3
- upload ảnh 4.1 MB ⇒ chặn ở client kèm helper text dưới ô, không phải toast (§5.5)
- cảnh báo purge gửi **đúng một lần** (`purgeWarnedAt`)
- `syncBodyMediaRefs` **no-op** khi tập khoá không đổi (mô phỏng autosave 2 lần)
- late binding: nhúng ảnh ⇒ đăng ký asset sau ⇒ count vẫn đúng
- `bodyIndexedAt = null` ⇒ ép `Không xác định` dù index rỗng — bất biến #4
- `mediaUsageKey` chuẩn hoá URL có transformation về cùng khoá
- xoá bài học ⇒ ref cascade (không còn rác trong `media_body_refs`)
- owner transfer: rác không chuyển; asset trashed-nhưng-đang-dùng được khôi phục rồi chuyển; đính kèm đổi `ownerId`

## 12. Phasing

Ba pha merge độc lập, theo thứ tự. Owner đã chọn gộp một spec; spec vẫn chia pha để mỗi pha ra
production riêng.

| Pha | Nội dung                                                                                                                                            | Ước lượng (đã gồm test + i18n + Decision Log) |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| A   | Thùng rác + **ẩn khỏi bề mặt học tập** (§5.4), cron purge + cảnh báo, sửa thanh dung lượng, 3 lỗi owner-transfer, **trần 4 MB + nén client** (§5.5) | ~3–3.5 ngày                                   |
| B   | Đếm ảnh từ cột SQL, `findUsage` + bịt rò rỉ, chặn xoá, sửa 3 chỗ `usedCount ?? 0`                                                                   | ~1.5 ngày                                     |
| C   | `MediaBodyRef` + `mediaUsageKey` + hook + late binding + backfill + `unusedOnly`                                                                    | ~2.5–3 ngày                                   |

Pha A đứng một mình có nghĩa: nó chặn chảy máu (lỗi #1) kể cả khi B/C không bao giờ làm.
