# Tệp đính kèm bài học & khoá học — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành
> plan này theo từng task (Inline Execution). **KHÔNG dùng `subagent-driven-development`** —
> `CLAUDE.md` §Conventions cấm, vì subagent bắt đầu từ ngữ cảnh trắng nên dễ bịa code và bỏ sót
> nhánh vai trò. Các step dùng cú pháp checkbox (`- [ ]`) để theo dõi.

**Goal:** Giáo viên upload tệp tài liệu (pdf/docx/pptx/xlsx/zip…) cho **từng bài học** và cho
**cả khoá học**; học sinh tải về từ tab "Tệp" ở rail phải của course player, hiển thị 2 nhóm
"Tệp của bài này" + "Tệp của khoá học".

**Architecture:** Bảng Postgres riêng `LessonAttachment` (metadata) + object R2 (bits) — cùng khuôn
DB-metadata/R2-bodies của repo. Upload theo **presigned PUT 2 bước** (presign → client PUT thẳng lên
R2 → register row sau khi server xác nhận object tồn tại), **không** proxy file qua route handler.
Download qua **presigned GET ngắn hạn kèm `Content-Disposition: attachment`**, phát ra sau khi route
đã kiểm tra quyền — **không dùng public R2 domain**. Quota tính vào `storage_max_mb` sẵn có; kích cỡ
mỗi tệp gate bằng key mới `lesson_attachment_max_mb` resolve trên **tier của course OWNER**.

**Tech Stack:** Next.js 16 App Router, Prisma 7 + PostgreSQL (schema `littlehouse`), Cloudflare R2
qua `@aws-sdk/client-s3` + `s3-request-presigner`, MUI 9, Vitest + RTL.

## Global Constraints

- **Không dùng `publicUrlFor()` / `CLOUDFLARE_R2_PUBLIC_URL` cho tệp đính kèm.** Public domain chỉ
  có bảo mật "unlisted URL" (`src/utils/cloudflare-bucket.ts:151-153`) ⇒ mất kiểm soát quyền. Mọi
  download đi qua presigned GET do route phát sau khi kiểm quyền.
- **Không proxy bits qua route handler.** Không dùng `formData()` + `Buffer.from(await
file.arrayBuffer())` (khuôn của `submissions/upload`) — file 80 MB sẽ OOM trên serverless.
- **Gate resolve trên tier của course OWNER**, không phải actor (D-219). Client dùng
  `useOwnerLimit` từ `OwnerEntitlementContext`, **không** `useFeature`.
- **Admin bypass** mọi tier check và mọi ownership check.
- **Mọi chữ người dùng thấy phải có i18n cả `vi` và `en`.** Không hardcode chuỗi UI.
- **Báo lỗi form 3 tầng:** lỗi thuộc một ô ⇒ viền đỏ + helper text (không toast); lỗi nghiệp vụ
  không thuộc ô nào ⇒ `ModernAlert severity="error"`; 500/mất mạng ⇒ toast. Server trả **key i18n**,
  không trả câu tiếng Anh.
- **Reuse component sẵn có:** `ModernDropzone`, `ModernField`, `ModernAlert`, `ModernButton`,
  `ModernFormDrawer`, `ModernDialog`, `useFormErrors`. Không tạo dropzone mới.
- **Test:** file mới trong `src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ **phải** có
  `.test.ts` cùng thư mục. Component có logic ⇒ `.test.tsx`. Ngưỡng ~70% trên code mới. Bug fix
  phải có test đỏ trước.
- **Test đủ 4 vai (D-213):** `student` đã ghi danh / `teacher` (owner) / **co-teacher ACCEPTED** /
  `admin`, cộng nhánh module **locked vs unlocked** và **guest share-link**.
- **Prettier:** chỉ `npx prettier --write <file đã sửa>`. **Không** `npm run format`.
- **Commit:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By:`.
- **Migration:** hand-author SQL dưới `prisma/migrations/<timestamp>_<name>/migration.sql` rồi
  `npm run db:migrate:deploy` — `prisma migrate dev` không chạy được ở repo này.

## Quyết định của owner đã chốt (2026-08-05)

| #   | Câu hỏi     | Chốt                                                                               |
| --- | ----------- | ---------------------------------------------------------------------------------- |
| A   | Phạm vi     | Tab Tệp hiện **2 nhóm**: "Tệp của bài này" + "Tệp của khoá học"                    |
| B   | Đường serve | **Presigned, không public domain**                                                 |
| C   | Gate tier   | Key mới **`lesson_attachment_max_mb`** (không boolean gate — free vẫn upload được) |
| D   | Data model  | **Bảng riêng** (không dùng `MediaKind.DOCUMENT` / `MediaAsset`)                    |
| E   | Loại bài    | **Cả 6 loại**. Giáo viên tự chịu trách nhiệm nội dung; ta chỉ dựng khung           |

**Hệ quả bắt buộc của (D):** `usedBytesForOwner()` (`src/lib/media-storage.ts`) hiện **chỉ** cộng
`MediaAsset.sizeBytes`. Chọn bảng riêng ⇒ nếu không sửa hàm này thì tệp đính kèm **không tính vào
quota**, giáo viên free upload PDF vô hạn. Task 1 sửa việc đó — **không được bỏ**.

## File Structure

**Tạo mới**

| File                                                                | Trách nhiệm                                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `prisma/migrations/20260805120000_lesson_attachments/migration.sql` | Bảng `lesson_attachments` (thuần cộng thêm)                                  |
| `src/lib/attachment-mime.ts`                                        | Allowlist MIME + map đuôi file + `contentDispositionAttachment()` (RFC 5987) |
| `src/lib/attachment-mime.test.ts`                                   | Test cho trên                                                                |
| `src/utils/attachment-content.ts`                                   | Key builder R2 + presign PUT/GET (server-only)                               |
| `src/utils/attachment-content.test.ts`                              | Test cho trên                                                                |
| `src/lib/lesson-attachments.ts`                                     | Đọc attachment cho player + gate download (server-only)                      |
| `src/lib/lesson-attachments.test.ts`                                | Test cho trên                                                                |
| `src/app/api/courses/[id]/attachments/upload-url/route.ts`          | POST — presign PUT + kiểm cap/quota                                          |
| `src/app/api/courses/[id]/attachments/upload-url/route.test.ts`     | Test                                                                         |
| `src/app/api/courses/[id]/attachments/route.ts`                     | GET list + POST register                                                     |
| `src/app/api/courses/[id]/attachments/route.test.ts`                | Test                                                                         |
| `src/app/api/attachments/[id]/route.ts`                             | PATCH rename + DELETE                                                        |
| `src/app/api/attachments/[id]/route.test.ts`                        | Test                                                                         |
| `src/app/api/attachments/[id]/download/route.ts`                    | GET — gate + 302 tới presigned URL                                           |
| `src/app/api/attachments/[id]/download/route.test.ts`               | Test                                                                         |
| `src/app/teach/components/AttachmentManager.tsx`                    | UI quản lý tệp (dùng cho cả bài & khoá)                                      |
| `src/app/teach/components/AttachmentManager.test.tsx`               | Test                                                                         |
| `src/app/courses/components/AttachmentList.tsx`                     | UI danh sách tệp cho learner (2 nhóm)                                        |
| `src/app/courses/components/AttachmentList.test.tsx`                | Test                                                                         |
| `scripts/backfill-lesson-attachment-feature.ts`                     | Seed row DB cho key mới                                                      |

**Sửa**

| File                                            | Sửa gì                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                          | Model `LessonAttachment` + quan hệ ở `Course`/`Lesson`/`User`                                           |
| `src/lib/media-storage.ts`                      | `usedBytesForOwner` cộng thêm `lessonAttachment`                                                        |
| `src/configs/features.ts`                       | Thêm `lesson_attachment_max_mb`                                                                         |
| `prisma/seed-content/plans.ts`                  | `SEED_FEATURES` + 3 ô `SEED_MATRIX`                                                                     |
| `src/i18n/messages/vi.ts`, `en.ts`              | `features.names.*`, `courses.notes.*`, `courses.attachments.*`, `teach.attachments.*`, `errors.field.*` |
| `src/utils/get-course-player.ts`                | `PlayerLesson.attachments`, `CoursePlayerData.courseAttachments`, che khi module locked                 |
| `src/app/courses/[slug]/learn/page.tsx`         | Truyền `courseAttachments` xuống `LessonPane`                                                           |
| `src/app/courses/components/LessonPane.tsx`     | Truyền attachment vào `LessonSideRail`                                                                  |
| `src/app/courses/components/LessonSideRail.tsx` | Bật tab `files`, render `AttachmentList`                                                                |
| `src/app/teach/components/LessonEditor.tsx`     | Chèn `AttachmentManager` (mọi loại bài)                                                                 |
| `src/app/teach/components/CourseEditor.tsx`     | Nút toolbar + `ModernFormDrawer` chứa `AttachmentManager` cấp khoá                                      |
| `src/lib/course-backup-schema.ts`               | `attachments` ở lesson + `courseAttachments` ở gốc                                                      |
| `src/lib/course-backup-export.ts`               | Xuất attachment                                                                                         |
| `src/lib/course-backup-restore.ts`              | Khôi phục attachment                                                                                    |
| `docs/changelogs.html`                          | Entry D-329                                                                                             |

---

### Task 1: Bảng `LessonAttachment` + migration + sửa quota

**Files:**

- Modify: `prisma/schema.prisma` (thêm model; thêm quan hệ vào `Course` ~dòng 536, `Lesson` ~dòng 825, `User`)
- Create: `prisma/migrations/20260805120000_lesson_attachments/migration.sql`
- Modify: `src/lib/media-storage.ts:7-13`
- Test: `src/lib/media-storage.test.ts`

**Interfaces:**

- Produces: model Prisma `prisma.lessonAttachment` với các cột `id, courseId, lessonId, name,
fileName, r2Key, mime, sizeBytes, sortOrder, ownerId, uploadedById, createdAt, updatedAt`.
  `lessonId === null` ⇒ tệp cấp khoá học. `usedBytesForOwner(ownerId)` giữ nguyên signature
  `(ownerId: string) => Promise<number>` nhưng cộng cả attachment.

- [ ] **Step 1: Viết test đỏ cho quota**

Thêm vào `src/lib/media-storage.test.ts` (giữ nguyên mock `@/lib/prisma` sẵn có, bổ sung
`lessonAttachment.aggregate`):

```ts
it("cộng cả dung lượng tệp đính kèm vào tổng đã dùng", async () => {
  asMock(prisma.mediaAsset.aggregate).mockResolvedValue({ _sum: { sizeBytes: 100 } });
  asMock(prisma.lessonAttachment.aggregate).mockResolvedValue({ _sum: { sizeBytes: 40 } });
  await expect(usedBytesForOwner("owner-1")).resolves.toBe(140);
});

it("coi tổng attachment rỗng là 0 chứ không phải NaN", async () => {
  asMock(prisma.mediaAsset.aggregate).mockResolvedValue({ _sum: { sizeBytes: null } });
  asMock(prisma.lessonAttachment.aggregate).mockResolvedValue({ _sum: { sizeBytes: null } });
  await expect(usedBytesForOwner("owner-1")).resolves.toBe(0);
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/media-storage.test.ts`
Expected: FAIL — `prisma.lessonAttachment is undefined` / tổng trả 100 thay vì 140.

- [ ] **Step 3: Thêm model vào `prisma/schema.prisma`**

Chèn ngay sau model `Lesson` (sau dòng 833):

```prisma
// ── Tệp đính kèm bài học / khoá học (D-329) ──
// Giáo viên upload tài liệu (pdf/docx/pptx/xlsx/zip…) cho học sinh tải về, kiểu
// Moodle. Metadata ở đây, bits ở R2 — cùng khuôn DB-metadata/R2-bodies.
//
// PHẠM VI: `lessonId != null` ⇒ "Tệp của bài này"; `lessonId == null` ⇒ "Tệp của
// khoá học" (hiện ở MỌI bài). `courseId` LUÔN được set kể cả khi có lessonId, để
// route download kiểm quyền và truy vấn theo khoá không phải join qua module.
//
// CỐ Ý KHÔNG dùng MediaAsset (quyết định owner 2026-08-05): bảng riêng. Hệ quả —
// `usedBytesForOwner` (src/lib/media-storage.ts) PHẢI cộng cả bảng này, nếu không
// tệp đính kèm không tính vào quota storage_max_mb.
//
// KHÔNG serve qua public R2 domain: download đi qua presigned GET sau khi route
// đã kiểm quyền (xem src/app/api/attachments/[id]/download/route.ts).
model LessonAttachment {
  id       String  @id @default(cuid())
  courseId String
  course   Course  @relation(fields: [courseId], references: [id], onDelete: Cascade)
  lessonId String?
  lesson   Lesson? @relation(fields: [lessonId], references: [id], onDelete: Cascade)

  // Tên hiển thị — giáo viên sửa được, mặc định bằng tên file gốc.
  name String
  // Tên file gốc, dùng cho Content-Disposition khi tải về.
  fileName String
  // Object key trên R2. @unique chặn client register trùng một key hai lần.
  r2Key     String @unique
  mime      String
  sizeBytes Int
  sortOrder Int    @default(0)

  // Quota của ai: LUÔN là chủ khoá học (không phải người upload — co-teacher
  // upload thì vẫn ăn quota của owner). null = row mồ côi sau khi user bị xoá.
  ownerId      String?
  owner        User?   @relation("LessonAttachmentOwner", fields: [ownerId], references: [id], onDelete: SetNull)
  uploadedById String?
  uploadedBy   User?   @relation("LessonAttachmentUploader", fields: [uploadedById], references: [id], onDelete: SetNull)

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([lessonId])
  @@index([courseId, lessonId])
  @@index([ownerId])
  @@map("lesson_attachments")
  @@schema("littlehouse")
}
```

Thêm quan hệ vào `Course` (cạnh `mediaAssets MediaAsset[]`, ~dòng 536):

```prisma
  attachments    LessonAttachment[]
```

Thêm vào `Lesson` (cạnh `notes LessonNote[]`, ~dòng 825):

```prisma
  attachments         LessonAttachment[]
```

Thêm vào `User` (cạnh các quan hệ `MediaAsset`):

```prisma
  attachmentsOwned    LessonAttachment[] @relation("LessonAttachmentOwner")
  attachmentsUploaded LessonAttachment[] @relation("LessonAttachmentUploader")
```

- [ ] **Step 4: Hand-author migration**

Tạo `prisma/migrations/20260805120000_lesson_attachments/migration.sql`:

```sql
-- Tệp đính kèm bài học / khoá học (D-329).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm — 1 bảng mới, không đụng bảng nào đang có,
-- không cột NOT NULL nào thêm vào bảng cũ. Code đang chạy trên production không
-- biết bảng này vẫn hoạt động bình thường, nên áp trước hay sau deploy đều được.
--
-- Hand-authored vì `prisma migrate dev` không chạy được ở repo này (shadow DB
-- replay hỏng ở một migration cũ tham chiếu schema `auth` của Supabase).
--
-- KHÔNG có backfill: bảng mới, chưa có dữ liệu cũ nào cần đóng dấu.

-- CreateTable
CREATE TABLE "littlehouse"."lesson_attachments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "lessonId" TEXT,
    "name" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "r2Key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "ownerId" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lesson_attachments_r2Key_key" ON "littlehouse"."lesson_attachments"("r2Key");
CREATE INDEX "lesson_attachments_lessonId_idx" ON "littlehouse"."lesson_attachments"("lessonId");
CREATE INDEX "lesson_attachments_courseId_lessonId_idx" ON "littlehouse"."lesson_attachments"("courseId", "lessonId");
CREATE INDEX "lesson_attachments_ownerId_idx" ON "littlehouse"."lesson_attachments"("ownerId");

-- AddForeignKey
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

- [ ] **Step 5: Generate client + áp migration**

```bash
npm run db:generate
npm run db:migrate:deploy
```

Expected: migration mới được áp, không lỗi.

- [ ] **Step 6: Sửa `usedBytesForOwner`**

Trong `src/lib/media-storage.ts`, thay thân hàm:

```ts
/**
 * Tổng byte media của một owner. Cộng CẢ HAI nguồn:
 *   - MediaAsset (video/audio/ảnh)
 *   - LessonAttachment (tệp tài liệu, D-329) — bảng riêng theo quyết định owner,
 *     nên PHẢI cộng tay ở đây; bỏ quên thì tệp đính kèm không tính vào quota và
 *     một giáo viên free upload PDF không giới hạn.
 * Loại FAILED khỏi MediaAsset; attachment không có trạng thái (row chỉ được tạo
 * SAU khi object đã có thật trên R2 — xem route register).
 */
export async function usedBytesForOwner(ownerId: string): Promise<number> {
  const [assets, attachments] = await Promise.all([
    prisma.mediaAsset.aggregate({
      where: { ownerId, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    }),
    prisma.lessonAttachment.aggregate({
      where: { ownerId },
      _sum: { sizeBytes: true },
    }),
  ]);
  return (assets._sum.sizeBytes ?? 0) + (attachments._sum.sizeBytes ?? 0);
}
```

- [ ] **Step 7: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/media-storage.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 8: Commit**

```bash
npx prettier --write prisma/schema.prisma src/lib/media-storage.ts src/lib/media-storage.test.ts
git add prisma/schema.prisma prisma/migrations/20260805120000_lesson_attachments src/lib/media-storage.ts src/lib/media-storage.test.ts
git commit -m "feat(attachments): bang LessonAttachment + quota cong ca tep dinh kem (D-329)"
```

---

### Task 2: Feature key `lesson_attachment_max_mb`

**Files:**

- Modify: `src/configs/features.ts` (chèn sau `audio_upload_max_mb`, ~dòng 285)
- Modify: `prisma/seed-content/plans.ts` (`SEED_FEATURES` + 3 ô `SEED_MATRIX`)
- Modify: `src/i18n/messages/vi.ts:3157` vùng, `src/i18n/messages/en.ts:3156` vùng
- Create: `scripts/backfill-lesson-attachment-feature.ts`
- Test: `npm run test:features` (script `scripts/check-feature-sync.ts` — không cần file test mới)

**Interfaces:**

- Consumes: `FEATURE_REGISTRY`, `FeatureCategory` từ Task 0 (đã có sẵn trong repo).
- Produces: key `"lesson_attachment_max_mb"` dùng được với `getLimitForTier(tier,
"lesson_attachment_max_mb")` → số MB. free 10 / premium 50 / ultra 200.

- [ ] **Step 1: Thêm vào registry**

Trong `src/configs/features.ts`, chèn ngay sau block `audio_upload_max_mb` (sau dòng 285):

```ts
  // Dung lượng tối đa (MB) của MỘT tệp đính kèm bài học/khoá học (D-329).
  // free 10 / premium 50 / ultra 200. Resolve trên tier của course OWNER (một
  // co-teacher tier thấp hơn vẫn upload được theo hạn mức của chủ khoá).
  // CỐ Ý KHÔNG có boolean gate: đính kèm tài liệu là tính năng Moodle-parity —
  // chặn hẳn ở free làm sản phẩm trông tệ hơn Moodle ở đúng điểm khách so sánh.
  // Tổng dung lượng vẫn bị chặn bởi storage_max_mb.
  lesson_attachment_max_mb: {
    key: "lesson_attachment_max_mb",
    type: "number",
    default: 10,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
```

- [ ] **Step 2: Thêm vào seed**

Trong `prisma/seed-content/plans.ts`, thêm vào `SEED_FEATURES` (sau entry `audio_upload_max_mb`,
sau dòng 306):

```ts
  {
    key: "lesson_attachment_max_mb",
    name: "Dung lượng tối đa mỗi tệp đính kèm",
    category: "Soạn thảo",
    icon: "AttachFileOutlined",
    order: 29,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
```

Thêm ô vào cả 3 plan trong `SEED_MATRIX`:

```ts
// trong free:
    lesson_attachment_max_mb: { enabled: true, value: "10" },
// trong premium:
    lesson_attachment_max_mb: { enabled: true, value: "50" },
// trong ultra:
    lesson_attachment_max_mb: { enabled: true, value: "200" },
```

- [ ] **Step 3: Thêm nhãn i18n (bắt buộc cả vi và en)**

`src/i18n/messages/vi.ts` — trong khối `features.names`, cạnh `audio_upload_max_mb` (dòng 3157):

```ts
      lesson_attachment_max_mb: "Dung lượng tối đa mỗi tệp đính kèm",
```

`src/i18n/messages/en.ts` — cạnh dòng 3156:

```ts
      lesson_attachment_max_mb: "Max size per attached file",
```

- [ ] **Step 4: Chạy check đồng bộ, xác nhận XANH**

Run: `npm run test:features`
Expected: PASS — không báo "missing from SEED_FEATURES", không báo thiếu nhãn, không báo nhãn vi
trùng en.

- [ ] **Step 5: Viết script backfill row DB**

Tạo `scripts/backfill-lesson-attachment-feature.ts` — copy nguyên khuôn
`scripts/backfill-external-embed-feature.ts`, chỉ đổi `FEATURE_KEY` và docstring:

```ts
/**
 * D-329 — backfill hàng catalog cho `lesson_attachment_max_mb`.
 *
 * Thêm key vào `prisma/seed-content/plans.ts` KHÔNG tự tạo row trong DB, mà
 * `/admin/plans` chỉ vẽ những feature CÓ row DB (`PlansManager.tsx` lọc bỏ entry
 * registry chưa seed). Chưa chạy script này thì key không hiện ở màn admin và
 * không sửa tay được; mọi tier fail-closed về default 10 MB của registry.
 *
 * CỐ Ý KHÔNG dùng `npm run db:seed`: seed.ts upsert TOÀN BỘ ma trận với
 * `update: data`, mà production đã lệch seed ở nhiều ô được tune có chủ đích
 * (device_limit, max_private_courses, co_teachers…). Re-seed sẽ âm thầm revert
 * chúng. Script này chạm đúng MỘT key.
 *
 * Idempotent — chạy lại được.
 *
 *   npx tsx scripts/backfill-lesson-attachment-feature.ts
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

config({ path: ".env.local" });
config();

const FEATURE_KEY = "lesson_attachment_max_mb";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const def = SEED_FEATURES.find((f) => f.key === FEATURE_KEY);
  if (!def) throw new Error(`${FEATURE_KEY} missing from SEED_FEATURES`);

  const data = {
    name: def.name,
    category: def.category,
    icon: def.icon,
    order: def.order,
    valueType: def.valueType,
    enumOptions: [...def.enumOptions],
    unit: def.unit ?? null,
  };
  const feature = await prisma.feature.upsert({
    where: { key: FEATURE_KEY },
    create: { key: FEATURE_KEY, ...data },
    update: data,
  });
  console.log(`✓ Feature ${FEATURE_KEY} (${feature.id})`);

  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  for (const plan of plans) {
    const cell = SEED_MATRIX[plan.key]?.[FEATURE_KEY];
    if (!cell) {
      console.log(`  (bỏ qua plan "${plan.key}" — không có cell trong SEED_MATRIX)`);
      continue;
    }
    const cellData = { enabled: cell.enabled, value: cell.value ?? null };
    await prisma.planFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: feature.id } },
      create: { planId: plan.id, featureId: feature.id, ...cellData },
      update: cellData,
    });
    console.log(`  ✓ ${plan.key}: enabled=${cellData.enabled} value=${cellData.value}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 6: Chạy backfill trên DB thật**

Run: `npx tsx scripts/backfill-lesson-attachment-feature.ts`
Expected: in `✓ Feature lesson_attachment_max_mb (...)` + 3 dòng `✓ free/premium/ultra`.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts scripts/backfill-lesson-attachment-feature.ts
git add src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts scripts/backfill-lesson-attachment-feature.ts
git commit -m "feat(attachments): key lesson_attachment_max_mb + seed + backfill (D-329)"
```

---

### Task 3: Allowlist MIME + `Content-Disposition` an toàn

**Files:**

- Create: `src/lib/attachment-mime.ts`
- Test: `src/lib/attachment-mime.test.ts`

**Interfaces:**

- Produces:
  - `ATTACHMENT_MIME: Record<string, string>` — MIME → đuôi file chuẩn.
  - `isAllowedAttachment(mime: string, fileName: string): boolean` — khớp **cả** MIME **và** đuôi.
  - `attachmentExt(mime: string): string | null`
  - `contentDispositionAttachment(fileName: string): string` — header value an toàn, RFC 5987.

**Vì sao có task riêng:** `file.type` do client gửi lên, không tin được — phải khớp cả đuôi. Và
tên tệp tiếng Việt ("bài giảng.pdf") **không hợp lệ** trong `filename="…"` (header chỉ nhận
ASCII); code hiện tại ở `src/utils/submission-content.ts` nội suy thô nên vừa hỏng với dấu tiếng
Việt vừa vỡ header khi tên chứa `"`. Bảng này làm đúng bằng `filename*=UTF-8''<percent-encoded>`.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/attachment-mime.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  isAllowedAttachment,
  attachmentExt,
  contentDispositionAttachment,
} from "./attachment-mime";

describe("isAllowedAttachment", () => {
  it("nhận tài liệu văn phòng thông dụng", () => {
    expect(isAllowedAttachment("application/pdf", "syllabus.pdf")).toBe(true);
    expect(
      isAllowedAttachment(
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "slide.pptx",
      ),
    ).toBe(true);
    expect(isAllowedAttachment("application/zip", "bai-tap.zip")).toBe(true);
  });

  it("từ chối HTML và SVG — hai kênh XSS", () => {
    expect(isAllowedAttachment("text/html", "x.html")).toBe(false);
    expect(isAllowedAttachment("image/svg+xml", "x.svg")).toBe(false);
  });

  it("từ chối khi MIME hợp lệ nhưng đuôi không khớp (client khai gian)", () => {
    expect(isAllowedAttachment("application/pdf", "malware.exe")).toBe(false);
  });

  it("không phân biệt hoa thường ở MIME và đuôi", () => {
    expect(isAllowedAttachment("APPLICATION/PDF", "Syllabus.PDF")).toBe(true);
  });

  it("từ chối tên file không có đuôi", () => {
    expect(isAllowedAttachment("application/pdf", "syllabus")).toBe(false);
  });
});

describe("attachmentExt", () => {
  it("trả đuôi chuẩn cho một MIME được phép", () => {
    expect(attachmentExt("application/pdf")).toBe("pdf");
  });
  it("trả null cho MIME không được phép", () => {
    expect(attachmentExt("text/html")).toBeNull();
  });
});

describe("contentDispositionAttachment", () => {
  it("luôn là attachment, không bao giờ inline", () => {
    expect(contentDispositionAttachment("a.pdf")).toContain("attachment");
    expect(contentDispositionAttachment("a.pdf")).not.toContain("inline");
  });

  it("mã hoá tên tiếng Việt bằng filename*=UTF-8'' thay vì nhét thô vào header", () => {
    const v = contentDispositionAttachment("bài giảng.pdf");
    expect(v).toContain("filename*=UTF-8''");
    expect(v).toContain("b%C3%A0i%20gi%E1%BA%A3ng.pdf");
    // Phần ASCII fallback không được chứa ký tự ngoài ASCII.
    expect(/[^\x20-\x7e]/.test(v)).toBe(false);
  });

  it("không để dấu ngoặc kép trong tên làm vỡ header", () => {
    const v = contentDispositionAttachment('he"llo.pdf');
    expect(v).not.toContain('"he"llo.pdf"');
    expect(v).toContain("filename*=UTF-8''");
  });

  it("thay tên rỗng bằng một tên mặc định", () => {
    expect(contentDispositionAttachment("")).toContain('filename="file"');
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/attachment-mime.test.ts`
Expected: FAIL — `Cannot find module './attachment-mime'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/lib/attachment-mime.ts`:

```ts
/**
 * Allowlist tệp đính kèm bài học (D-329) + header Content-Disposition an toàn.
 *
 * Vì sao khớp CẢ MIME lẫn đuôi file: `File.type` do trình duyệt/client gửi lên,
 * hoàn toàn giả được. Một request khai `application/pdf` cho `payload.exe` sẽ
 * qua nếu chỉ kiểm MIME.
 *
 * CỐ Ý KHÔNG có `text/html` và `image/svg+xml`: cả hai chạy script khi được serve
 * inline. Tệp đính kèm luôn phát ra với `attachment` disposition nên rủi ro đã
 * thấp, nhưng giữ chúng ngoài allowlist là lớp phòng thủ thứ hai.
 *
 * CỐ Ý KHÔNG dùng lại hằng ALLOWED_MIME trong
 * src/app/api/lessons/[id]/submissions/upload/route.ts: đó là allowlist của bài
 * NỘP (học sinh), có vòng đời và rủi ro khác. Gộp hai cái lại là thay đổi hành vi
 * đường submission — ngoài phạm vi lần này. Xem "Nợ kỹ thuật" ở cuối plan.
 */

/** MIME được phép → đuôi file chuẩn. */
export const ATTACHMENT_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Đuôi khác cũng chấp nhận cho cùng một MIME (Word/Excel cũ, jpeg). */
const EXTRA_EXT: Record<string, string[]> = {
  "image/jpeg": ["jpeg"],
  "application/zip": [],
};

/** Đuôi chuẩn của một MIME được phép; null nếu MIME không nằm trong allowlist. */
export function attachmentExt(mime: string): string | null {
  return ATTACHMENT_MIME[mime.trim().toLowerCase()] ?? null;
}

/** Đuôi file (không có dấu chấm), lowercase; null nếu tên không có đuôi. */
function extOf(fileName: string): string | null {
  const idx = fileName.lastIndexOf(".");
  if (idx <= 0 || idx === fileName.length - 1) return null;
  return fileName.slice(idx + 1).toLowerCase();
}

/** true khi MIME nằm trong allowlist VÀ đuôi file khớp với MIME đó. */
export function isAllowedAttachment(mime: string, fileName: string): boolean {
  const canonical = attachmentExt(mime);
  if (!canonical) return false;
  const actual = extOf(fileName);
  if (!actual) return false;
  const key = mime.trim().toLowerCase();
  return actual === canonical || (EXTRA_EXT[key]?.includes(actual) ?? false);
}

/**
 * Giá trị header `Content-Disposition` buộc tải về.
 *
 * Hai tham số theo RFC 6266/5987: `filename=` ASCII cho client cũ, và
 * `filename*=UTF-8''…` percent-encoded cho tên có dấu. Tên tiếng Việt nhét thô
 * vào `filename="…"` là header không hợp lệ (chỉ nhận ASCII), và một dấu `"`
 * trong tên sẽ đóng chuỗi sớm làm vỡ cả header.
 */
export function contentDispositionAttachment(fileName: string): string {
  const raw = fileName.trim() || "file";
  // Fallback ASCII: bỏ mọi ký tự ngoài ASCII in được, và mọi ký tự có ý nghĩa
  // cú pháp trong header (dấu ngoặc kép, backslash, dấu chấm phẩy).
  const ascii = raw.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_") || "file";
  const encoded = encodeURIComponent(raw);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/attachment-mime.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/attachment-mime.ts src/lib/attachment-mime.test.ts
git add src/lib/attachment-mime.ts src/lib/attachment-mime.test.ts
git commit -m "feat(attachments): allowlist MIME + Content-Disposition RFC 5987 (D-329)"
```

---

### Task 4: Key builder R2 + presign PUT/GET

**Files:**

- Create: `src/utils/attachment-content.ts`
- Test: `src/utils/attachment-content.test.ts`

**Interfaces:**

- Consumes: `getR2Client`, `getR2Bucket`, `objectExists`, `deleteObject`, `buildObjectKey` từ
  `src/utils/cloudflare-bucket.ts` (đã có); `contentDispositionAttachment` từ Task 3.
- Produces:
  - `buildAttachmentKey(opts: { courseId: string; ext: string }): string`
  - `presignAttachmentPut(key: string, contentType: string): Promise<string>` (10 phút)
  - `presignAttachmentGet(key: string, fileName: string): Promise<string>` (5 phút)
  - `attachmentObjectExists(key: string): Promise<boolean>`
  - `deleteAttachmentObject(key: string): Promise<void>`

- [ ] **Step 1: Viết test đỏ**

Tạo `src/utils/attachment-content.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./cloudflare-bucket", () => ({
  getR2Client: vi.fn(() => ({})),
  getR2Bucket: vi.fn(() => "bucket"),
  buildObjectKey: (folder: string, name: string) => `${folder}/${name}`,
  objectExists: vi.fn(async () => true),
  deleteObject: vi.fn(async () => undefined),
}));
const getSignedUrl = vi.fn(async () => "https://signed.example/x");
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

import {
  buildAttachmentKey,
  presignAttachmentPut,
  presignAttachmentGet,
} from "./attachment-content";

beforeEach(() => vi.clearAllMocks());

describe("buildAttachmentKey", () => {
  it("đặt tệp dưới prefix riêng theo khoá học", () => {
    const key = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(key.startsWith("courses/c1/attachments/")).toBe(true);
    expect(key.endsWith(".pdf")).toBe(true);
  });

  it("sinh key khác nhau mỗi lần gọi (không đoán được, không ghi đè nhau)", () => {
    const a = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    const b = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(a).not.toBe(b);
  });

  it("KHÔNG nhúng tên file do người dùng đặt vào key", () => {
    const key = buildAttachmentKey({ courseId: "c1", ext: "pdf" });
    expect(key).not.toContain(" ");
    expect(key).not.toContain("..");
  });
});

describe("presign", () => {
  it("PUT hết hạn sau 10 phút", async () => {
    await presignAttachmentPut("k", "application/pdf");
    expect(getSignedUrl.mock.calls[0][2]).toEqual({ expiresIn: 600 });
  });

  it("GET hết hạn sau 5 phút và buộc tải về", async () => {
    await presignAttachmentGet("k", "bài giảng.pdf");
    expect(getSignedUrl.mock.calls[0][2]).toEqual({ expiresIn: 300 });
    const cmd = getSignedUrl.mock.calls[0][1] as { input: Record<string, string> };
    expect(cmd.input.ResponseContentDisposition).toContain("attachment");
    expect(cmd.input.ResponseContentDisposition).toContain("filename*=UTF-8''");
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/utils/attachment-content.test.ts`
Expected: FAIL — `Cannot find module './attachment-content'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/utils/attachment-content.ts`:

```ts
import "server-only";
import { randomUUID } from "crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { contentDispositionAttachment } from "@/lib/attachment-mime";
import {
  buildObjectKey,
  deleteObject,
  getR2Bucket,
  getR2Client,
  objectExists,
} from "./cloudflare-bucket";

/**
 * Truy cập R2 cho tệp đính kèm bài học/khoá học (D-329).
 *
 * Object nằm ở `courses/<courseId>/attachments/<uuid>.<ext>`. Tên file do giáo
 * viên đặt KHÔNG vào key — nó được lưu ở cột `fileName` trong DB và chỉ xuất
 * hiện lại ở header Content-Disposition lúc tải về. Như vậy key luôn phẳng, an
 * toàn, không có path traversal và không đụng giới hạn ký tự của S3.
 *
 * KHÔNG có hàm publicUrlFor tương ứng — CỐ Ý. Tệp đính kèm không bao giờ được
 * serve qua public R2 domain; mọi lượt tải đều qua presigned GET ngắn hạn do
 * route download phát ra sau khi đã kiểm quyền.
 */

/** Object key không đoán được cho một tệp đính kèm của khoá học. */
export function buildAttachmentKey(opts: { courseId: string; ext: string }): string {
  const id = randomUUID().replace(/-/g, "");
  return buildObjectKey(`courses/${opts.courseId}/attachments`, `${id}.${opts.ext}`);
}

/** Presigned PUT cho upload trực tiếp client→R2 (10 phút). */
export function presignAttachmentPut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );
}

/**
 * Presigned GET buộc tải về (5 phút).
 *
 * Vòng đời ngắn có chủ đích: URL này là "phiếu" duy nhất bỏ qua kiểm quyền, nên
 * nó chỉ nên sống đủ để trình duyệt bắt đầu tải. Route download 302 sang đây
 * ngay, nên người dùng không bao giờ thấy nó hết hạn.
 */
export function presignAttachmentGet(key: string, fileName: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      ResponseContentDisposition: contentDispositionAttachment(fileName),
    }),
    { expiresIn: 300 },
  );
}

/** Object đã thực sự nằm trên R2 chưa (dùng trước khi tạo row DB). */
export function attachmentObjectExists(key: string): Promise<boolean> {
  return objectExists(key);
}

/** Xoá bits trên R2. Idempotent. */
export function deleteAttachmentObject(key: string): Promise<void> {
  return deleteObject(key);
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/utils/attachment-content.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/utils/attachment-content.ts src/utils/attachment-content.test.ts
git add src/utils/attachment-content.ts src/utils/attachment-content.test.ts
git commit -m "feat(attachments): key builder R2 + presign PUT/GET (D-329)"
```

---

### Task 5: Route presign upload — `POST /api/courses/[id]/attachments/upload-url`

**Files:**

- Create: `src/app/api/courses/[id]/attachments/upload-url/route.ts`
- Test: `src/app/api/courses/[id]/attachments/upload-url/route.test.ts`

**Interfaces:**

- Consumes: `requirePermission` (`@/lib/auth`), `getLimitForTier` (`@/lib/entitlements`),
  `effectiveTier` (`@/lib/subscription-core`), `assertStorageWithin` (`@/lib/media-storage`),
  `isAllowedAttachment`/`attachmentExt` (Task 3), `buildAttachmentKey`/`presignAttachmentPut`
  (Task 4).
- Produces: body `{ fileName, contentType, size, lessonId? }` → `jsonOk({ uploadUrl, key })`.
  **Không** tạo row DB (Task 6 làm sau khi PUT xong).

**Vì sao không tạo row ở đây:** `MediaAsset` tạo row `UPLOADING` trước rồi không có ping hoàn tất
(`audio-upload-url/route.ts:80-81` tự nhận là chấp nhận được). Làm vậy với attachment sẽ để lại row
mồ côi ăn quota khi upload thất bại giữa đường. Ở đây tách hẳn: presign không ghi gì, register
(Task 6) mới ghi và chỉ ghi khi object đã có thật.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/courses/[id]/attachments/upload-url/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { course: { findUnique: vi.fn() }, lesson: { findUnique: vi.fn() } },
}));
vi.mock("@/lib/media-storage", () => ({ assertStorageWithin: vi.fn() }));
vi.mock("@/utils/attachment-content", () => ({
  buildAttachmentKey: () => "courses/c1/attachments/abc.pdf",
  presignAttachmentPut: vi.fn(async () => "https://r2.example/PUT"),
}));

import { POST } from "./route";
import { requirePermission } from "@/lib/auth";
import { getLimitForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { assertStorageWithin } from "@/lib/media-storage";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "c1" }) };
const req = (body: unknown) =>
  new Request("http://x/api/courses/c1/attachments/upload-url", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;
const ok = { fileName: "syllabus.pdf", contentType: "application/pdf", size: 1024 };

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({
    user: { id: "owner-1", role: "teacher", tier: "free" },
  });
  asMock(prisma.course.findUnique).mockResolvedValue({
    ownerId: "owner-1",
    owner: { tier: "free", tierExpiresAt: null },
  });
  asMock(getLimitForTier).mockResolvedValue(10);
});

describe("POST /api/courses/[id]/attachments/upload-url", () => {
  it("chủ khoá presign được", async () => {
    const res = await POST(req(ok), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.uploadUrl).toBe("https://r2.example/PUT");
    expect(json.data.key).toBe("courses/c1/attachments/abc.pdf");
  });

  it("co-teacher ACCEPTED presign được, và dùng hạn mức của OWNER chứ không của mình", async () => {
    asMock(requirePermission).mockResolvedValue({
      user: { id: "co-1", role: "teacher", tier: "free" },
    });
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "owner-1",
      owner: { tier: "ultra", tierExpiresAt: null },
    });
    asMock(getLimitForTier).mockResolvedValue(200);
    const res = await POST(req({ ...ok, size: 150 * 1024 * 1024 }), params);
    expect(res.status).toBe(200);
    expect(asMock(getLimitForTier).mock.calls[0][0]).toBe("ultra");
  });

  it("từ chối 413 khi vượt hạn mức mỗi tệp", async () => {
    const res = await POST(req({ ...ok, size: 11 * 1024 * 1024 }), params);
    expect(res.status).toBe(413);
  });

  it("từ chối 400 khi MIME không được phép", async () => {
    const res = await POST(req({ ...ok, contentType: "text/html", fileName: "x.html" }), params);
    expect(res.status).toBe(400);
  });

  it("từ chối 400 khi đuôi file không khớp MIME", async () => {
    const res = await POST(req({ ...ok, fileName: "payload.exe" }), params);
    expect(res.status).toBe(400);
  });

  it("admin bỏ qua hạn mức tệp và quota", async () => {
    asMock(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", tier: "free" },
    });
    const res = await POST(req({ ...ok, size: 999 * 1024 * 1024 }), params);
    expect(res.status).toBe(200);
    expect(assertStorageWithin).not.toHaveBeenCalled();
  });

  it("kiểm quota tổng trên OWNER, không phải người upload", async () => {
    asMock(requirePermission).mockResolvedValue({
      user: { id: "co-1", role: "teacher", tier: "free" },
    });
    await POST(req(ok), params);
    expect(assertStorageWithin).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: "owner-1", addBytes: 1024 }),
    );
  });

  it("404 khi khoá học không tồn tại", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue(null);
    const res = await POST(req(ok), params);
    expect(res.status).toBe(404);
  });

  it("từ chối 400 khi lessonId không thuộc khoá này", async () => {
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "OTHER" } });
    const res = await POST(req({ ...ok, lessonId: "l9" }), params);
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/upload-url/route.test.ts"`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/app/api/courses/[id]/attachments/upload-url/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { attachmentExt, isAllowedAttachment } from "@/lib/attachment-mime";
import { getLimitForTier } from "@/lib/entitlements";
import { assertStorageWithin } from "@/lib/media-storage";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { buildAttachmentKey, presignAttachmentPut } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  /** null/absent = tệp cấp khoá học. */
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── POST /api/courses/[id]/attachments/upload-url ────────────────────────────
// Presign một PUT trực tiếp client→R2 cho tệp đính kèm (D-329). CỐ Ý không tạo
// row DB ở đây: row chỉ sinh ra ở POST /attachments sau khi object đã có thật
// trên R2, nên một upload dở dang không để lại gì ăn quota.
//
// Hạn mức mỗi tệp (lesson_attachment_max_mb) và quota tổng (storage_max_mb) đều
// resolve trên tier của course OWNER — co-teacher upload theo hạn mức của chủ
// khoá, không theo tier của chính mình (D-219). Admin bỏ qua cả hai.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    // requirePermission tự chặn student (không có quyền create) và người không
    // phải owner/co-teacher của khoá này.
    const { user } = await requirePermission(req, "create", "lesson", { courseId });

    const { fileName, contentType, size, lessonId } = bodySchema.parse(await req.json());

    if (!isAllowedAttachment(contentType, fileName)) {
      return jsonError(400, "errors.field.attachmentTypeNotAllowed", { field: "file" });
    }
    const ext = attachmentExt(contentType);
    // isAllowedAttachment đã bảo đảm có ext; nhánh này không tới được qua HTTP.
    /* v8 ignore next */
    if (!ext) return jsonError(400, "errors.field.attachmentTypeNotAllowed", { field: "file" });

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });
    if (!course) return jsonError(404, "Course not found");

    // Tệp gắn vào bài học phải là bài THUỘC khoá này — nếu không, một giáo viên
    // có quyền trên khoá A có thể nhét tệp vào bài của khoá B.
    if (lessonId) {
      const lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        select: { module: { select: { courseId: true } } },
      });
      if (lesson?.module.courseId !== courseId) {
        return jsonError(400, "errors.validation", { field: "file" });
      }
    }

    if (user!.role !== "admin") {
      const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      const capMb = await getLimitForTier(ownerTier, "lesson_attachment_max_mb");
      if (size > capMb * 1024 * 1024) {
        return jsonError(413, "errors.field.attachmentTooLarge", { field: "file" });
      }
      await assertStorageWithin({
        ownerId: course.ownerId!,
        ownerTier,
        addBytes: size,
      });
    }

    const key = buildAttachmentKey({ courseId, ext });
    const uploadUrl = await presignAttachmentPut(key, contentType);
    return jsonOk({ uploadUrl, key });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/attachments/upload-url");
  }
}
```

> **Kiểm tra trước khi code:** đọc `src/lib/api-helpers.ts` để xác nhận `jsonError` nhận tham số
> thứ ba `{ field }`. Nếu chữ ký khác, chỉnh lời gọi cho khớp — **không** đổi `api-helpers.ts`, và
> giữ nguyên nguyên tắc "server trả key i18n, không trả câu tiếng Anh".

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/upload-url/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/upload-url/route.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts"
git add "src/app/api/courses/[id]/attachments/upload-url"
git commit -m "feat(attachments): route presign upload theo tier owner (D-329)"
```

---

### Task 6: Route list + register — `GET/POST /api/courses/[id]/attachments`

**Files:**

- Create: `src/app/api/courses/[id]/attachments/route.ts`
- Test: `src/app/api/courses/[id]/attachments/route.test.ts`

**Interfaces:**

- Consumes: `requirePermission`, `getCourseViewAccess` (`@/lib/course-access`),
  `attachmentObjectExists`/`deleteAttachmentObject` (Task 4), `isAllowedAttachment` (Task 3).
- Produces:
  - `GET ?lessonId=<id|course>` → `jsonOk({ attachments: AttachmentDto[] })`.
  - `POST { key, fileName, name, mime, sizeBytes, lessonId? }` → `jsonOk({ attachment })`.
  - `AttachmentDto = { id, name, fileName, mime, sizeBytes, lessonId, sortOrder, createdAt }` —
    **không bao giờ** chứa `r2Key` (đó là handle nội bộ, lộ ra là mời gọi đoán key).

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/courses/[id]/attachments/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findUnique: vi.fn() },
    lesson: { findUnique: vi.fn() },
    lessonAttachment: { findMany: vi.fn(), create: vi.fn(), aggregate: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  attachmentObjectExists: vi.fn(async () => true),
  deleteAttachmentObject: vi.fn(async () => undefined),
}));

import { GET, POST } from "./route";
import { requirePermission, getCurrentUser } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { attachmentObjectExists } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "c1" }) };
const ROW = {
  id: "a1",
  name: "Syllabus",
  fileName: "syllabus.pdf",
  mime: "application/pdf",
  sizeBytes: 1024,
  lessonId: null,
  sortOrder: 0,
  createdAt: new Date("2026-08-05"),
  r2Key: "courses/c1/attachments/abc.pdf",
};

beforeEach(() => {
  vi.clearAllMocks();
  asMock(getCurrentUser).mockResolvedValue({ id: "s1", role: "student", email: "s@x" });
  asMock(getCourseViewAccess).mockResolvedValue({
    isOwnerOrAdmin: false,
    canViewContent: true,
    ownerId: "owner-1",
  });
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue([ROW]);
  asMock(requirePermission).mockResolvedValue({
    user: { id: "owner-1", role: "teacher", tier: "free" },
  });
  asMock(prisma.course.findUnique).mockResolvedValue({ ownerId: "owner-1" });
  asMock(prisma.lessonAttachment.create).mockResolvedValue({ ...ROW, id: "a2" });
});

describe("GET /api/courses/[id]/attachments", () => {
  it("học sinh có quyền xem nội dung thì lấy được danh sách", async () => {
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    expect(res.status).toBe(200);
  });

  it("KHÔNG bao giờ trả r2Key ra client", async () => {
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    expect(JSON.stringify(json)).not.toContain("courses/c1/attachments/abc.pdf");
    expect(json.data.attachments[0].r2Key).toBeUndefined();
  });

  it("403 khi người xem không có quyền xem nội dung", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: false,
      ownerId: "owner-1",
    });
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    expect(res.status).toBe(403);
  });

  it("404 khi khoá không tồn tại", async () => {
    asMock(getCourseViewAccess).mockResolvedValue(null);
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    expect(res.status).toBe(404);
  });
});

describe("POST /api/courses/[id]/attachments", () => {
  const body = {
    key: "courses/c1/attachments/abc.pdf",
    fileName: "syllabus.pdf",
    name: "Syllabus",
    mime: "application/pdf",
    sizeBytes: 1024,
  };
  const req = (b: unknown) =>
    new Request("http://x/api/courses/c1/attachments", {
      method: "POST",
      body: JSON.stringify(b),
    }) as never;

  it("tạo row sau khi xác nhận object có trên R2", async () => {
    const res = await POST(req(body), params);
    expect(res.status).toBe(200);
    expect(attachmentObjectExists).toHaveBeenCalledWith(body.key);
  });

  it("từ chối 400 khi object CHƯA có trên R2 (không tạo row mồ côi)", async () => {
    asMock(attachmentObjectExists).mockResolvedValue(false);
    const res = await POST(req(body), params);
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
  });

  it("từ chối key không nằm trong prefix của khoá này", async () => {
    const res = await POST(req({ ...body, key: "courses/OTHER/attachments/x.pdf" }), params);
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
  });

  it("từ chối MIME ngoài allowlist kể cả khi object đã tồn tại", async () => {
    const res = await POST(req({ ...body, mime: "text/html", fileName: "x.html" }), params);
    expect(res.status).toBe(400);
  });

  it("ownerId luôn là chủ khoá, không phải co-teacher đang upload", async () => {
    asMock(requirePermission).mockResolvedValue({
      user: { id: "co-1", role: "teacher", tier: "free" },
    });
    await POST(req(body), params);
    expect(asMock(prisma.lessonAttachment.create).mock.calls[0][0].data).toMatchObject({
      ownerId: "owner-1",
      uploadedById: "co-1",
    });
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/app/api/courses/[id]/attachments/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getCurrentUser, requirePermission } from "@/lib/auth";
import { isAllowedAttachment } from "@/lib/attachment-mime";
import { getCourseViewAccess } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { attachmentObjectExists } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Hình dạng gửi ra client. KHÔNG có r2Key — handle nội bộ, không lộ. */
const DTO_SELECT = {
  id: true,
  name: true,
  fileName: true,
  mime: true,
  sizeBytes: true,
  lessonId: true,
  sortOrder: true,
  createdAt: true,
} as const;

const registerSchema = z.object({
  key: z.string().trim().min(1).max(600),
  fileName: z.string().trim().min(1).max(300),
  name: z.string().trim().min(1).max(300),
  mime: z.string().trim().min(1),
  sizeBytes: z.number().int().positive(),
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── GET /api/courses/[id]/attachments ───────────────────────────────────────
// Danh sách tệp của khoá. `?lessonId=<id>` giới hạn về đúng bài đó; không truyền
// thì trả CẢ tệp cấp khoá lẫn tệp mọi bài (dùng cho màn quản lý của giáo viên).
//
// CỐ Ý dùng canViewContent (không phải canView): tệp đính kèm là NỘI DUNG bài
// học, nên với khoá PRIVATE chỉ được mời là chưa đủ — phải đã ghi danh (§1.4).
// Route này KHÔNG xét module lock: nó phục vụ màn quản lý và tab Tệp, còn việc
// che tệp của module đang khoá do get-course-player làm, và mọi lượt tải thật
// đều đi qua route download vốn tự kiểm lock.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await getCurrentUser();
    const access = await getCourseViewAccess(courseId, user);
    if (!access) return jsonError(404, "Course not found");
    if (!access.canViewContent) return jsonError(403, "You do not have access to this course");

    const url = new URL(req.url);
    // getAll().at(-1): `searchParams.get()` lấy giá trị ĐẦU còn nơi khác trong
    // repo lấy giá trị CUỐI — chốt về "cuối" cho nhất quán.
    const lessonId = url.searchParams.getAll("lessonId").at(-1);

    const attachments = await prisma.lessonAttachment.findMany({
      where: {
        courseId,
        ...(lessonId === undefined
          ? {}
          : lessonId === "course"
            ? { lessonId: null }
            : { lessonId }),
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: DTO_SELECT,
    });
    return jsonOk({ attachments });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/attachments");
  }
}

// ─── POST /api/courses/[id]/attachments ──────────────────────────────────────
// Ghi nhận một tệp SAU KHI client đã PUT xong lên R2. Hai lớp chống giả mạo:
//   1. `key` phải nằm trong prefix `courses/<courseId>/attachments/` — chặn một
//      giáo viên trỏ row của khoá mình sang object của khoá khác.
//   2. object phải TỒN TẠI thật trên R2 — chặn việc đăng ký một row (ăn quota,
//      hiện trong danh sách) cho tệp chưa bao giờ được upload.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user } = await requirePermission(req, "create", "lesson", { courseId });
    const body = registerSchema.parse(await req.json());

    const prefix = `courses/${courseId}/attachments/`;
    if (!body.key.startsWith(prefix) || body.key.includes("..")) {
      return jsonError(400, "errors.validation", { field: "file" });
    }
    if (!isAllowedAttachment(body.mime, body.fileName)) {
      return jsonError(400, "errors.field.attachmentTypeNotAllowed", { field: "file" });
    }
    if (body.lessonId) {
      const lesson = await prisma.lesson.findUnique({
        where: { id: body.lessonId },
        select: { module: { select: { courseId: true } } },
      });
      if (lesson?.module.courseId !== courseId) {
        return jsonError(400, "errors.validation", { field: "file" });
      }
    }
    if (!(await attachmentObjectExists(body.key))) {
      return jsonError(400, "errors.field.attachmentUploadIncomplete", { field: "file" });
    }

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const attachment = await prisma.lessonAttachment.create({
      data: {
        courseId,
        lessonId: body.lessonId ?? null,
        name: body.name,
        fileName: body.fileName,
        r2Key: body.key,
        mime: body.mime,
        sizeBytes: body.sizeBytes,
        // Quota theo CHỦ KHOÁ, không theo người bấm upload (co-teacher).
        ownerId: course.ownerId,
        uploadedById: user!.id,
      },
      select: DTO_SELECT,
    });
    return jsonOk({ attachment });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/attachments");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts"
git add "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts"
git commit -m "feat(attachments): route list + register sau khi xac nhan object tren R2 (D-329)"
```

---

### Task 7: Route rename + delete — `PATCH/DELETE /api/attachments/[id]`

**Files:**

- Create: `src/app/api/attachments/[id]/route.ts`
- Test: `src/app/api/attachments/[id]/route.test.ts`

**Interfaces:**

- Produces: `PATCH { name }` → `jsonOk({ attachment })`; `DELETE` → `jsonOk({ deleted: true })`
  và xoá bits trên R2 trước khi xoá row.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/attachments/[id]/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lessonAttachment: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  deleteAttachmentObject: vi.fn(async () => undefined),
}));

import { PATCH, DELETE } from "./route";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "a1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({
    user: { id: "owner-1", role: "teacher", tier: "free" },
  });
  asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
    id: "a1",
    courseId: "c1",
    r2Key: "courses/c1/attachments/abc.pdf",
  });
  asMock(prisma.lessonAttachment.update).mockResolvedValue({ id: "a1", name: "Mới" });
});

describe("PATCH /api/attachments/[id]", () => {
  const req = (b: unknown) =>
    new Request("http://x/api/attachments/a1", {
      method: "PATCH",
      body: JSON.stringify(b),
    }) as never;

  it("đổi tên hiển thị được", async () => {
    const res = await PATCH(req({ name: "Mới" }), params);
    expect(res.status).toBe(200);
  });

  it("404 khi tệp không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue(null);
    const res = await PATCH(req({ name: "Mới" }), params);
    expect(res.status).toBe(404);
  });

  it("kiểm quyền theo courseId của chính tệp đó", async () => {
    await PATCH(req({ name: "Mới" }), params);
    expect(asMock(requirePermission).mock.calls[0][3]).toEqual({ courseId: "c1" });
  });

  it("từ chối tên rỗng ở tầng field", async () => {
    const res = await PATCH(req({ name: "   " }), params);
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/attachments/[id]", () => {
  const req = () => new Request("http://x/api/attachments/a1", { method: "DELETE" }) as never;

  it("xoá bits trên R2 rồi mới xoá row", async () => {
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(deleteAttachmentObject).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
    expect(prisma.lessonAttachment.delete).toHaveBeenCalled();
  });

  it("vẫn xoá row khi R2 báo lỗi — không để row treo vĩnh viễn", async () => {
    asMock(deleteAttachmentObject).mockRejectedValue(new Error("R2 down"));
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(prisma.lessonAttachment.delete).toHaveBeenCalled();
  });

  it("404 khi tệp không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue(null);
    const res = await DELETE(req(), params);
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/attachments/[id]/route.test.ts"`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/app/api/attachments/[id]/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({ name: z.string().trim().min(1).max(300) });

// ─── PATCH /api/attachments/[id] ─────────────────────────────────────────────
// Đổi tên HIỂN THỊ. `fileName` (tên lúc tải về) và `r2Key` không đổi được: đổi
// fileName sẽ làm tên tải về lệch khỏi tệp thật, còn r2Key là handle nội bộ.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const row = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true, r2Key: true },
    });
    if (!row) return jsonError(404, "Attachment not found");
    await requirePermission(req, "update", "lesson", { courseId: row.courseId });

    const { name } = patchSchema.parse(await req.json());
    const attachment = await prisma.lessonAttachment.update({
      where: { id },
      data: { name },
      select: { id: true, name: true },
    });
    return jsonOk({ attachment });
  } catch (error) {
    return handleApiError(error, "PATCH /api/attachments/[id]");
  }
}

// ─── DELETE /api/attachments/[id] ────────────────────────────────────────────
// Xoá bits trên R2 TRƯỚC, rồi xoá row. Nếu R2 lỗi ta vẫn xoá row: để row lại sẽ
// khiến giáo viên thấy một tệp không xoá được và vẫn bị tính quota mãi. Đánh đổi
// là rò bits trên R2 — tốn tiền lưu trữ nhưng KHÔNG làm lệch quota (quota cộng
// theo row), và không rò dữ liệu vì key không đoán được và không có đường public.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const row = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true, r2Key: true },
    });
    if (!row) return jsonError(404, "Attachment not found");
    await requirePermission(req, "delete", "lesson", { courseId: row.courseId });

    try {
      await deleteAttachmentObject(row.r2Key);
    } catch (err) {
      console.error("[attachments] R2 delete failed, removing row anyway", row.r2Key, err);
    }
    await prisma.lessonAttachment.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/attachments/[id]");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/attachments/[id]/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/attachments/[id]/route.ts" "src/app/api/attachments/[id]/route.test.ts"
git add "src/app/api/attachments/[id]/route.ts" "src/app/api/attachments/[id]/route.test.ts"
git commit -m "feat(attachments): route doi ten + xoa tep (D-329)"
```

---

### Task 8: Route download — cổng kiểm quyền

**Files:**

- Create: `src/lib/lesson-attachments.ts`
- Create: `src/lib/lesson-attachments.test.ts`
- Create: `src/app/api/attachments/[id]/download/route.ts`
- Create: `src/app/api/attachments/[id]/download/route.test.ts`

**Interfaces:**

- Consumes: `getLessonGate`, `getCourseViewAccess` (`@/lib/course-access`),
  `presignAttachmentGet` (Task 4).
- Produces: `canDownloadAttachment(attachment, user): Promise<boolean>` trong
  `src/lib/lesson-attachments.ts`; route `GET /api/attachments/[id]/download` trả **302** tới
  presigned URL.

**Đây là task quan trọng nhất về bảo mật.** Ba nhánh quyền:

- Tệp gắn **bài học** ⇒ `getLessonGate(lessonId, user)`: cần `canView` **và** module không bị
  khoá (owner/admin/co-teacher bỏ qua lock).
- Tệp cấp **khoá học** ⇒ `getCourseViewAccess(courseId, user).canViewContent`.
- **Guest share-link** ⇒ **từ chối**. `getLessonGate`/`getCourseViewAccess` đều nhận `user | null`
  và người chưa đăng nhập không thể `canViewContent` một khoá PRIVATE; nhưng với khoá PUBLIC thì
  `canViewContent` có thể đúng cho khách. Ta chốt: **phải đăng nhập** mới tải được tệp, để tài
  liệu không bị hút hàng loạt bằng link chia sẻ.

- [ ] **Step 1: Viết test đỏ cho lib**

Tạo `src/lib/lesson-attachments.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./course-access", () => ({
  getLessonGate: vi.fn(),
  getCourseViewAccess: vi.fn(),
}));

import { canDownloadAttachment } from "./lesson-attachments";
import { getLessonGate, getCourseViewAccess } from "./course-access";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const STUDENT = { id: "s1", role: "student", email: "s@x" } as never;
const LESSON_ATT = { courseId: "c1", lessonId: "l1" };
const COURSE_ATT = { courseId: "c1", lessonId: null };

beforeEach(() => vi.clearAllMocks());

describe("canDownloadAttachment — tệp gắn bài học", () => {
  it("cho phép khi có quyền xem và module KHÔNG khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(true);
  });

  it("TỪ CHỐI khi module đang khoá — tệp không được là cửa sau vào nội dung bị khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });

  it("owner/admin/co-teacher tải được kể cả khi module khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: true,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(true);
  });

  it("từ chối khi không có quyền xem nội dung", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: false,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });

  it("từ chối khi bài học đã bị xoá (gate trả null)", async () => {
    asMock(getLessonGate).mockResolvedValue(null);
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });
});

describe("canDownloadAttachment — tệp cấp khoá học", () => {
  it("cho phép khi canViewContent", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({ canViewContent: true });
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(true);
  });

  it("từ chối khi chỉ được mời mà chưa ghi danh (canViewContent=false)", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({ canViewContent: false });
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(false);
  });

  it("từ chối khi khoá không tồn tại", async () => {
    asMock(getCourseViewAccess).mockResolvedValue(null);
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(false);
  });
});

describe("canDownloadAttachment — khách chưa đăng nhập", () => {
  it("từ chối, không cần hỏi tới tầng access", async () => {
    await expect(canDownloadAttachment(COURSE_ATT, null)).resolves.toBe(false);
    expect(getCourseViewAccess).not.toHaveBeenCalled();
    expect(getLessonGate).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/lesson-attachments.test.ts`
Expected: FAIL — `Cannot find module './lesson-attachments'`.

- [ ] **Step 3: Cài đặt lib**

Tạo `src/lib/lesson-attachments.ts`:

```ts
import "server-only";
import type { CourseViewer } from "./course-access";
import { getCourseViewAccess, getLessonGate } from "./course-access";

/**
 * Quyền tải một tệp đính kèm (D-329). Tách khỏi route để test được từng nhánh
 * vai trò mà không phải dựng Request.
 *
 * BẮT BUỘC ĐĂNG NHẬP: khách có share-link xem được bài nhưng KHÔNG tải được tệp.
 * Link chia sẻ để mời người ta xem thử, không phải để hút toàn bộ tài liệu của
 * một khoá — và một khoá PUBLIC thì `canViewContent` đúng cả với khách, nên nếu
 * không chốt ở đây thì tài liệu của mọi khoá công khai thành tải tự do.
 *
 * MODULE LOCK: tệp gắn bài học bị che khi module đang khoá, đúng như audioUrl /
 * audioTranscript trong get-course-player. Không làm vậy thì đính kèm trở thành
 * cửa sau đọc nội dung của một module chưa tới hạn mở.
 */
export async function canDownloadAttachment(
  attachment: { courseId: string; lessonId: string | null },
  user: CourseViewer | null,
): Promise<boolean> {
  if (!user) return false;

  if (attachment.lessonId) {
    const gate = await getLessonGate(attachment.lessonId, user);
    if (!gate || !gate.canView) return false;
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return false;
    return true;
  }

  const access = await getCourseViewAccess(attachment.courseId, user);
  return !!access?.canViewContent;
}
```

- [ ] **Step 4: Chạy test lib, xác nhận XANH**

Run: `npx vitest run src/lib/lesson-attachments.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Viết test đỏ cho route download**

Tạo `src/app/api/attachments/[id]/download/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/lesson-attachments", () => ({ canDownloadAttachment: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { lessonAttachment: { findUnique: vi.fn() } },
}));
vi.mock("@/utils/attachment-content", () => ({
  presignAttachmentGet: vi.fn(async () => "https://signed.example/get"),
}));

import { GET } from "./route";
import { getCurrentUser } from "@/lib/auth";
import { canDownloadAttachment } from "@/lib/lesson-attachments";
import { prisma } from "@/lib/prisma";
import { presignAttachmentGet } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "a1" }) };
const req = () => new Request("http://x/api/attachments/a1/download") as never;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(getCurrentUser).mockResolvedValue({ id: "s1", role: "student", email: "s@x" });
  asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
    courseId: "c1",
    lessonId: "l1",
    r2Key: "courses/c1/attachments/abc.pdf",
    fileName: "bài giảng.pdf",
  });
  asMock(canDownloadAttachment).mockResolvedValue(true);
});

describe("GET /api/attachments/[id]/download", () => {
  it("302 sang presigned URL khi được phép", async () => {
    const res = await GET(req(), params);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://signed.example/get");
  });

  it("truyền tên file gốc vào presign để Content-Disposition đúng", async () => {
    await GET(req(), params);
    expect(presignAttachmentGet).toHaveBeenCalledWith(
      "courses/c1/attachments/abc.pdf",
      "bài giảng.pdf",
    );
  });

  it("KHÔNG cho cache — URL 302 là phiếu ngắn hạn", async () => {
    const res = await GET(req(), params);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("403 khi không được phép, và KHÔNG presign gì cả", async () => {
    asMock(canDownloadAttachment).mockResolvedValue(false);
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
    expect(presignAttachmentGet).not.toHaveBeenCalled();
  });

  it("404 khi tệp không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue(null);
    const res = await GET(req(), params);
    expect(res.status).toBe(404);
  });

  it("403 với khách chưa đăng nhập", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(canDownloadAttachment).mockResolvedValue(false);
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 6: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/attachments/[id]/download/route.test.ts"`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 7: Cài đặt route**

Tạo `src/app/api/attachments/[id]/download/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { canDownloadAttachment } from "@/lib/lesson-attachments";
import { prisma } from "@/lib/prisma";
import { presignAttachmentGet } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/attachments/[id]/download ──────────────────────────────────────
// Cổng duy nhất để tải một tệp đính kèm. Kiểm quyền TRƯỚC, presign SAU: URL
// presigned bỏ qua mọi kiểm tra nên chỉ được phát ra khi đã chắc người này được
// phép. 302 (không phải JSON) để `<a href>` tải thẳng, không cần JS.
//
// Bits KHÔNG chảy qua route này — client đi thẳng tới R2 bằng URL đã ký, nên
// không có chuyện nạp cả file vào RAM của serverless function.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const attachment = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true, lessonId: true, r2Key: true, fileName: true },
    });
    if (!attachment) return jsonError(404, "Attachment not found");

    const user = await getCurrentUser();
    if (!(await canDownloadAttachment(attachment, user))) {
      return jsonError(403, "You do not have access to this file");
    }

    const url = await presignAttachmentGet(attachment.r2Key, attachment.fileName);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // Phiếu ngắn hạn: proxy/CDN cache lại thì người khác dùng được URL đã ký.
        "Cache-Control": "no-store, must-revalidate",
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/attachments/[id]/download");
  }
}
```

- [ ] **Step 8: Chạy cả hai test, xác nhận XANH**

Run: `npx vitest run src/lib/lesson-attachments.test.ts "src/app/api/attachments/[id]/download/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/lib/lesson-attachments.ts src/lib/lesson-attachments.test.ts "src/app/api/attachments/[id]/download/route.ts" "src/app/api/attachments/[id]/download/route.test.ts"
git add src/lib/lesson-attachments.ts src/lib/lesson-attachments.test.ts "src/app/api/attachments/[id]/download"
git commit -m "feat(attachments): route download kiem quyen + presign ngan han (D-329)"
```

---

### Task 9: Payload cho player — che tệp khi module khoá

**Files:**

- Modify: `src/utils/get-course-player.ts` (type `PlayerLesson` dòng 23-45, interface
  `CoursePlayerData`, prisma `include` dòng 116-133, map lesson dòng ~226-243)
- Test: `src/utils/get-course-player.test.ts` (file đã có — thêm case)

**Interfaces:**

- Produces:
  - `PlayerAttachment = { id: string; name: string; fileName: string; mime: string; sizeBytes: number }`
  - `PlayerLesson.attachments: PlayerAttachment[]` — `[]` khi module khoá.
  - `CoursePlayerData.courseAttachments: PlayerAttachment[]` — tệp cấp khoá, **không** bị module
    lock che (nó không thuộc module nào).

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/utils/get-course-player.test.ts` (theo đúng khuôn mock prisma sẵn có trong file —
đọc phần đầu file trước để dùng lại helper dựng course):

```ts
it("trả tệp đính kèm của bài khi module KHÔNG khoá", async () => {
  // dựng course với 1 module không khoá, lesson l1 có 1 attachment
  const data = await getCoursePlayerData("slug", OWNER);
  const lesson = data!.modules[0].groups[0].lessons[0];
  expect(lesson.attachments).toHaveLength(1);
  expect(lesson.attachments[0].name).toBe("Syllabus");
});

it("che sạch tệp của bài khi module đang khoá — đúng như audioUrl", async () => {
  // dựng course với module có availableFrom ở tương lai, người xem là student
  const data = await getCoursePlayerData("slug", STUDENT);
  const lesson = data!.modules[0].groups[0].lessons[0];
  expect(lesson.attachments).toEqual([]);
});

it("KHÔNG che tệp cấp khoá học khi một module bị khoá", async () => {
  const data = await getCoursePlayerData("slug", STUDENT);
  expect(data!.courseAttachments).toHaveLength(1);
});

it("không trả r2Key xuống client", async () => {
  const data = await getCoursePlayerData("slug", OWNER);
  expect(JSON.stringify(data)).not.toContain("r2Key");
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/utils/get-course-player.test.ts`
Expected: FAIL — `lesson.attachments` là `undefined`.

- [ ] **Step 3: Thêm type**

Trong `src/utils/get-course-player.ts`, thêm trước `PlayerLesson` (trước dòng 23):

```ts
/** Tệp đính kèm đã lược bỏ handle nội bộ (r2Key không bao giờ xuống client). */
export interface PlayerAttachment {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
}
```

Thêm field vào `PlayerLesson` (sau `audioTranscript`, dòng 39):

```ts
  /**
   * Tệp đính kèm của bài (D-329). Rỗng khi module đang khoá, đúng như `audioUrl`
   * và `audioTranscript` — nếu không thì đính kèm thành cửa sau đọc nội dung của
   * module chưa tới hạn mở.
   */
  attachments: PlayerAttachment[];
```

Thêm vào `CoursePlayerData` (tìm interface đó trong cùng file):

```ts
  /**
   * Tệp cấp KHOÁ HỌC (D-329) — hiện ở mọi bài, nhóm "Tệp của khoá học". CỐ Ý
   * không chịu module lock: nó không thuộc module nào, và syllabus là thứ học
   * sinh cần đọc được ngay từ đầu.
   */
  courseAttachments: PlayerAttachment[];
```

- [ ] **Step 4: Lấy dữ liệu trong query**

Trong `include` của `prisma.course.findUnique` (dòng 105-136), thêm ở cấp `lessons`:

```ts
              attachments: {
                orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
                select: {
                  id: true,
                  name: true,
                  fileName: true,
                  mime: true,
                  sizeBytes: true,
                },
              },
```

Và ở cấp course (cạnh `modules`), lấy tệp cấp khoá:

```ts
      attachments: {
        where: { lessonId: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, name: true, fileName: true, mime: true, sizeBytes: true },
      },
```

- [ ] **Step 5: Map + che theo lock**

Trong map lesson (cạnh `audioTranscript`, dòng 235-237), thêm:

```ts
        attachments: lock.locked ? [] : l.attachments,
```

Và ở object trả về cuối hàm, thêm:

```ts
    courseAttachments: course.attachments,
```

- [ ] **Step 6: Chạy test, xác nhận XANH**

Run: `npx vitest run src/utils/get-course-player.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git add src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git commit -m "feat(attachments): payload player + che tep khi module khoa (D-329)"
```

---

### Task 10: UI learner — tab Tệp với 2 nhóm

**Files:**

- Create: `src/app/courses/components/AttachmentList.tsx`
- Test: `src/app/courses/components/AttachmentList.test.tsx`
- Modify: `src/app/courses/components/LessonSideRail.tsx:22,107-131,306-326`
- Modify: `src/app/courses/components/LessonPane.tsx:678-690`
- Modify: `src/app/courses/[slug]/learn/page.tsx` (truyền `courseAttachments`)
- Modify: `src/i18n/messages/vi.ts`, `en.ts`
- Test: `src/app/courses/components/LessonSideRail.test.tsx` (thêm case)

**Interfaces:**

- Consumes: `PlayerAttachment` (Task 9), route download (Task 8).
- Produces: `<AttachmentList lessonFiles={...} courseFiles={...} />`.

- [ ] **Step 1: Thêm i18n (vi + en)**

`src/i18n/messages/vi.ts` — trong khối `courses.notes` (cạnh `files` dòng 1429):

```ts
      filesLesson: "Tệp của bài này",
      filesCourse: "Tệp của khoá học",
      filesEmpty: "Bài này chưa có tệp nào.",
```

Thêm khối mới trong `courses`:

```ts
    attachments: {
      download: "Tải về",
      sizeKb: "{size} KB",
      sizeMb: "{size} MB",
    },
```

`src/i18n/messages/en.ts` — tương ứng:

```ts
      filesLesson: "Files for this lesson",
      filesCourse: "Course files",
      filesEmpty: "No files for this lesson yet.",
```

```ts
    attachments: {
      download: "Download",
      sizeKb: "{size} KB",
      sizeMb: "{size} MB",
    },
```

- [ ] **Step 2: Viết test đỏ cho `AttachmentList`**

Tạo `src/app/courses/components/AttachmentList.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import AttachmentList from "./AttachmentList";

const F = (over = {}) => ({
  id: "a1",
  name: "Syllabus",
  fileName: "syllabus.pdf",
  mime: "application/pdf",
  sizeBytes: 2048,
  ...over,
});

describe("AttachmentList", () => {
  it("hiện cả hai nhóm khi có tệp bài và tệp khoá", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F()]} courseFiles={[F({ id: "a2", name: "Nội quy" })]} />,
    );
    expect(screen.getByText("Tệp của bài này")).toBeInTheDocument();
    expect(screen.getByText("Tệp của khoá học")).toBeInTheDocument();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
    expect(screen.getByText("Nội quy")).toBeInTheDocument();
  });

  it("ẩn hẳn tiêu đề nhóm khoá học khi khoá không có tệp nào", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} />);
    expect(screen.queryByText("Tệp của khoá học")).not.toBeInTheDocument();
  });

  it("hiện thông báo rỗng khi cả hai nhóm đều trống", () => {
    renderWithProviders(<AttachmentList lessonFiles={[]} courseFiles={[]} />);
    expect(screen.getByText("Bài này chưa có tệp nào.")).toBeInTheDocument();
  });

  it("mỗi tệp trỏ tới route download theo id, không trỏ trực tiếp R2", () => {
    renderWithProviders(<AttachmentList lessonFiles={[F()]} courseFiles={[]} />);
    const link = screen.getByRole("link", { name: /Syllabus/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });

  it("hiện dung lượng ở đơn vị đọc được", () => {
    renderWithProviders(
      <AttachmentList lessonFiles={[F({ sizeBytes: 3 * 1024 * 1024 })]} courseFiles={[]} />,
    );
    expect(screen.getByText(/3 MB/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx`
Expected: FAIL — `Cannot find module './AttachmentList'`.

- [ ] **Step 4: Cài đặt `AttachmentList`**

Tạo `src/app/courses/components/AttachmentList.tsx`:

```tsx
"use client";

import { Box, Link as MuiLink, Stack, Typography } from "@mui/material";
import { DownloadIcon, FileIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import type { PlayerAttachment } from "@/utils/get-course-player";

/**
 * Danh sách tệp tải về ở tab "Tệp" của rail phải (D-329). Hai nhóm theo quyết
 * định owner: tệp của bài đang xem, rồi tệp của cả khoá.
 *
 * Mỗi link trỏ tới /api/attachments/<id>/download — KHÔNG bao giờ trỏ thẳng R2.
 * Route đó kiểm quyền rồi mới 302 sang URL đã ký, nên một link bị copy ra ngoài
 * cũng vô dụng với người không có quyền.
 */
export default function AttachmentList({
  lessonFiles,
  courseFiles,
}: {
  lessonFiles: PlayerAttachment[];
  courseFiles: PlayerAttachment[];
}) {
  const { t } = useTranslation();

  if (lessonFiles.length === 0 && courseFiles.length === 0) {
    return (
      <Box sx={{ textAlign: "center", color: "text.secondary", py: 4, px: 1 }}>
        <FileIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
        <Typography variant="body2" sx={{ maxWidth: "24ch", mx: "auto" }}>
          {t("courses.notes.filesEmpty")}
        </Typography>
      </Box>
    );
  }

  return (
    <Stack sx={{ gap: 2 }}>
      {lessonFiles.length > 0 ? (
        <Group title={t("courses.notes.filesLesson")} files={lessonFiles} />
      ) : null}
      {courseFiles.length > 0 ? (
        <Group title={t("courses.notes.filesCourse")} files={courseFiles} />
      ) : null}
    </Stack>
  );
}

function Group({ title, files }: { title: string; files: PlayerAttachment[] }) {
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{ fontWeight: 700, color: "text.secondary", display: "block", mb: 0.75 }}
      >
        {title}
      </Typography>
      <Stack sx={{ gap: 0.5 }}>
        {files.map((f) => (
          <Row key={f.id} file={f} />
        ))}
      </Stack>
    </Box>
  );
}

function Row({ file }: { file: PlayerAttachment }) {
  const { t } = useTranslation();
  return (
    <MuiLink
      href={`/api/attachments/${file.id}/download`}
      underline="none"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.85,
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "action.hover",
        color: "text.primary",
        "&:hover": { bgcolor: "action.selected" },
      }}
    >
      <FileIcon size={18} sx={{ color: "text.secondary", flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
          {file.name}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {formatSize(file.sizeBytes, t)}
        </Typography>
      </Box>
      <DownloadIcon size={16} sx={{ color: "text.secondary", flexShrink: 0 }} />
    </MuiLink>
  );
}

/** KB dưới 1 MB, còn lại MB — làm tròn 0/1 chữ số cho gọn trong rail hẹp. */
function formatSize(bytes: number, t: (k: string, v?: Record<string, unknown>) => string): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1)
    return t("courses.attachments.sizeKb", { size: Math.max(1, Math.round(bytes / 1024)) });
  return t("courses.attachments.sizeMb", { size: Math.round(mb * 10) / 10 });
}
```

> **Kiểm tra trước:** xác nhận `src/components/icons` có export `DownloadIcon` và `FileIcon`
> (`LessonSideRail.tsx:9` đã dùng `FileIcon`; `AssignmentSubmit.tsx:24` đã dùng `DownloadIcon`) —
> cả hai đã có. Xác nhận `tokens.radius.sm` tồn tại trong `src/styles/color.ts`
> (`AssignmentSubmit.tsx:639` đã dùng).

- [ ] **Step 5: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 6: Bật tab Tệp trong `LessonSideRail`**

Sửa `src/app/courses/components/LessonSideRail.tsx`:

Thêm import:

```tsx
import AttachmentList from "./AttachmentList";
import type { PlayerAttachment } from "@/utils/get-course-player";
```

Thêm props vào chữ ký component (sau `hintsLessonId`):

```tsx
  /** Tệp của bài đang xem (D-329). Đã bị che rỗng nếu module khoá. */
  lessonFiles?: PlayerAttachment[];
  /** Tệp cấp khoá học — hiện ở mọi bài. */
  courseFiles?: PlayerAttachment[];
```

với default `lessonFiles = []`, `courseFiles = []`.

Sửa entry `files` trong `TABS` (dòng 130):

```tsx
    {
      key: "files",
      label: t("courses.notes.files"),
      icon: <FileIcon size={20} />,
      // Sống khi khoá học hoặc bài này có tệp (D-329); vẫn là placeholder khi
      // không có tệp nào, đúng như tab Phụ đề.
      ready: lessonFiles.length > 0 || courseFiles.length > 0,
    },
```

Thêm nhánh render trước nhánh placeholder cuối (trước dòng 306 `) : (`):

```tsx
          ) : tab === "files" ? (
            <>
              <Stack
                direction="row"
                sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
              >
                <Typography variant="h6" sx={{ fontSize: "1rem" }}>
                  {t("courses.notes.files")}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(false)}
                >
                  <XIcon size={16} />
                </IconButton>
              </Stack>
              <AttachmentList lessonFiles={lessonFiles} courseFiles={courseFiles} />
            </>
```

- [ ] **Step 7: Nối payload từ page xuống rail**

Trong `src/app/courses/[slug]/learn/page.tsx`, truyền `data.courseAttachments` vào `LessonPane`
(thêm prop `courseAttachments={data.courseAttachments}`).

Trong `src/app/courses/components/LessonPane.tsx`, nhận prop `courseAttachments` và truyền xuống
(sửa block dòng 679-690):

```tsx
          lessonFiles={lesson.attachments ?? []}
          courseFiles={courseAttachments ?? []}
```

> **Lưu ý hành vi ẩn:** rail chỉ render khi `!module.lock.locked` (`LessonPane.tsx:678`), nên với
> module khoá học sinh không thấy tab Tệp — đúng ý. Nhưng đó **chỉ là ẩn ở client**; route download
> đã tự chặn (Task 8), nên không phụ thuộc vào điều này để bảo mật.

- [ ] **Step 8: Thêm test cho rail**

Thêm vào `src/app/courses/components/LessonSideRail.test.tsx`:

```tsx
it("tab Tệp bị vô hiệu khi không có tệp nào", () => {
  setup({ lessonFiles: [], courseFiles: [] });
  expect(screen.getByRole("button", { name: "Tệp" })).toBeDisabled();
});

it("tab Tệp bật khi khoá học có tệp dù bài này không có", () => {
  setup({
    lessonFiles: [],
    courseFiles: [
      { id: "a1", name: "Nội quy", fileName: "nq.pdf", mime: "application/pdf", sizeBytes: 10 },
    ],
  });
  expect(screen.getByRole("button", { name: "Tệp" })).not.toBeDisabled();
});
```

- [ ] **Step 9: Chạy toàn bộ test liên quan, xác nhận XANH**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 10: Commit**

```bash
npx prettier --write src/app/courses/components/AttachmentList.tsx src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.tsx "src/app/courses/[slug]/learn/page.tsx" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/courses src/i18n/messages
git commit -m "feat(attachments): bat tab Tep voi 2 nhom bai + khoa hoc (D-329)"
```

---

### Task 11: UI giáo viên — `AttachmentManager` dùng chung

**Files:**

- Create: `src/app/teach/components/AttachmentManager.tsx`
- Test: `src/app/teach/components/AttachmentManager.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `en.ts` (khối `teach.attachments`, `errors.field.*`)

**Interfaces:**

- Consumes: routes Task 5/6/7; `ModernDropzone`, `ModernField`, `ModernAlert`, `useFormErrors`,
  `useOwnerLimit` (`@/contexts/OwnerEntitlementContext`).
- Produces: `<AttachmentManager courseId={...} lessonId={null | string} />` — tự fetch, tự upload,
  tự xoá. Dùng cho **cả** panel trong `LessonEditor` (Task 12) **và** drawer cấp khoá (Task 13).

- [ ] **Step 1: Thêm i18n (vi + en)**

`vi.ts` — khối mới trong `teach`:

```ts
    attachments: {
      lessonTitle: "Tệp của bài học",
      courseTitle: "Tệp của khoá học",
      description: "Học sinh tải các tệp này về từ tab “Tệp” khi học.",
      add: "Chọn tệp để tải lên",
      hint: "PDF, Word, Excel, PowerPoint, ảnh, ZIP — tối đa {size} MB mỗi tệp",
      uploading: "Đang tải lên…",
      empty: "Chưa có tệp nào.",
      deleteConfirm: "Xoá tệp này? Học sinh sẽ không tải về được nữa.",
      uploadFailed: "Không tải được tệp lên. Hãy thử lại.",
    },
```

`vi.ts` — thêm vào `errors.field` (cạnh dòng 91):

```ts
      attachmentTooLarge: "Tệp này vượt quá dung lượng cho phép của gói bạn đang dùng.",
      attachmentTypeNotAllowed: "Định dạng tệp này không được phép tải lên.",
      attachmentUploadIncomplete: "Tệp chưa tải lên xong. Hãy thử lại.",
```

`en.ts` — tương ứng:

```ts
    attachments: {
      lessonTitle: "Lesson files",
      courseTitle: "Course files",
      description: "Students download these from the “Files” tab while learning.",
      add: "Choose files to upload",
      hint: "PDF, Word, Excel, PowerPoint, images, ZIP — up to {size} MB per file",
      uploading: "Uploading…",
      empty: "No files yet.",
      deleteConfirm: "Delete this file? Students will no longer be able to download it.",
      uploadFailed: "Upload failed. Please try again.",
    },
```

```ts
      attachmentTooLarge: "This file is larger than your plan allows.",
      attachmentTypeNotAllowed: "This file type is not allowed.",
      attachmentUploadIncomplete: "The upload did not finish. Please try again.",
```

- [ ] **Step 2: Viết test đỏ**

Tạo `src/app/teach/components/AttachmentManager.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import AttachmentManager from "./AttachmentManager";

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerLimit: () => 10,
}));

const ROW = {
  id: "a1",
  name: "Syllabus",
  fileName: "syllabus.pdf",
  mime: "application/pdf",
  sizeBytes: 2048,
  lessonId: null,
  sortOrder: 0,
  createdAt: "2026-08-05T00:00:00.000Z",
};

function mockFetch(handlers: Record<string, () => unknown>) {
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unmocked: ${key}`);
    return { ok: true, status: 200, json: async () => handler() } as never;
  }) as never;
}

beforeEach(() => vi.clearAllMocks());

describe("AttachmentManager", () => {
  it("liệt kê tệp đã có", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("Syllabus")).toBeInTheDocument();
  });

  it("hiện trạng thái rỗng khi chưa có tệp", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [] } }),
    });
    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("Chưa có tệp nào.")).toBeInTheDocument();
  });

  it("hiện hạn mức MB theo tier của CHỦ KHOÁ trong dòng gợi ý", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [] } }),
    });
    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText(/tối đa 10 MB mỗi tệp/)).toBeInTheDocument();
  });

  it("upload chạy đủ 3 bước presign → PUT → register", async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      calls.push(key);
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      if (key === "POST /api/courses/c1/attachments/upload-url") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/PUT", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (key === "PUT https://r2.example/PUT")
        return { ok: true, json: async () => ({}) } as never;
      if (key === "POST /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachment: ROW } }),
        } as never;
      }
      throw new Error(`unmocked: ${key}`);
    }) as never;

    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "syllabus.pdf", { type: "application/pdf" });
    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(calls).toContain("POST /api/courses/c1/attachments/upload-url");
      expect(calls).toContain("PUT https://r2.example/PUT");
      expect(calls).toContain("POST /api/courses/c1/attachments");
    });
  });

  it("KHÔNG register khi PUT lên R2 thất bại", async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      calls.push(key);
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      if (key === "POST /api/courses/c1/attachments/upload-url") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/PUT", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (key === "PUT https://r2.example/PUT") return { ok: false, status: 500 } as never;
      throw new Error(`unmocked: ${key}`);
    }) as never;

    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "a.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(calls).toContain("PUT https://r2.example/PUT"));
    expect(calls).not.toContain("POST /api/courses/c1/attachments");
  });

  it("hiện lỗi ở TẦNG FIELD khi server trả key lỗi kèm field (không dùng toast)", async () => {
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      return {
        ok: false,
        status: 413,
        json: async () => ({
          success: false,
          error: { message: "errors.field.attachmentTooLarge", field: "file" },
        }),
      } as never;
    }) as never;

    renderWithProviders(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));

    expect(
      await screen.findByText("Tệp này vượt quá dung lượng cho phép của gói bạn đang dùng."),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/AttachmentManager.test.tsx`
Expected: FAIL — `Cannot find module './AttachmentManager'`.

- [ ] **Step 4: Cài đặt**

Tạo `src/app/teach/components/AttachmentManager.tsx`:

```tsx
"use client";

import { Box, IconButton, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDropzone from "@/components/ModernDropzone";
import ModernField from "@/components/ModernField";
import { FileIcon, TrashIcon } from "@/components/icons";
import { useOwnerLimit } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { tokens } from "@/styles/color";

interface AttachmentDto {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  lessonId: string | null;
}

/**
 * Quản lý tệp đính kèm cho MỘT phạm vi (D-329): `lessonId` = bài học, `null` =
 * cấp khoá học. Cùng một component dùng cho cả panel trong LessonEditor và
 * drawer "Tệp của khoá học" trong CourseEditor — không fork.
 *
 * Upload 3 bước, CỐ Ý không proxy bits qua server:
 *   1. POST …/attachments/upload-url  → presigned PUT
 *   2. PUT thẳng lên R2               → bits không đi qua serverless function
 *   3. POST …/attachments             → server xác nhận object có thật rồi ghi row
 * Bước 3 thất bại thì row không sinh ra ⇒ không có bản ghi mồ côi ăn quota (đổi
 * lại là bits mồ côi trên R2, xem "Nợ kỹ thuật" trong plan).
 *
 * Hạn mức MB đọc bằ`useOwnerLimit` — tier của CHỦ KHOÁ, không phải actor
 * (D-219). Một co-teacher gói free trong khoá Ultra phải thấy 200 MB, vì đó là
 * con số server sẽ chấp nhận; dùng `useLimit` của actor sẽ hiện 10 MB rồi chặn
 * oan ngay ở client.
 */
export default function AttachmentManager({
  courseId,
  lessonId,
}: {
  courseId: string;
  lessonId: string | null;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const maxMb = useOwnerLimit("lesson_attachment_max_mb");
  const [files, setFiles] = useState<AttachmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const { fieldProps, formError, formErrorProps, clearField, applyError } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "attachments",
    fallbacks: {
      form: t("teach.attachments.uploadFailed"),
      system: t("teach.attachments.uploadFailed"),
    },
  });

  const scope = lessonId ?? "course";

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/courses/${courseId}/attachments?lessonId=${encodeURIComponent(scope)}`,
      );
      const json = await res.json();
      if (res.ok && json.success) setFiles(json.data.attachments);
    } catch {
      // Danh sách không tải được không nên chặn cả trình soạn bài; dropzone vẫn dùng được.
    } finally {
      setLoading(false);
    }
  }, [courseId, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    clearField("file");
    try {
      for (const file of Array.from(list)) {
        // 1. Presign.
        const presignRes = await fetch(`/api/courses/${courseId}/attachments/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            size: file.size,
            lessonId,
          }),
        });
        const presign = await presignRes.json();
        if (!presignRes.ok || !presign.success) {
          // KHÔNG được vứt body lỗi — đó chính là lớp bug D-317→D-324.
          applyError(presign, presignRes.status);
          break;
        }

        // 2. PUT thẳng lên R2.
        const put = await fetch(presign.data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!put.ok) {
          // Object chưa tồn tại ⇒ CỐ Ý không gọi register: thà không có gì còn
          // hơn một row trỏ vào object rỗng.
          snackbar.error(t("teach.attachments.uploadFailed"));
          break;
        }

        // 3. Register.
        const regRes = await fetch(`/api/courses/${courseId}/attachments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: presign.data.key,
            fileName: file.name,
            name: file.name,
            mime: file.type,
            sizeBytes: file.size,
            lessonId,
          }),
        });
        const reg = await regRes.json();
        if (!regRes.ok || !reg.success) {
          applyError(reg, regRes.status);
          break;
        }
        setFiles((prev) => [...prev, reg.data.attachment]);
      }
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t("teach.attachments.deleteConfirm"))) return;
    try {
      const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
      if (res.ok) setFiles((prev) => prev.filter((f) => f.id !== id));
      else snackbar.error(t("teach.attachments.uploadFailed"));
    } catch {
      snackbar.error(t("teach.attachments.uploadFailed"));
    }
  };

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.25 }}>
        {lessonId ? t("teach.attachments.lessonTitle") : t("teach.attachments.courseTitle")}
      </Typography>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1.5 }}>
        {t("teach.attachments.description")}
      </Typography>

      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 1.5 }} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}

      <ModernField {...fieldProps("file")}>
        <ModernDropzone
          onFiles={(list) => void handleFiles(list)}
          busy={uploading}
          disabled={uploading}
          label={uploading ? t("teach.attachments.uploading") : t("teach.attachments.add")}
          hint={t("teach.attachments.hint", { size: maxMb })}
        />
      </ModernField>

      {!loading && files.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1.5 }}>
          {t("teach.attachments.empty")}
        </Typography>
      ) : null}

      <Stack sx={{ gap: 0.5, mt: 1.5 }}>
        {files.map((f) => (
          <Stack
            key={f.id}
            direction="row"
            sx={{
              alignItems: "center",
              gap: 1,
              px: 1.25,
              py: 0.75,
              borderRadius: `${tokens.radius.sm}px`,
              bgcolor: "action.hover",
            }}
          >
            <FileIcon size={18} sx={{ color: "text.secondary" }} />
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              {f.name}
            </Typography>
            <IconButton
              size="small"
              color="error"
              aria-label={t("common.delete")}
              onClick={() => void remove(f.id)}
            >
              <TrashIcon size={16} />
            </IconButton>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}
```

> **Kiểm tra trước khi code:** đọc `src/hooks/useFormErrors.ts` để xác nhận `applyError` nhận
> `(body, status)` và `formErrorProps` tồn tại; đọc `src/contexts/OwnerEntitlementContext.tsx` để
> xác nhận tên export là `useOwnerLimit` và chữ ký `(key) => number`. Nếu lệch, chỉnh lời gọi cho
> khớp — **không** đổi hook/context.

- [ ] **Step 5: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/AttachmentManager.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx src/i18n/messages
git commit -m "feat(attachments): AttachmentManager dung chung cho bai + khoa (D-329)"
```

---

### Task 12: Nối `AttachmentManager` vào `LessonEditor` (mọi loại bài)

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx`
- Test: `src/app/teach/components/LessonEditor.attachments.test.tsx` (file test mới, tránh làm
  nặng thêm 5 file test LessonEditor đang có)

**Interfaces:**

- Consumes: `AttachmentManager` (Task 11).

**Quyết định E:** hiện panel cho **cả 6 loại bài** (READING/VIDEO/AUDIO/QUIZ/DISCUSSION/ASSIGNMENT).
Panel nằm ở vùng **dùng chung**, sau khối per-type, nên không phải sửa 6 nhánh.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/teach/components/LessonEditor.attachments.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";

vi.mock("./AttachmentManager", () => ({
  default: ({ courseId, lessonId }: { courseId: string; lessonId: string | null }) => (
    <div data-testid="attachment-manager" data-course={courseId} data-lesson={lessonId} />
  ),
}));

import LessonEditor from "./LessonEditor";

// Dựng lesson tối thiểu theo đúng khuôn đã dùng trong LessonEditor.test.tsx —
// ĐỌC file đó trước và dùng lại helper/fixture của nó thay vì tự bịa hình dạng.
const LESSON_TYPES = ["READING", "VIDEO", "AUDIO", "QUIZ", "DISCUSSION", "ASSIGNMENT"] as const;

describe("LessonEditor — panel tệp đính kèm", () => {
  it.each(LESSON_TYPES)("hiện panel tệp cho loại bài %s", (type) => {
    renderWithProviders(<LessonEditor lesson={makeLesson({ type })} />);
    expect(screen.getByTestId("attachment-manager")).toBeInTheDocument();
  });

  it("truyền đúng courseId và lessonId của bài đang soạn", () => {
    renderWithProviders(
      <LessonEditor lesson={makeLesson({ type: "READING", id: "l1", courseId: "c1" })} />,
    );
    const el = screen.getByTestId("attachment-manager");
    expect(el).toHaveAttribute("data-course", "c1");
    expect(el).toHaveAttribute("data-lesson", "l1");
  });
});
```

> `makeLesson` — **không tự bịa**: đọc `src/app/teach/components/LessonEditor.test.tsx` và dùng
> lại fixture/helper dựng `lesson` sẵn có ở đó (export ra nếu cần, hoặc copy y nguyên hình dạng).

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/LessonEditor.attachments.test.tsx`
Expected: FAIL — không tìm thấy `attachment-manager`.

- [ ] **Step 3: Chèn panel**

Trong `src/app/teach/components/LessonEditor.tsx`:

Thêm import:

```tsx
import AttachmentManager from "./AttachmentManager";
```

Chèn vào vùng dùng chung — **sau** khối render theo `type` (sau nhánh `type === "ASSIGNMENT" ?…`
kết thúc, trước `<Zoom in={showScrollTop}>` ở dòng ~1740). Bọc trong `GroupCard` để khớp khung các
mục khác (kiểm tra `GroupCard` đã được import trong file; nếu chưa, thêm
`import GroupCard from "@/components/GroupCard";`):

```tsx
{
  /* ── Tệp đính kèm (D-329) ──
          Hiện cho MỌI loại bài theo quyết định owner 2026-08-05: giáo viên toàn
          quyền trong khoá của mình và tự chịu trách nhiệm gắn tệp nào vào bài
          nào; nền tảng chỉ dựng khung. Kể cả bài QUIZ — một bảng công thức đính
          kèm là hợp lệ, và ta không đoán thay giáo viên. */
}
<GroupCard sx={{ mb: 3 }}>
  <AttachmentManager courseId={lesson.courseId} lessonId={lesson.id} />
</GroupCard>;
```

> **Kiểm tra trước:** xác nhận prop `lesson` của `LessonEditor` có `courseId` (file đã dùng
> `lesson.courseSlug` ở dòng 894 — kiểm tra xem có `courseId` không; nếu không có, lấy từ prop
> khác đang truyền vào editor hoặc bổ sung vào loader của trang `/teach/lessons/[id]`). **Không
> đoán** — grep trước.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/LessonEditor.attachments.test.tsx`
Expected: PASS cả 7 case.

- [ ] **Step 5: Chạy lại toàn bộ test LessonEditor để chắc không vỡ gì**

Run: `npx vitest run src/app/teach/components/LessonEditor`
Expected: PASS (trừ các test save-flow đã flaky sẵn — nếu đỏ, xác nhận nó đỏ **trước** thay đổi
này bằng `git stash` rồi chạy lại).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.attachments.test.tsx
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.attachments.test.tsx
git commit -m "feat(attachments): panel tep trong LessonEditor cho ca 6 loai bai (D-329)"
```

---

### Task 13: Drawer "Tệp của khoá học" trong `CourseEditor`

**Files:**

- Modify: `src/app/teach/components/CourseEditor.tsx` (toolbar ~dòng 733-745, state ~dòng 394,
  drawer ~dòng 1233-1248)
- Test: `src/app/teach/components/CourseEditor.attachments.test.tsx`

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/teach/components/CourseEditor.attachments.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";

vi.mock("./AttachmentManager", () => ({
  default: ({ lessonId }: { lessonId: string | null }) => (
    <div data-testid="attachment-manager" data-lesson={String(lessonId)} />
  ),
}));

import CourseEditor from "./CourseEditor";

describe("CourseEditor — tệp của khoá học", () => {
  it("chủ khoá thấy nút mở drawer tệp", () => {
    renderWithProviders(<CourseEditor course={makeCourse()} isOwner />);
    expect(screen.getByRole("button", { name: /Tệp của khoá học/ })).toBeInTheDocument();
  });

  it("mở drawer thì AttachmentManager chạy ở phạm vi KHOÁ (lessonId null)", async () => {
    renderWithProviders(<CourseEditor course={makeCourse()} isOwner />);
    await userEvent.click(screen.getByRole("button", { name: /Tệp của khoá học/ }));
    const el = await screen.findByTestId("attachment-manager");
    expect(el).toHaveAttribute("data-lesson", "null");
  });

  it("co-teacher (không phải owner) KHÔNG thấy nút — cùng chuẩn với Sao lưu/Chứng chỉ", () => {
    renderWithProviders(<CourseEditor course={makeCourse()} isOwner={false} />);
    expect(screen.queryByRole("button", { name: /Tệp của khoá học/ })).not.toBeInTheDocument();
  });
});
```

> `makeCourse` + prop thật của `CourseEditor`: **đọc `CourseEditor.test.tsx` trước** và dùng lại
> fixture của nó. Không tự bịa hình dạng `course`.

**Lưu ý quyết định:** tôi để nút cấp khoá **owner-only**, khớp với `certOpen`/`proctorOpen`/
`backupOpen` (`CourseEditor.tsx:708,721,733` đều bọc `isOwner ?`). Co-teacher vẫn gắn được tệp cho
**từng bài** qua `LessonEditor`, và server (`requirePermission` không `requireOwner`) vẫn cho
co-teacher ghi tệp cấp khoá nếu gọi API trực tiếp — đây là **chênh lệch client/server có chủ đích**
(ẩn UI cho gọn, không phải rào bảo mật). Nếu owner muốn co-teacher **cũng** thấy nút, bỏ `isOwner ?`;
nếu muốn **chặn thật**, thêm `requireOwner: true` vào route POST khi `lessonId == null`.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/CourseEditor.attachments.test.tsx`
Expected: FAIL — không tìm thấy nút.

- [ ] **Step 3: Cài đặt**

Trong `src/app/teach/components/CourseEditor.tsx`:

Thêm import:

```tsx
import AttachmentManager from "./AttachmentManager";
```

Thêm state cạnh `backupOpen` (dòng 394):

```tsx
const [filesOpen, setFilesOpen] = useState(false);
```

Thêm nút vào toolbar, ngay sau block `backupOpen` (sau dòng 745):

```tsx
{
  isOwner ? (
    <>
      <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />
      <ModernButton
        buttonVariant="ghost"
        size="small"
        startIcon={<FileIcon size={18} />}
        onClick={() => setFilesOpen(true)}
      >
        {t("teach.attachments.courseTitle")}
      </ModernButton>
    </>
  ) : null;
}
```

Thêm drawer sau drawer Backup (sau dòng 1248):

```tsx
{
  /* ── Tệp của khoá học (D-329) ──
          Phạm vi KHÓA: lessonId = null. Những tệp này hiện ở nhóm "Tệp của khoá
          học" trong tab Tệp của MỌI bài, nên syllabus không bị chôn ở Bài 1. */
}
<ModernFormDrawer
  open={filesOpen}
  onClose={() => setFilesOpen(false)}
  title={t("teach.attachments.courseTitle")}
  footer={
    <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
      <Button variant="outlined" onClick={() => setFilesOpen(false)}>
        {t("common.close")}
      </Button>
    </Stack>
  }
>
  <AttachmentManager courseId={course.id} lessonId={null} />
</ModernFormDrawer>;
```

> **Kiểm tra trước:** `FileIcon` đã được import trong `CourseEditor.tsx` chưa — nếu chưa, thêm vào
> import từ `@/components/icons`.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/CourseEditor.attachments.test.tsx`
Expected: PASS cả 3 case.

- [ ] **Step 5: Chạy lại test CourseEditor cũ**

Run: `npx vitest run src/app/teach/components/CourseEditor`
Expected: PASS (trừ save-flow flaky đã biết).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.attachments.test.tsx
git add src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.attachments.test.tsx
git commit -m "feat(attachments): drawer tep cap khoa hoc trong CourseEditor (D-329)"
```

---

### Task 14: Backup & Restore — đừng để mất tệp im lặng

**Files:**

- Modify: `src/lib/course-backup-schema.ts:79-99` (lesson) + schema gốc dòng ~124-133
- Modify: `src/lib/course-backup-export.ts:110-125`
- Modify: `src/lib/course-backup-restore.ts` (vùng tạo lesson ~dòng 175-195)
- Test: `src/lib/course-backup-schema.test.ts`, `src/lib/course-backup-export.test.ts`,
  `src/lib/course-backup-restore.test.ts`

**Vì sao bắt buộc:** `backupLessonSchema` là `.strict()` và **không** có `attachments`, nên hôm nay
backup → restore sẽ **mất sạch tệp đính kèm mà không báo lỗi gì**. Đây là mất dữ liệu im lặng.

**Ghi rõ giới hạn có chủ đích:** backup **không copy bits R2** — nó lưu `r2Key` và restore trỏ lại
đúng object cũ, y như `videoUrl`/`audioUrl` hôm nay (`course-backup-schema.ts:88-89`). Hệ quả:
restore vào **cùng khoá** thì hoạt động; file backup **không** phải bản lưu trữ độc lập.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/course-backup-schema.test.ts`:

```ts
it("chấp nhận tệp đính kèm ở cấp bài học", () => {
  const backup = makeBackup({
    lessonOverrides: {
      attachments: [
        {
          id: "a1",
          name: "Syllabus",
          fileName: "syllabus.pdf",
          r2Key: "courses/c1/attachments/abc.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
          sortOrder: 0,
        },
      ],
    },
  });
  expect(courseBackupSchema.safeParse(backup).success).toBe(true);
});

it("chấp nhận tệp cấp khoá học ở gốc file", () => {
  const backup = makeBackup({});
  backup.courseAttachments = [
    {
      id: "a2",
      name: "Nội quy",
      fileName: "nq.pdf",
      r2Key: "courses/c1/attachments/def.pdf",
      mime: "application/pdf",
      sizeBytes: 2048,
      sortOrder: 0,
    },
  ];
  expect(courseBackupSchema.safeParse(backup).success).toBe(true);
});

it("file backup cũ (không có khoá attachments) vẫn parse được", () => {
  const backup = makeBackup({});
  delete backup.courseAttachments;
  expect(courseBackupSchema.safeParse(backup).success).toBe(true);
});
```

Thêm vào `src/lib/course-backup-restore.test.ts`:

```ts
it("khôi phục tệp đính kèm của bài học", async () => {
  // dựng backup có 1 lesson kèm 1 attachment; chạy restore
  expect(asMock(tx.lessonAttachment.createMany)).toHaveBeenCalled();
});

it("xoá tệp cũ của khoá trước khi tạo lại — tránh vi phạm unique r2Key", async () => {
  expect(asMock(tx.lessonAttachment.deleteMany)).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ courseId: expect.any(String) }) }),
  );
});
```

> `makeBackup` / `tx`: **đọc hai file test đó trước** và dùng lại helper sẵn có. Không tự bịa.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/course-backup-schema.test.ts src/lib/course-backup-restore.test.ts`
Expected: FAIL — `.strict()` từ chối khoá `attachments`.

- [ ] **Step 3: Thêm vào schema**

Trong `src/lib/course-backup-schema.ts`, thêm trước `backupLessonSchema`:

```ts
/**
 * Tệp đính kèm trong file backup (D-329).
 *
 * LƯU Ý QUAN TRỌNG: chỉ lưu `r2Key`, KHÔNG lưu bits. Restore trỏ lại đúng object
 * R2 cũ — giống cách videoUrl/audioUrl vẫn làm. Nghĩa là file backup KHÔNG phải
 * bản lưu trữ độc lập: xoá object trên R2 thì bản restore cũng mất tệp. Đổi lại
 * backup vẫn nhẹ (JSON) thay vì phình thành archive vài trăm MB.
 */
const backupAttachmentSchema = z
  .object({
    id,
    name: z.string().trim().min(1),
    fileName: z.string().trim().min(1),
    r2Key: z.string().trim().min(1),
    mime: z.string().trim().min(1),
    sizeBytes: z.number().int().nonnegative(),
    sortOrder: z.number().int(),
  })
  .strict();
```

Thêm vào `backupLessonSchema` (sau `assignment`):

```ts
    // `.optional()`: file backup tạo trước D-329 không có khoá này.
    attachments: z.array(backupAttachmentSchema).max(50).optional(),
```

Thêm vào `courseBackupSchema` (sau `modules`):

```ts
    // Tệp cấp khoá học (lessonId = null). Optional vì backup cũ không có.
    courseAttachments: z.array(backupAttachmentSchema).max(50).optional(),
```

- [ ] **Step 4: Xuất trong export**

Trong `src/lib/course-backup-export.ts`, thêm `attachments` vào `select`/`include` của lessons và
map vào `CourseBackupLesson`; thêm truy vấn tệp cấp khoá và đưa vào object trả về:

```ts
      courseAttachments: await prisma.lessonAttachment.findMany({
        where: { courseId, lessonId: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          name: true,
          fileName: true,
          r2Key: true,
          mime: true,
          sizeBytes: true,
          sortOrder: true,
        },
      }),
```

- [ ] **Step 5: Khôi phục trong restore**

Trong `src/lib/course-backup-restore.ts`, trong transaction, **trước** khi tạo lại module/lesson:

```ts
// Tệp đính kèm: xoá hết của khoá rồi tạo lại từ file. Xoá trước là BẮT BUỘC
// — `r2Key` là unique, nên tạo lại một row cùng key khi row cũ còn sống sẽ
// P2002. Chỉ xoá ROW, KHÔNG xoá object R2: file backup trỏ lại đúng object
// đó, xoá bits là tự phá bản restore của chính mình.
await tx.lessonAttachment.deleteMany({ where: { courseId } });
```

Và sau khi tạo lesson xong, tạo lại attachment:

```ts
const attachmentRows = [
  ...(backup.courseAttachments ?? []).map((a) => ({ ...a, lessonId: null })),
  ...backup.modules.flatMap((m) =>
    m.lessons.flatMap((l) => (l.attachments ?? []).map((a) => ({ ...a, lessonId: l.id }))),
  ),
].map((a) => ({
  id: a.id,
  courseId,
  lessonId: a.lessonId,
  name: a.name,
  fileName: a.fileName,
  r2Key: a.r2Key,
  mime: a.mime,
  sizeBytes: a.sizeBytes,
  sortOrder: a.sortOrder,
  ownerId,
}));
if (attachmentRows.length > 0) {
  await tx.lessonAttachment.createMany({ data: attachmentRows });
}
```

> **Kiểm tra trước:** đọc `course-backup-restore.ts` để biết `ownerId` có sẵn trong scope chưa (và
> tên biến thật của nó); nếu chưa, lấy từ course đang restore. Cũng xác nhận thứ tự: attachment của
> bài phải tạo **sau** khi lesson đã tồn tại, vì có FK.

- [ ] **Step 6: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/course-backup`
Expected: PASS toàn bộ.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/course-backup-schema.ts src/lib/course-backup-export.ts src/lib/course-backup-restore.ts src/lib/course-backup-schema.test.ts src/lib/course-backup-restore.test.ts
git add src/lib/course-backup-schema.ts src/lib/course-backup-export.ts src/lib/course-backup-restore.ts src/lib/course-backup-schema.test.ts src/lib/course-backup-restore.test.ts src/lib/course-backup-export.test.ts
git commit -m "feat(attachments): backup + restore giu tep dinh kem (D-329)"
```

---

### Task 15: Kiểm tra toàn cục + Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append `DECISIONS[]`)

- [ ] **Step 1: Lint + build**

```bash
npm run lint
npm run build
```

Expected: cả hai xanh. Nếu type lỗi ở route cũ, xoá `.next` rồi build lại.

- [ ] **Step 2: Chạy toàn bộ test**

```bash
npm test
npm run test:features
```

Expected: 0 đỏ (mốc D-296: mọi đỏ từ nay là của nhánh đang làm; save-flow flaky đã biết thì xác
nhận nó đỏ cả trước thay đổi).

- [ ] **Step 3: Tự soi như QA khó tính — đủ 4 vai + hành vi ẩn**

Đi qua checklist, ghi lại kết luận vào phần "Nợ kỹ thuật" dưới đây nếu phát hiện thêm:

- `student` đã ghi danh, module mở → thấy tab Tệp, tải được cả 2 nhóm.
- `student`, module **khoá** → rail không render; gọi thẳng route download → **403**.
- `student` chỉ được **mời** (khoá PRIVATE) → `canViewContent` false → **403**.
- **khách** có share-link → **403** (chốt ở `canDownloadAttachment`).
- `teacher` owner → upload/xoá/đổi tên được ở cả 2 phạm vi; hạn mức theo tier của mình.
- **co-teacher ACCEPTED** → upload được cho **bài**; hạn mức đọc theo tier **owner** (không phải
  của mình); nút cấp khoá bị ẩn ở UI nhưng API vẫn cho — đã ghi nhận là chủ đích.
- `admin` → bỏ qua hạn mức tệp + quota; ghi/xoá ở mọi khoá.
- Double-click dropzone khi đang upload → `disabled={uploading}` chặn.
- Upload 5 tệp, tệp thứ 3 lỗi → `break` dừng vòng, 2 tệp đầu **đã** vào danh sách (không rollback —
  chủ đích, tệp đã lên R2 thật rồi).
- Xoá bài học → row attachment cascade mất → quota **đúng**, bits R2 rò (chủ đích, đã ghi).

- [ ] **Step 4: Append Decision Log**

`Edit` phần đuôi `];` của `DECISIONS[]` trong `docs/changelogs.html`, thêm:

```js
,{ "id":"D-329", "date":"2026-08-05", "decision":"**Tệp đính kèm bài học & khoá học (Moodle-parity).** Giáo viên upload tài liệu (pdf/docx/pptx/xlsx/zip/ảnh) cho **từng bài** và cho **cả khoá**; học sinh tải về ở tab “Tệp” của rail phải, chia **2 nhóm** “Tệp của bài này” + “Tệp của khoá học”. Bảng riêng `LessonAttachment` (`lessonId = null` ⇒ cấp khoá), **không** dùng `MediaAsset`/`MediaKind.DOCUMENT`. Upload **presigned PUT 2 bước**: presign không ghi DB, row chỉ sinh sau khi server xác nhận object có thật trên R2 (`objectExists`) — nên upload dở dang không để lại bản ghi ăn quota, và bits **không** đi qua route handler (khuôn `submissions/upload` nạp cả file vào RAM sẽ OOM với pptx lớn). Download qua `GET /api/attachments/[id]/download` → kiểm quyền → **302** sang presigned GET 5 phút kèm `Content-Disposition: attachment`. Hạn mức mỗi tệp = key mới `lesson_attachment_max_mb` (free 10 / premium 50 / ultra 200), resolve trên tier **course OWNER**; **không** có boolean gate — đính kèm là thứ khách so trực tiếp với Moodle. Bật cho **cả 6 loại bài** kể cả QUIZ: giáo viên toàn quyền trong khoá của mình, nền tảng chỉ dựng khung.", "notes":"**TUYỆT ĐỐI không serve qua public R2 domain** (`publicUrlFor`): domain đó chỉ có bảo mật “unlisted URL” (`cloudflare-bucket.ts:151-153`), một link lọt ra là mất trắng tài liệu. Ba chốt bảo mật: (1) `canDownloadAttachment` **bắt buộc đăng nhập** — khách share-link xem được bài nhưng KHÔNG tải được tệp, vì khoá PUBLIC thì `canViewContent` đúng cả với khách; (2) tệp gắn bài bị che khi **module khoá**, đúng như `audioUrl`/`audioTranscript` (`get-course-player.ts:228-237`) — không thì đính kèm thành cửa sau đọc module chưa mở; (3) allowlist khớp **cả MIME lẫn đuôi file** vì `File.type` do client gửi, và **loại hẳn** `text/html`+`image/svg+xml`. `contentDispositionAttachment()` dùng RFC 5987 `filename*=UTF-8''` — tên tiếng Việt nhét thô vào `filename=\"…\"` là header không hợp lệ và một dấu `\"` làm vỡ header; **bug này đang tồn tại** ở `getSubmissionFileUrl` (`submission-content.ts`), CỐ Ý chưa sửa vì ngoài phạm vi. **Hệ quả bắt buộc của việc chọn bảng riêng:** `usedBytesForOwner` phải cộng cả `lessonAttachment`, bỏ quên thì tệp không tính vào `storage_max_mb` và giáo viên free upload PDF vô hạn. Backup/restore **phải** kèm attachment — `backupLessonSchema` là `.strict()` nên thiếu khoá này là **mất dữ liệu im lặng**; backup chỉ lưu `r2Key`, KHÔNG copy bits (giống videoUrl/audioUrl) nên file backup không phải bản lưu trữ độc lập. Xoá bài ⇒ row cascade mất ⇒ quota đúng nhưng **bits R2 rò** — chấp nhận có ý thức (không lệch quota, không rò dữ liệu vì key không đoán được). Nút “Tệp của khoá học” ẩn với co-teacher cho gọn UI nhưng API vẫn cho ghi — chênh lệch client/server **có chủ đích**, không phải rào bảo mật.", "tags":["Authoring","Learning","Entitlements","Security"] }
```

- [ ] **Step 5: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: D-329 tep dinh kem bai hoc va khoa hoc"
```

---

## Nợ kỹ thuật ghi nhận có ý thức (KHÔNG làm trong plan này)

1. **`getSubmissionFileUrl` vẫn nội suy tên file thô** vào `Content-Disposition`
   (`src/utils/submission-content.ts`) ⇒ tên tiếng Việt sai và tên chứa `"` làm vỡ header. Sửa được
   trong 1 dòng bằng `contentDispositionAttachment` (Task 3) nhưng chạm đường **bài nộp** — cần
   test riêng cho 4 vai, để đợt sau.
2. **`ALLOWED_MIME` bị nhân đôi** giữa `submissions/upload/route.ts` và `attachment-mime.ts`. Cố ý:
   gộp lại là đổi hành vi đường submission.
3. **Bits R2 rò khi xoá bài/khoá** (cascade xoá row, không xoá object). Không lệch quota. Cần một
   script dọn rác định kỳ nếu chi phí lưu trữ thành vấn đề.
4. **Không có thư viện tệp dùng lại** (hệ quả của quyết định D — bảng riêng): gắn cùng một
   syllabus.pdf vào 2 bài = 2 lần upload = 2 object = tính quota 2 lần. Nếu giáo viên phản hồi về
   việc này, đường nâng cấp là thêm `MediaKind.DOCUMENT` và trỏ `LessonAttachment` sang `MediaAsset`.
5. **Không có sắp xếp kéo-thả** cho tệp: `sortOrder` đã có cột nhưng UI chỉ tạo theo thứ tự upload.
6. **Không có hạn mức SỐ LƯỢNG tệp** mỗi bài/khoá — chỉ chặn kích cỡ mỗi tệp + tổng quota. Một
   giáo viên có thể gắn 500 tệp nhỏ vào một bài. Thêm `max(50)` ở backup schema nhưng **không** ở
   route; nếu muốn chặn thật thì thêm một key registry nữa.

## Self-Review

**Spec coverage** — 5 quyết định của owner:

- (A) 2 nhóm → Task 9 (`courseAttachments` không chịu lock), Task 10 (`AttachmentList` 2 nhóm),
  Task 13 (drawer cấp khoá). ✅
- (B) presigned, không public domain → Task 4 (không có `publicUrlFor`), Task 8 (302 + no-store). ✅
- (C) `lesson_attachment_max_mb` → Task 2 (registry+seed+i18n+backfill), Task 5 (enforce theo owner
  tier), Task 11 (`useOwnerLimit` ở client). ✅
- (D) bảng riêng → Task 1, **kèm** sửa `usedBytesForOwner`. ✅
- (E) cả 6 loại bài → Task 12 (`it.each` cả 6 loại, panel ở vùng dùng chung). ✅

**Landmine đã nêu ở đánh giá → đều có task:** presigned PUT (T4/T5), escape filename (T3),
allowlist MIME+đuôi (T3), backup mất dữ liệu (T14), rò R2 khi xoá (T7 + nợ #3), guest/preview (T8),
module lock (T8/T9), quota (T1), test 4 vai (T15 checklist + test từng route).

**Placeholder scan:** không còn "TBD"/"xử lý lỗi phù hợp"/"tương tự Task N". Bốn chỗ cố ý yêu cầu
**đọc file trước khi code** thay vì đoán (fixture `makeLesson`/`makeCourse`/`makeBackup`, chữ ký
`jsonError(…, { field })`, `applyError`/`useOwnerLimit`, `lesson.courseId`, `ownerId` trong
restore) — đây là chỉ dẫn _chống bịa code_ theo `CLAUDE.md`, không phải placeholder.

**Type consistency:** `PlayerAttachment` (T9) dùng nhất quán ở T10; `AttachmentDto` của route (T6)
và của `AttachmentManager` (T11) cùng field và **cùng không có `r2Key`**;
`canDownloadAttachment(attachment, user)` khai ở T8 và gọi đúng thứ tự tham số ở route;
`buildAttachmentKey({courseId, ext})` khai T4 gọi đúng T5; `contentDispositionAttachment` khai T3
dùng ở T4.
