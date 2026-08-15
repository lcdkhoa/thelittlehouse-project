# Media trash — Phase C (body index) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this
> plan task-by-task (Inline Execution — `CLAUDE.md` forbids subagent-driven execution for this repo).
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the image usage count honest by indexing media references that live outside SQL
columns — the lesson body (Tiptap block JSON on R2) and the JSONB-only media inside
`Question.data` / `BankQuestion.data` — so `usageComplete` becomes a real fuse and the "unused only"
filter can finally be opened for images.

**Architecture:** A separate index table `MediaBodyRef` keyed by a normalised `usageKey`. Nothing
ever transforms the block JSON — the doc is read, keys are extracted, and the index is rewritten
next to it. Refs may be written before the `MediaAsset` row exists (`assetId = null`) and are joined
up later by `createMediaAsset` (late binding). Two nullable stamp columns
(`Lesson.bodyIndexedAt`, `BankQuestion.indexedAt`) are the fuse: while any row in the owner's scope
is unstamped, the platform refuses to say "not used".

**Tech Stack:** Next.js 16 App Router route handlers, Prisma 7 + PostgreSQL (schema `littlehouse`),
Vitest, `tsx` for the backfill script.

## Global Constraints

- Branch: continue on **`feat/media-trash-phase-a`** (owner decision 2026-08-08). Do **not** cut a
  new branch, do not merge to master mid-plan.
- **Never transform block JSON, anywhere.** `GET /api/lessons/[id]/content` is the BlockEditor's
  loader (`BlockEditor.tsx:75`) and `PUT` is its autosave writer (`:123`) — a transform on the read
  path is pinned to R2 by autosave and destroys the original URL. The index is a separate table.
- `prisma migrate dev` **does not work here** (shadow DB lacks Supabase's `auth` schema). Hand-author
  `prisma/migrations/<ts>_<name>/migration.sql`, then `npm run db:migrate:deploy`. After editing
  `prisma/schema.prisma`, run `npm run db:generate` before relying on client types.
- Commit author `lcdkhoa <lcdkhoa@hotmail.com>`, **no** `Co-Authored-By:` trailer.
- Multi-line commit messages: `git commit -F <file>` (here-strings are PowerShell-only and corrupt
  the subject under Bash).
- Prettier on **changed files only** (`npx prettier --write <files>`). **Never** `npm run format`.
- Every user-visible string gets an i18n key in **both** `src/i18n/messages/vi.ts` and
  `src/i18n/messages/en.ts` (D-200).
- Tests: bug fixes get a **red test first**; ~70% coverage on new code (D-234); role behaviour
  covered for **all four roles** where a unit branches on role — student ⇒ 403,
  co-teacher ACCEPTED ⇒ 404 (media scope is hard-scoped by `ownerId`), owner ⇒ OK, admin ⇒ bypass.
- `src/lib/**/*.test.ts` runs in the **node** environment; anything touching the DOM needs a
  `@vitest-environment jsdom` docblock.
- `prismaMock` is a lazy proxy: an un-mocked model method returns `undefined`, **not** `[]`. Any new
  query added to `countUsage` / `findUsage` must be added to the `mockNoAudioRefs` /
  `mockNoImageRefs` helpers in `src/lib/media-usage.test.ts`.
- Error-envelope extras live under `details` (`api-helpers.ts:25`), e.g. `json.details.usedCount`.
- Any new `logAdminAction` action must be declared in `src/configs/admin-audit-actions.ts` (closed
  union — `tsc` goes red otherwise) plus `admin.audits.actions.<snake_case>` labels in vi + en.
  **This plan adds no new audit action.**
- Finish line: `npm run lint` + `npm run build` + full `npm test` green. Baseline for comparison:
  **645 files / 7238 tests green, 0 red**; `lint` still reports **9 pre-existing errors in
  `src/components/icons/*.js`** which are old debt on master, not this branch's.

---

## Deviations from the spec (read before Task 1)

The spec's §7 is directionally right but three details do not survive contact with the code. Each is
implemented as written below, and each must be recorded in the Decision Log entry (Task 15).

1. **`MediaBodyRef` needs a `source` discriminator.** The spec's two uniques are
   `[lessonId, usageKey]` and `[bankQuestionId, usageKey]`. But a lesson has **two independent**
   ref sources that both anchor on `lessonId`: its reading body (R2 block JSON) and its quiz's
   JSONB media. With one unique per lesson, saving the quiz would `deleteMany({lessonId})` and wipe
   the body's refs (and vice versa). Fix: a non-null `source` column (`"BODY" | "QUIZ" | "BANK"`),
   unique `[lessonId, source, usageKey]` + `[bankQuestionId, usageKey]`. The NULL-vs-NULL reasoning
   in the spec still holds and is why these stay **two** constraints, not one three-column one.
2. **The JSONB-only media set is wider than "classification cards".** Verified in
   `src/lib/validation.ts`: `data.pairs[].leftMedia.url` / `.rightMedia.url` (`:498-505`),
   `data.classification.cards[].mediaUrl` (`:570-582`), and — because a GROUP child's options live
   **inline in JSON, not in `QuestionOption`** (`:629-630`) — `data.group.children[].options[].mediaUrl`
   plus each child's own `data.pairs` / `data.classification`. All of these are indexed.
   **Deliberately NOT indexed:** top-level `Question.mediaUrl` and `QuestionOption.mediaUrl` — phase B
   already counts those from SQL columns (`media-usage.ts:158-177`), so indexing them too would
   double-count.
3. **The body index also covers `videoEmbed`, not just images.** `VideoNode`
   (`src/components/BlockEditor/extensions/VideoNode.tsx:26-35`) stores a free-form `url`, so an R2
   audio/video URL pasted into a body block is a real reference that today nothing counts — and
   `usedMediaKeys` currently claims AUDIO is fully known. Indexing it closes a genuine
   "0 is a lie ⇒ purge eats the file" hole for the same walk. The image-only sidecar
   (`collectImageUrls` → `findTrashedImageUrls`) is left **untouched**: only images get a
   placeholder, so widening it would change phase A behaviour.

Two known, deliberate non-goals, to be stated in the Decision Log:

- `POST /api/media/assets/[id]/replace` re-points SQL columns (`replace/route.ts:79`) but cannot
  re-point a URL living inside an R2 body. After this plan it also does not re-point `MediaBodyRef`
  rows. Replace is IMAGE-forbidden (`replace/route.ts:49`), so the exposure is a video/audio URL
  pasted into a `videoEmbed` block. Left alone: fixing it means rewriting body JSON, which
  invariant #2 forbids.
- Cross-owner references (real: restore copies `mediaUrl` verbatim) are **counted** but the fuse is
  **owner-scoped**, so an unindexed lesson in someone else's course can still under-count. Only the
  backfill closes that; there is no cheap query that fixes it.

---

## File Structure

**Created**

| File                                                             | Responsibility                                                                         |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/lib/media-usage-key.ts`                                     | `mediaUsageKey(urlOrKey)` — the ONE place a URL becomes an index key. Pure, no DB.     |
| `src/lib/media-usage-key.test.ts`                                | Its tests.                                                                             |
| `src/lib/media-ref-keys.ts`                                      | Pure extractors: keys from a block-JSON doc, keys from a question payload. No DB.      |
| `src/lib/media-ref-keys.test.ts`                                 | Its tests.                                                                             |
| `src/lib/media-body-refs.ts`                                     | `syncBodyMediaRefs(anchor, urls)` — the only writer of `media_body_refs`. server-only. |
| `src/lib/media-body-refs.test.ts`                                | Its tests (no-op guard, transaction, late binding).                                    |
| `scripts/backfill-media-body-refs.ts`                            | One-off resumable backfill (R2 bodies + quiz/bank JSONB + `MediaAsset.usageKey`).      |
| `scripts/backfill-media-body-refs.test.ts`                       | Tests for its pure planners.                                                           |
| `prisma/migrations/20260809120000_media_body_refs/migration.sql` | Hand-authored DDL.                                                                     |

**Modified**

| File                                                                      | Change                                                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                    | `MediaBodyRef` model; `MediaAsset.usageKey`; `Lesson.bodyIndexedAt`; `BankQuestion.indexedAt`; back-relations. |
| `src/lib/media-assets.ts`                                                 | Stamp `usageKey` on create; late-bind existing refs.                                                           |
| `src/lib/media-usage.ts`                                                  | Count refs; real `usageComplete` fuse; `usedMediaKeys` gains images.                                           |
| `src/app/api/lessons/[id]/content/route.ts`                               | Sync BODY refs + stamp `bodyIndexedAt` on PUT.                                                                 |
| `src/app/api/modules/[id]/lessons/route.ts`                               | Stamp `bodyIndexedAt` at lesson creation (an empty body provably has 0 refs).                                  |
| `src/app/api/lessons/[id]/quiz/route.ts`                                  | Sync QUIZ refs on PUT; **clear** them on DELETE.                                                               |
| `src/app/api/bank/questions/route.ts`                                     | Sync BANK refs + stamp `indexedAt` on create.                                                                  |
| `src/app/api/bank/questions/[id]/route.ts`                                | Sync BANK refs on update.                                                                                      |
| `src/app/api/bank/questions/import-json/route.ts`                         | Sync BANK refs + stamp for each imported row.                                                                  |
| `src/app/api/bank/questions/import-docx/route.ts`                         | Sync BANK refs + stamp for each imported row.                                                                  |
| `src/lib/course-backup-restore.ts`                                        | Sync BODY + QUIZ refs and stamp, after the transaction commits.                                                |
| `src/app/api/media/assets/route.ts`                                       | Open `unusedOnly` for IMAGE behind the fuse; return `indexIncomplete`.                                         |
| `src/app/teach/multimedia/MediaManager.tsx`                               | Notice when the fuse is open and "unused only" is on.                                                          |
| `src/components/Media/MediaLibraryPicker.tsx`                             | Restore the "unused only" group for images.                                                                    |
| `src/i18n/messages/{vi,en}.ts`                                            | New notice string.                                                                                             |
| `package.json`                                                            | `db:backfill:media-refs` script.                                                                               |
| `docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md` | Status + the three deviations.                                                                                 |
| `docs/changelogs.html`                                                    | `D-353`.                                                                                                       |

---

### Task 1: `mediaUsageKey` — the normalised index key

**Files:**

- Create: `src/lib/media-usage-key.ts`
- Test: `src/lib/media-usage-key.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `mediaUsageKey(urlOrKey: string | null | undefined): string | null`.

**Why it exists:** the same image can enter the system under two different URLs — the "direct URL"
tab of `ImagePickerDialog` (`src/components/Media/ImagePickerDialog.tsx`, `tab === 1` at `:130`) and
`ImageNode`'s `parseHTML: [{ tag: "img[src]" }]` (`ImageNode.tsx:389-391`, i.e. pasting HTML from
outside). The canonical upload path is exact — `upload-image/route.ts:58` stores `result.secure_url`
and `ImageNode` embeds that same string — so normalisation only has to rescue the hand-pasted cases.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/media-usage-key.test.ts
import { describe, expect, it } from "vitest";
import { mediaUsageKey } from "./media-usage-key";

describe("mediaUsageKey", () => {
  it("rút public_id từ secure_url của Cloudinary (đường upload chuẩn)", () => {
    expect(
      mediaUsageKey("https://res.cloudinary.com/demo/image/upload/v1754000000/courses/123-anh.png"),
    ).toBe("courses/123-anh");
  });

  it("URL có transformation ra CÙNG một khoá — đây là lý do hàm này tồn tại", () => {
    const plain = "https://res.cloudinary.com/demo/image/upload/v1754000000/courses/123-anh.png";
    const sized =
      "https://res.cloudinary.com/demo/image/upload/w_300,c_fill,f_auto/v1754000000/courses/123-anh.png";
    expect(mediaUsageKey(sized)).toBe(mediaUsageKey(plain));
  });

  it("giữ public_id có dấu chấm bên trong, chỉ cắt phần mở rộng cuối", () => {
    expect(
      mediaUsageKey("https://res.cloudinary.com/demo/image/upload/v1/courses/123-a.b.png"),
    ).toBe("courses/123-a.b");
  });

  it("KHÔNG cắt nhầm thư mục trông giống transformation khi không có đoạn version", () => {
    // `my_folder` khớp `<chữ>_<gì đó>` nhưng `my` không phải khoá transformation
    // của Cloudinary ⇒ phải giữ. Cắt nhầm = khoá của doc lệch khoá của asset =
    // ảnh đang dùng bị báo "Chưa dùng" ⇒ mất ảnh.
    expect(mediaUsageKey("https://res.cloudinary.com/demo/image/upload/my_folder/anh.png")).toBe(
      "my_folder/anh",
    );
  });

  it("URL không phải Cloudinary giữ nguyên (đã trim)", () => {
    expect(mediaUsageKey("  https://cdn.example.com/a/b.mp3  ")).toBe(
      "https://cdn.example.com/a/b.mp3",
    );
  });

  it("rỗng / null / không phải chuỗi ⇒ null (nơi gọi lọc bỏ)", () => {
    expect(mediaUsageKey(null)).toBeNull();
    expect(mediaUsageKey(undefined)).toBeNull();
    expect(mediaUsageKey("   ")).toBeNull();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/media-usage-key.test.ts`
Expected: FAIL — `Failed to resolve import "./media-usage-key"`.

- [ ] **Step 3: Implement**

```ts
// src/lib/media-usage-key.ts
/**
 * Khoá chuẩn hoá của một tham chiếu media (spec 2026-08-08 §7).
 *
 * MỘT nơi duy nhất biến URL thành khoá index — `MediaBodyRef.usageKey` và
 * `MediaAsset.usageKey` phải luôn được tính bằng hàm này, nếu không hai bên lệch
 * khoá và ảnh đang dùng sẽ bị báo "Chưa dùng" ⇒ vào được thùng rác ⇒ mất.
 *
 * Không `server-only`: script backfill chạy dưới tsx cũng dùng.
 */

// Khoá transformation của Cloudinary — danh sách ĐÓNG, cố ý. Nhận diện bằng
// mẫu `<chữ>_<giá trị>` chung sẽ nuốt nhầm một thư mục tên `my_folder`, và cắt
// nhầm là lệch khoá theo hướng NGUY HIỂM (báo chưa dùng cho ảnh đang dùng).
const TRANSFORM_KEYS = "a|ar|b|bo|c|co|d|dl|dn|dpr|e|f|fl|fn|g|h|if|l|o|p|pg|q|r|so|t|u|vc|w|x|y|z";
const TRANSFORM_PART = new RegExp(`^(?:${TRANSFORM_KEYS})_[^/]+$`);
const CLOUDINARY = /^https?:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video|raw)\/upload\/(.+)$/;

const isTransformSegment = (seg: string): boolean =>
  seg.split(",").every((part) => TRANSFORM_PART.test(part));

export function mediaUsageKey(urlOrKey: string | null | undefined): string | null {
  if (typeof urlOrKey !== "string") return null;
  const trimmed = urlOrKey.trim();
  if (!trimmed) return null;

  const match = CLOUDINARY.exec(trimmed);
  if (!match) return trimmed;

  // Sau `upload/`: [transformation…]/[v<số>/]<public_id>.<đuôi>
  const segments = match[1].split("/").filter(Boolean);
  // secure_url của chính ta LUÔN có đoạn version (`upload-image/route.ts:58` lưu
  // `result.secure_url`), nên nhánh này là nhánh tất định cho ảnh mình upload.
  const versionAt = segments.findIndex((s) => /^v\d+$/.test(s));
  const rest =
    versionAt >= 0 ? segments.slice(versionAt + 1) : segments.filter((s) => !isTransformSegment(s));

  const publicId = rest.join("/");
  if (!publicId) return trimmed;
  return publicId.replace(/\.[a-z0-9]+$/i, "");
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-usage-key.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-usage-key.ts src/lib/media-usage-key.test.ts
git add src/lib/media-usage-key.ts src/lib/media-usage-key.test.ts
git commit -m "feat(media): khoá chuẩn hoá cho index tham chiếu media"
```

---

### Task 2: Schema + hand-authored migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260809120000_media_body_refs/migration.sql`

**Interfaces:**

- Produces: model `MediaBodyRef` (Prisma client accessor `prisma.mediaBodyRef`), columns
  `MediaAsset.usageKey`, `Lesson.bodyIndexedAt`, `BankQuestion.indexedAt`, and relations
  `MediaAsset.bodyRefs`, `Lesson.bodyRefs`, `BankQuestion.bodyRefs`. The relation name **`bodyRefs`
  on `MediaAsset`** is what Task 13's `bodyRefs: { none: {} }` filter depends on.

- [ ] **Step 1: Add the model + columns to `prisma/schema.prisma`**

Add the new model next to `MediaAsset`:

```prisma
/// Lượt dùng ở những chỗ SQL không đọc được (spec 2026-08-08 §7): thân bài học
/// (block JSON trên R2) và media nằm trong JSONB `Question.data`/`BankQuestion.data`.
///
/// `source` KHÔNG có trong spec nhưng bắt buộc: một bài học có HAI nguồn ref cùng
/// neo vào `lessonId` (thân bài + quiz của nó). Thiếu cột này, lưu quiz sẽ
/// `deleteMany({lessonId})` và xoá sạch ref của thân bài, và ngược lại.
///
/// HAI unique riêng, KHÔNG phải một unique gộp: trong Postgres `NULL != NULL`,
/// nên một unique chứa cả hai anchor sẽ cho chèn trùng đúng lúc một anchor là
/// NULL — tức là luôn. Mỗi ref chỉ có một anchor non-null.
model MediaBodyRef {
  id             String        @id @default(cuid())
  lessonId       String?
  lesson         Lesson?       @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  bankQuestionId String?
  bankQuestion   BankQuestion? @relation(fields: [bankQuestionId], references: [id], onDelete: Cascade)
  /// "BODY" (thân bài học) | "QUIZ" (JSONB của quiz bài học đó) | "BANK".
  source         String
  usageKey       String
  /// Điền sau (late binding): ảnh có thể được nhúng TRƯỚC khi có row MediaAsset.
  assetId        String?
  asset          MediaAsset?   @relation(fields: [assetId], references: [id], onDelete: SetNull)
  createdAt      DateTime      @default(now())

  @@unique([lessonId, source, usageKey])
  @@unique([bankQuestionId, usageKey])
  @@index([usageKey])
  @@index([assetId])
  @@map("media_body_refs")
  @@schema("littlehouse")
}
```

In `model MediaAsset`, after `purgeWarnedAt`:

```prisma
  /// Khoá chuẩn hoá (`mediaUsageKey`) để join với MediaBodyRef. Null cho VIDEO
  /// (Bunny không lưu url) và cho row cũ chưa qua backfill.
  usageKey      String?
  bodyRefs      MediaBodyRef[]
```

and add to its index block:

```prisma
  @@index([usageKey])
```

In `model Lesson`, beside `attachments`:

```prisma
  bodyRefs            MediaBodyRef[]
  /// Cầu chì của bất biến #5 (spec §3): null = CHƯA chứng minh được thân bài này
  /// có bao nhiêu tham chiếu ⇒ không được phép nói "Chưa dùng". Bài học tạo mới
  /// được đóng dấu ngay: thân rỗng thì chắc chắn 0 ref.
  bodyIndexedAt       DateTime?
```

In `model BankQuestion`, beside `options`:

```prisma
  bodyRefs    MediaBodyRef[]
  /// Cầu chì cho media nằm trong JSONB của câu hỏi ngân hàng (cùng vai trò với
  /// `Lesson.bodyIndexedAt`).
  indexedAt   DateTime?
```

- [ ] **Step 2: Write the migration SQL**

```sql
-- prisma/migrations/20260809120000_media_body_refs/migration.sql
-- Index tham chiếu media ngoài SQL (spec 2026-08-08 §7, pha C). Thuần cộng thêm:
-- ba cột nullable + một bảng mới, không đụng dữ liệu sẵn có.
--
-- HAI unique riêng chứ không phải một unique gộp: Postgres coi `NULL != NULL`,
-- nên một unique chứa cả `lessonId` và `bankQuestionId` sẽ vô hiệu ngay khi một
-- trong hai là NULL — mà mỗi ref luôn có đúng một anchor NULL.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "usageKey" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "bodyIndexedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."bank_questions" ADD COLUMN "indexedAt" TIMESTAMP(3);

CREATE INDEX "media_assets_usageKey_idx" ON "littlehouse"."media_assets"("usageKey");

CREATE TABLE "littlehouse"."media_body_refs" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT,
    "bankQuestionId" TEXT,
    "source" TEXT NOT NULL,
    "usageKey" TEXT NOT NULL,
    "assetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_body_refs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "media_body_refs_lessonId_source_usageKey_key"
    ON "littlehouse"."media_body_refs"("lessonId", "source", "usageKey");
CREATE UNIQUE INDEX "media_body_refs_bankQuestionId_usageKey_key"
    ON "littlehouse"."media_body_refs"("bankQuestionId", "usageKey");
CREATE INDEX "media_body_refs_usageKey_idx" ON "littlehouse"."media_body_refs"("usageKey");
CREATE INDEX "media_body_refs_assetId_idx" ON "littlehouse"."media_body_refs"("assetId");

ALTER TABLE "littlehouse"."media_body_refs"
    ADD CONSTRAINT "media_body_refs_lessonId_fkey"
    FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_body_refs"
    ADD CONSTRAINT "media_body_refs_bankQuestionId_fkey"
    FOREIGN KEY ("bankQuestionId") REFERENCES "littlehouse"."bank_questions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_body_refs"
    ADD CONSTRAINT "media_body_refs_assetId_fkey"
    FOREIGN KEY ("assetId") REFERENCES "littlehouse"."media_assets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
```

- [ ] **Step 3: Generate the client and apply**

```bash
npm run db:generate
npm run db:migrate:deploy
```

Expected: `db:generate` succeeds; `db:migrate:deploy` reports the migration applied.
If `db:migrate:deploy` fails on connectivity, STOP and ask the owner — do not hand-edit the DB.

- [ ] **Step 4: Prove the client sees the new model**

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | head -20
```

Expected: no error mentioning `mediaBodyRef`, `bodyIndexedAt`, `usageKey` or `indexedAt`.
(Note D-200: a stale `.next/dev/types` can make `tsc --noEmit` skip whole-repo semantic checks — if
the output is suspiciously empty, `rm -rf .next` first.)

- [ ] **Step 5: Commit**

```bash
npx prettier --write prisma/schema.prisma
git add prisma/schema.prisma prisma/migrations/20260809120000_media_body_refs
git commit -m "feat(media): bảng index tham chiếu + cầu chì bodyIndexedAt/indexedAt"
```

---

### Task 3: Pure key extractors (doc + question payload)

**Files:**

- Create: `src/lib/media-ref-keys.ts`, `src/lib/media-ref-keys.test.ts`

**Interfaces:**

- Consumes: `mediaUsageKey` from Task 1.
- Produces:
  - `collectBodyMediaUrls(doc: unknown): string[]` — `contentImage.src` + `videoEmbed.url`.
  - `collectQuestionMediaUrls(questions: unknown[]): string[]` — JSONB-only media.
  - `toUsageKeys(urls: (string | null | undefined)[]): string[]` — dedup + sort + normalise.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/media-ref-keys.test.ts
import { describe, expect, it } from "vitest";
import { collectBodyMediaUrls, collectQuestionMediaUrls, toUsageKeys } from "./media-ref-keys";

const doc = {
  type: "doc",
  content: [
    { type: "contentImage", attrs: { src: "https://cdn/x.png" } },
    {
      type: "callout",
      content: [
        { type: "contentImage", attrs: { src: "https://cdn/y.png" } },
        { type: "videoEmbed", attrs: { url: "https://cdn/clip.mp4" } },
      ],
    },
    { type: "contentImage", attrs: { src: "" } },
  ],
};

describe("collectBodyMediaUrls", () => {
  it("gom ảnh lồng sâu VÀ videoEmbed — URL trong thân bài là ref thật, không ai đếm", () => {
    expect(collectBodyMediaUrls(doc).sort()).toEqual([
      "https://cdn/clip.mp4",
      "https://cdn/x.png",
      "https://cdn/y.png",
    ]);
  });

  it("bỏ qua src rỗng và doc không phải object", () => {
    expect(collectBodyMediaUrls(null)).toEqual([]);
    expect(collectBodyMediaUrls("nope")).toEqual([]);
  });
});

describe("collectQuestionMediaUrls", () => {
  it("gom ĐỦ 3 ổ JSONB: thẻ classification, media của cặp matching, option inline của GROUP", () => {
    const questions = [
      {
        type: "CLASSIFICATION",
        data: { classification: { cards: [{ mediaUrl: "https://cdn/card.png" }, { text: "x" }] } },
      },
      {
        type: "MATCHING",
        data: {
          pairs: [
            { left: "a", right: "b", leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } },
            { left: "c", right: "d", rightMedia: { url: "https://cdn/r.png", kind: "IMAGE" } },
          ],
        },
      },
      {
        type: "GROUP",
        data: {
          group: {
            children: [
              { type: "SINGLE_CHOICE", options: [{ mediaUrl: "https://cdn/opt.png" }, {}] },
              {
                type: "MATCHING",
                data: { pairs: [{ leftMedia: { url: "https://cdn/child.png" } }] },
              },
            ],
          },
        },
      },
    ];
    expect(collectQuestionMediaUrls(questions).sort()).toEqual([
      "https://cdn/card.png",
      "https://cdn/child.png",
      "https://cdn/l.png",
      "https://cdn/opt.png",
      "https://cdn/r.png",
    ]);
  });

  it("KHÔNG gom mediaUrl cấp trên của câu hỏi/option — pha B đã đếm từ cột SQL", () => {
    // Gom cả hai nơi = đếm đôi: `countUsage` cộng cả groupBy trên cột SQL lẫn ref.
    const questions = [
      {
        type: "SINGLE_CHOICE",
        mediaUrl: "https://cdn/q.png",
        options: [{ mediaUrl: "https://cdn/o.png" }],
      },
    ];
    expect(collectQuestionMediaUrls(questions)).toEqual([]);
  });

  it("chịu được payload rác mà không ném", () => {
    expect(collectQuestionMediaUrls([null, 3, { data: null }] as unknown[])).toEqual([]);
  });
});

describe("toUsageKeys", () => {
  it("chuẩn hoá, khử trùng và sắp xếp (thứ tự ổn định để so tập khoá)", () => {
    expect(
      toUsageKeys([
        "https://res.cloudinary.com/d/image/upload/w_10/v1/courses/a.png",
        "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
        null,
        "  ",
        "https://cdn/b.mp3",
      ]),
    ).toEqual(["courses/a", "https://cdn/b.mp3"]);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/media-ref-keys.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/media-ref-keys.ts
import { mediaUsageKey } from "@/lib/media-usage-key";

/**
 * Rút URL media để dựng index (spec 2026-08-08 §7).
 *
 * KHÔNG `server-only`: script backfill chạy dưới tsx cũng gọi.
 *
 * Không hàm nào ở đây được phép SỬA doc/payload — chỉ đọc. `doc-image-urls.ts`
 * (sidecar ảnh trong thùng rác) cố ý KHÔNG dùng chung: nó chỉ cần ảnh, còn index
 * cần cả `videoEmbed`, và nới nó ra sẽ đổi hành vi placeholder của pha A.
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/**
 * URL media nhúng trong block JSON: `contentImage.src` (`ImageNode.tsx:338-344`)
 * và `videoEmbed.url` (`VideoNode.tsx:26-35`). `videoEmbed` có mặt vì nó nhận URL
 * tự do — dán URL audio/video R2 của chính mình vào đó là một ref thật mà tới
 * trước pha C KHÔNG chỗ nào đếm, nên `usedMediaKeys` vẫn khai audio là "đã soi hết".
 */
export function collectBodyMediaUrls(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (node: unknown): void => {
    if (!isObj(node)) return;
    const attrs = isObj(node.attrs) ? node.attrs : undefined;
    if (node.type === "contentImage") {
      const src = str(attrs?.src);
      if (src) out.add(src);
    }
    if (node.type === "videoEmbed") {
      const url = str(attrs?.url);
      if (url) out.add(url);
    }
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  };
  walk(doc);
  return [...out];
}

/** Media của một cặp MATCHING: `{ url, kind }` (matching-question.ts:35-45). */
function pairMediaUrls(data: unknown, out: Set<string>): void {
  if (!isObj(data)) return;
  const pairs = Array.isArray(data.pairs) ? data.pairs : [];
  for (const p of pairs) {
    if (!isObj(p)) continue;
    for (const side of ["leftMedia", "rightMedia"] as const) {
      const media = p[side];
      const url = isObj(media) ? str(media.url) : null;
      if (url) out.add(url);
    }
  }
  const classification = data.classification;
  const cards =
    isObj(classification) && Array.isArray(classification.cards) ? classification.cards : [];
  for (const c of cards) {
    const url = isObj(c) ? str(c.mediaUrl) : null;
    if (url) out.add(url);
  }
}

/**
 * Media nằm trong JSONB của một danh sách câu hỏi — tức những chỗ pha B KHÔNG
 * đọc được bằng SQL:
 *   • `data.classification.cards[].mediaUrl`      (validation.ts:570-582)
 *   • `data.pairs[].leftMedia/rightMedia.url`      (validation.ts:498-505)
 *   • `data.group.children[].options[].mediaUrl`   — option của con GROUP nằm
 *     INLINE trong JSON, KHÔNG có row `QuestionOption` (validation.ts:629-630)
 *   • cùng hai ổ trên, lặp lại bên trong mỗi con GROUP
 *
 * CỐ Ý BỎ QUA `mediaUrl` cấp câu hỏi và `options[].mediaUrl` cấp trên: pha B đã
 * đếm chúng từ cột SQL (`media-usage.ts:158-177`). Gom thêm ở đây là ĐẾM ĐÔI.
 */
export function collectQuestionMediaUrls(questions: unknown[]): string[] {
  const out = new Set<string>();
  for (const q of questions) {
    if (!isObj(q)) continue;
    pairMediaUrls(q.data, out);
    const group = isObj(q.data) ? q.data.group : undefined;
    const children = isObj(group) && Array.isArray(group.children) ? group.children : [];
    for (const child of children) {
      if (!isObj(child)) continue;
      const options = Array.isArray(child.options) ? child.options : [];
      for (const o of options) {
        const url = isObj(o) ? str(o.mediaUrl) : null;
        if (url) out.add(url);
      }
      pairMediaUrls(child.data, out);
    }
  }
  return [...out];
}

/** Chuẩn hoá + khử trùng + SẮP XẾP — thứ tự ổn định để so hai tập khoá. */
export function toUsageKeys(urls: (string | null | undefined)[]): string[] {
  const keys = new Set<string>();
  for (const u of urls) {
    const k = mediaUsageKey(u);
    if (k) keys.add(k);
  }
  return [...keys].sort();
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-ref-keys.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-ref-keys.ts src/lib/media-ref-keys.test.ts
git add src/lib/media-ref-keys.ts src/lib/media-ref-keys.test.ts
git commit -m "feat(media): rút khoá media từ thân bài học và JSONB câu hỏi"
```

---

### Task 4: `syncBodyMediaRefs` — the only writer of the index

**Files:**

- Create: `src/lib/media-body-refs.ts`, `src/lib/media-body-refs.test.ts`

**Interfaces:**

- Consumes: `toUsageKeys` (Task 3), `prisma`.
- Produces:

```ts
export type BodyRefAnchor =
  | { source: "BODY"; lessonId: string }
  | { source: "QUIZ"; lessonId: string }
  | { source: "BANK"; bankQuestionId: string };

export function syncBodyMediaRefs(
  anchor: BodyRefAnchor,
  urls: (string | null | undefined)[],
): Promise<boolean>; // true = đã ghi lại index; false = no-op
```

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/media-body-refs.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { syncBodyMediaRefs } from "./media-body-refs";

beforeEach(resetPrismaMock);

describe("syncBodyMediaRefs", () => {
  it("KHÔNG ghi gì khi tập khoá không đổi — autosave tối thiểu 3 giây", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "courses/a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, [
      "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
    ]);
    expect(wrote).toBe(false);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.mediaBodyRef.deleteMany).not.toHaveBeenCalled();
  });

  it("thứ tự URL khác nhau vẫn là CÙNG một tập ⇒ vẫn no-op", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "b" }, { usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, ["a", "b"]);
    expect(wrote).toBe(false);
  });

  it("ghi lại bằng deleteMany + createMany TRONG MỘT transaction, neo theo source", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ id: "m1", usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "QUIZ", lessonId: "l1" }, ["a", "b"]);

    expect(wrote).toBe(true);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "QUIZ" },
    });
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [
        { lessonId: "l1", source: "QUIZ", usageKey: "a", assetId: "m1" },
        { lessonId: "l1", source: "QUIZ", usageKey: "b", assetId: null },
      ],
    });
  });

  it("ref ghi được với assetId = null — ảnh có thể nhúng TRƯỚC khi có row MediaAsset", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    await syncBodyMediaRefs({ source: "BANK", bankQuestionId: "b1" }, ["x"]);
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ bankQuestionId: "b1", source: "BANK", usageKey: "x", assetId: null }],
    });
  });

  it("tập rỗng ⇒ chỉ deleteMany, KHÔNG createMany rỗng (câu SQL vô nghĩa)", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, []);
    expect(wrote).toBe(true);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalled();
    expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
  });

  it("không hỏi MediaAsset khi không có khoá nào", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "a" }]);
    await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, []);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/media-body-refs.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/media-body-refs.ts
import "server-only";
import { toUsageKeys } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";

/**
 * Ghi index tham chiếu media (spec 2026-08-08 §7). NƠI DUY NHẤT ghi
 * `media_body_refs` — mọi route lưu thân bài / quiz / ngân hàng câu hỏi đều đi
 * qua đây, nếu không hai đường ghi sẽ đẻ ra hai luật khác nhau.
 *
 * KHÔNG đụng doc/payload một byte nào (bất biến #2, spec §3): index là bảng RIÊNG.
 */

export type BodyRefAnchor =
  | { source: "BODY"; lessonId: string }
  | { source: "QUIZ"; lessonId: string }
  | { source: "BANK"; bankQuestionId: string };

/**
 * `source` là bắt buộc trong `where`: thân bài và quiz của CÙNG một bài học đều
 * neo vào `lessonId`, nên xoá theo mỗi `lessonId` sẽ cuốn luôn ref của nguồn kia.
 */
function anchorWhere(anchor: BodyRefAnchor) {
  return anchor.source === "BANK"
    ? { bankQuestionId: anchor.bankQuestionId, source: "BANK" as const }
    : { lessonId: anchor.lessonId, source: anchor.source };
}

/**
 * Đồng bộ index cho một anchor. Trả `true` khi có ghi.
 *
 * Hai chốt bắt buộc (spec §7):
 *  1. **No-op khi tập khoá KHÔNG đổi** — autosave có thể đặt xuống 3 giây
 *     (`autosave-pref.ts:11`), nếu không thì cứ 3s lại xoá-và-tạo cả tập ref.
 *  2. **deleteMany + createMany trong MỘT transaction** — hai lượt autosave chồng
 *     nhau không được để lại trạng thái lai (đã xoá, chưa tạo).
 */
export async function syncBodyMediaRefs(
  anchor: BodyRefAnchor,
  urls: (string | null | undefined)[],
): Promise<boolean> {
  const keys = toUsageKeys(urls); // đã dedup + sort
  const where = anchorWhere(anchor);

  const existing = await prisma.mediaBodyRef.findMany({ where, select: { usageKey: true } });
  const before = [...new Set(existing.map((r) => r.usageKey))].sort();
  if (before.length === keys.length && before.every((k, i) => k === keys[i])) return false;

  // Late binding chiều xuôi: nối sẵn assetId cho khoá đã có row MediaAsset. Khoá
  // chưa có (ảnh Cloudinary cũ chưa backfill, URL dán tay) vẫn được ghi với
  // assetId = null và `createMediaAsset` sẽ nối sau — thiếu vế đó chính là bẫy
  // "index rỗng ⇒ báo Chưa dùng".
  const assets = keys.length
    ? await prisma.mediaAsset.findMany({
        where: { usageKey: { in: keys } },
        select: { id: true, usageKey: true },
      })
    : [];
  const assetByKey = new Map<string, string>();
  for (const a of assets) if (a.usageKey) assetByKey.set(a.usageKey, a.id);

  await prisma.$transaction([
    prisma.mediaBodyRef.deleteMany({ where }),
    // `createMany({ data: [] })` là câu SQL vô nghĩa — bỏ hẳn nhánh đó.
    ...(keys.length
      ? [
          prisma.mediaBodyRef.createMany({
            data: keys.map((usageKey) => ({
              ...where,
              usageKey,
              assetId: assetByKey.get(usageKey) ?? null,
            })),
          }),
        ]
      : []),
  ]);
  return true;
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-body-refs.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-body-refs.ts src/lib/media-body-refs.test.ts
git add src/lib/media-body-refs.ts src/lib/media-body-refs.test.ts
git commit -m "feat(media): đồng bộ index tham chiếu theo anchor, no-op khi không đổi"
```

---

### Task 5: Late binding in `createMediaAsset`

**Files:**

- Modify: `src/lib/media-assets.ts:41-63`
- Test: `src/lib/media-assets.test.ts` (exists — add cases)

**Interfaces:**

- Consumes: `mediaUsageKey` (Task 1).
- Produces: `MediaAsset.usageKey` populated on every create; `MediaBodyRef.assetId` filled for
  every pre-existing ref with the same key.

- [ ] **Step 1: Write the failing test** (append to `src/lib/media-assets.test.ts`)

```ts
describe("createMediaAsset — late binding (spec §7)", () => {
  const actor = { id: "u1", role: "teacher", tier: "free", email: "t@x" } as never;

  it("đóng dấu usageKey chuẩn hoá lên row mới", async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "m1" });
    await createMediaAsset({
      kind: "IMAGE",
      provider: "CLOUDINARY",
      url: "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
      name: "a.png",
      actor,
      courseId: null,
    });
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ usageKey: "courses/a" }) }),
    );
  });

  it("nối assetId cho ref đã ghi TRƯỚC khi có asset — thiếu bước này là bẫy 'index rỗng ⇒ Chưa dùng'", async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "m1" });
    await createMediaAsset({
      kind: "IMAGE",
      provider: "CLOUDINARY",
      url: "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
      name: "a.png",
      actor,
      courseId: null,
    });
    expect(prismaMock.mediaBodyRef.updateMany).toHaveBeenCalledWith({
      where: { usageKey: "courses/a", assetId: null },
      data: { assetId: "m1" },
    });
  });

  it("VIDEO (url null) ⇒ usageKey null và KHÔNG chạy updateMany", async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "m2" });
    await createMediaAsset({
      kind: "VIDEO",
      provider: "BUNNY",
      bunnyVideoId: "g",
      url: null,
      name: "clip",
      actor,
      courseId: null,
    });
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ usageKey: null }) }),
    );
    expect(prismaMock.mediaBodyRef.updateMany).not.toHaveBeenCalled();
  });
});
```

Add the imports the file needs at its top if missing: `createMediaAsset` and `prismaMock` are
already imported by the existing suite — reuse them.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/media-assets.test.ts`
Expected: FAIL — `usageKey` not in the create payload; `mediaBodyRef.updateMany` never called.

- [ ] **Step 3: Implement**

In `src/lib/media-assets.ts`, add the import:

```ts
import { mediaUsageKey } from "@/lib/media-usage-key";
```

Then in `createMediaAsset`, replace the body:

```ts
export async function createMediaAsset(input: CreateMediaAssetInput): Promise<{ id: string }> {
  const ownerId = await resolveOwnerId(input.actor, input.courseId);
  const usageKey = mediaUsageKey(input.url);
  const asset = await prisma.mediaAsset.create({
    data: {
      kind: input.kind,
      provider: input.provider,
      status: input.status ?? "UPLOADING",
      bunnyVideoId: input.bunnyVideoId ?? null,
      url: input.url ?? null,
      providerKey: input.providerKey ?? null,
      // Khoá join với MediaBodyRef (spec §7). Null cho VIDEO — Bunny không lưu url.
      usageKey,
      name: input.name,
      sizeBytes: input.sizeBytes ?? null,
      durationSec: input.durationSec ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      ownerId,
      uploadedById: input.actor.id,
      courseId: input.courseId,
    },
    select: { id: true },
  });

  // LATE BINDING (spec §7). Ref có thể đã được ghi TRƯỚC khi row này tồn tại —
  // ảnh Cloudinary cũ chưa backfill, hoặc URL dán tay vào thân bài. Không nối ở
  // đây thì `bodyRefs: { none: {} }` sẽ coi asset là chưa dùng ⇒ vào thùng rác ⇒ mất.
  // `updateMany` (không phải `update`): về lý thuyết nhiều ref cùng khoá, và
  // `assetId: null` để không bao giờ cướp ref đã nối vào asset khác.
  if (usageKey) {
    await prisma.mediaBodyRef.updateMany({
      where: { usageKey, assetId: null },
      data: { assetId: asset.id },
    });
  }
  return asset;
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-assets.test.ts`
Expected: PASS (existing cases + 3 new).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-assets.ts src/lib/media-assets.test.ts
git add src/lib/media-assets.ts src/lib/media-assets.test.ts
git commit -m "feat(media): đóng dấu usageKey và nối ref đã ghi trước khi có asset"
```

---

### Task 6: Index the lesson body on save + close the fuse for new lessons

**Files:**

- Modify: `src/app/api/lessons/[id]/content/route.ts:68-69`
- Modify: `src/app/api/modules/[id]/lessons/route.ts:40`
- Test: `src/app/api/lessons/[id]/content/route.test.ts`,
  `src/app/api/modules/[id]/lessons/route.test.ts` (both exist — add cases)

**Interfaces:**

- Consumes: `syncBodyMediaRefs` (Task 4), `collectBodyMediaUrls` (Task 3).
- Produces: after any body PUT, `Lesson.bodyIndexedAt` is non-null and `MediaBodyRef` rows with
  `source = "BODY"` match the doc exactly.

**Ordering rule (do not reorder):** sync refs FIRST, stamp `bodyIndexedAt` SECOND. If the stamp
fails, the fuse stays open — safe. The reverse order would leave a lesson claiming "fully indexed"
with no refs, i.e. a wrong `Chưa dùng`.

- [ ] **Step 1: Write the failing tests**

Append to `src/app/api/lessons/[id]/content/route.test.ts`:

```ts
describe("PUT — index thân bài (pha C)", () => {
  it("ghi ref BODY theo doc và đóng dấu bodyIndexedAt", async () => {
    // (dựng auth/ctx theo đúng khuôn các test PUT sẵn có trong file này)
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    const res = await PUT(
      makeReq("http://x/api/lessons/l1/content", {
        method: "PUT",
        body: {
          content: {
            type: "doc",
            content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
          },
        },
      }),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(res.status).toBe(200);
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ lessonId: "l1", source: "BODY", usageKey: "https://cdn/a.png", assetId: null }],
    });
    expect(prismaMock.lesson.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { bodyIndexedAt: expect.any(Date) },
    });
  });

  it("KHÔNG sửa doc: thân được ghi lên R2 y nguyên byte đã nhận (bất biến #2)", async () => {
    const content = {
      type: "doc",
      content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
    };
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    await PUT(makeReq("http://x/api/lessons/l1/content", { method: "PUT", body: { content } }), {
      params: Promise.resolve({ id: "l1" }),
    });
    expect(writeLessonContent).toHaveBeenCalledWith("c1", "l1", content);
  });
});
```

Append to `src/app/api/modules/[id]/lessons/route.test.ts`:

```ts
it("bài học mới được đóng dấu bodyIndexedAt ngay — thân rỗng thì chắc chắn 0 ref", async () => {
  // (dựng auth/ctx theo khuôn các test POST sẵn có)
  await POST(makeReq("http://x/api/modules/m1/lessons", { method: "POST", body: { title: "A" } }), {
    params: Promise.resolve({ id: "m1" }),
  });
  expect(prismaMock.lesson.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ bodyIndexedAt: expect.any(Date) }),
  });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run "src/app/api/lessons/[id]/content/route.test.ts" "src/app/api/modules/[id]/lessons/route.test.ts"`
Expected: FAIL — `createMany`/`lesson.update`/`bodyIndexedAt` never called.

- [ ] **Step 3: Implement the content PUT**

In `src/app/api/lessons/[id]/content/route.ts`, add imports:

```ts
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectBodyMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";
```

and replace `await writeLessonContent(ctx.courseId, id, content);` with:

```ts
await writeLessonContent(ctx.courseId, id, content);

// Index tham chiếu media (spec §7, pha C). Doc KHÔNG bị đụng — chỉ được ĐỌC
// để rút khoá; bảng index nằm riêng (bất biến #2).
//
// Thứ tự BẮT BUỘC: đồng bộ ref TRƯỚC, đóng dấu cầu chì SAU. Hỏng ở bước dấu
// ⇒ cầu chì vẫn mở ⇒ nhãn nói "Không xác định" (an toàn). Đảo lại thì bài học
// khai "đã soi hết" mà chưa có ref nào ⇒ "Chưa dùng" sai ⇒ mất ảnh.
await syncBodyMediaRefs({ source: "BODY", lessonId: id }, collectBodyMediaUrls(content));
// Đóng dấu mỗi lượt lưu (một UPDATE có index), KHÔNG núp sau no-op guard của
// `syncBodyMediaRefs`: một bài học chưa từng đóng dấu mà tập khoá tình cờ
// khớp (cả hai đều rỗng) sẽ không bao giờ hạ được cầu chì.
await prisma.lesson.update({ where: { id }, data: { bodyIndexedAt: new Date() } });
```

- [ ] **Step 4: Implement the lesson create stamp**

In `src/app/api/modules/[id]/lessons/route.ts:40`:

```ts
// Bài học mới chưa có thân ⇒ CHẮC CHẮN 0 tham chiếu, nên đóng dấu cầu chì
// ngay (spec §7). Thiếu dòng này, mỗi lần một giáo viên tạo bài học mới là
// cầu chì của họ mở lại và cả thư viện quay về nhãn "Không xác định".
const created = await prisma.lesson.create({
  data: { ...data, moduleId, bodyIndexedAt: new Date() },
});
```

- [ ] **Step 5: Run tests — green**

Run: `npx vitest run "src/app/api/lessons/[id]/content" "src/app/api/modules/[id]/lessons"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/content/route.ts" "src/app/api/lessons/[id]/content/route.test.ts" "src/app/api/modules/[id]/lessons/route.ts" "src/app/api/modules/[id]/lessons/route.test.ts"
git add "src/app/api/lessons/[id]/content" "src/app/api/modules/[id]/lessons"
git commit -m "feat(media): index thân bài học khi lưu, đóng dấu cầu chì"
```

---

### Task 7: Index quiz JSONB media — and clear it on quiz delete

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/route.ts` (after the PUT transaction, and in DELETE)
- Test: `src/app/api/lessons/[id]/quiz/route.test.ts` (exists — add cases)

**Interfaces:**

- Consumes: `syncBodyMediaRefs`, `collectQuestionMediaUrls`.
- Produces: `MediaBodyRef` rows with `source = "QUIZ"` anchored on the lesson.

**Why DELETE matters:** questions cascade from `Quiz`, but `MediaBodyRef` anchors on **`lessonId`**,
not `quizId` — so deleting the quiz leaves its refs behind forever, and the image they point at can
never be trashed again (permanent phantom 409). This is not covered by the spec's "xoá: không cần
hook" note, which is only true for lesson/module/course deletion.

- [ ] **Step 1: Write the failing tests**

```ts
describe("quiz — index media JSONB (pha C)", () => {
  it("PUT ghi ref QUIZ cho thẻ classification, media cặp matching và option inline của GROUP", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    // (dựng auth owner + getLessonContext theo khuôn test PUT sẵn có)
    await PUT(
      makeReq("http://x/api/lessons/l1/quiz", {
        method: "PUT",
        body: {
          passingScore: 50,
          required: false,
          questions: [
            {
              prompt: "p",
              type: "CLASSIFICATION",
              options: [],
              data: {
                classification: {
                  categories: [
                    { id: "c1", label: "A" },
                    { id: "c2", label: "B" },
                  ],
                  cards: [
                    {
                      id: "k1",
                      categoryId: "c1",
                      mediaUrl: "https://cdn/card.png",
                      mediaKind: "IMAGE",
                    },
                  ],
                },
              },
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ lessonId: "l1", source: "QUIZ", usageKey: "https://cdn/card.png", assetId: null }],
    });
  });

  it("PUT KHÔNG ghi ref cho mediaUrl cấp câu hỏi — pha B đã đếm từ cột SQL (chống đếm đôi)", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    await PUT(
      makeReq("http://x/api/lessons/l1/quiz", {
        method: "PUT",
        body: {
          passingScore: 50,
          required: false,
          questions: [
            {
              prompt: "p",
              type: "SINGLE_CHOICE",
              mediaUrl: "https://cdn/q.png",
              mediaKind: "IMAGE",
              options: [
                { text: "a", isCorrect: true },
                { text: "b", isCorrect: false },
              ],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
  });

  it("DELETE xoá ref QUIZ — ref neo theo lessonId nên KHÔNG cascade theo quiz", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "https://cdn/card.png" }]);
    await DELETE(makeReq("http://x/api/lessons/l1/quiz", { method: "DELETE" }), {
      params: Promise.resolve({ id: "l1" }),
    });
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "QUIZ" },
    });
  });
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/route.test.ts"`
Expected: FAIL — no `mediaBodyRef` calls at all.

- [ ] **Step 3: Implement**

Add imports to `src/app/api/lessons/[id]/quiz/route.ts`:

```ts
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
```

In `PUT`, right after the `await prisma.$transaction(...)` block and before `return jsonOk(...)`:

```ts
// Index media nằm trong JSONB (spec §7): thẻ CLASSIFICATION, media của cặp
// MATCHING, và option INLINE của con GROUP (option con GROUP không có row
// `QuestionOption` — validation.ts:629-630). CỐ Ý bỏ `mediaUrl` cấp câu
// hỏi/option: pha B đã đếm chúng từ cột SQL, gom lại là đếm đôi.
//
// Chạy NGOÀI transaction lưu quiz: nó là bảng index phái sinh, và một lỗi ở
// đây không được phép cuộn ngược bản lưu của giáo viên.
await syncBodyMediaRefs({ source: "QUIZ", lessonId: id }, collectQuestionMediaUrls(data.questions));
```

In `DELETE`, after `await prisma.quiz.deleteMany({ where: { lessonId: id } });`:

```ts
// Ref của quiz neo theo `lessonId`, KHÔNG theo `quizId` (một bài học có hai
// nguồn ref cùng neo vào nó). Xoá quiz vì thế KHÔNG cascade ref — bỏ dòng này
// thì ảnh cũ vĩnh viễn bị 409 chặn dù quiz đã biến mất.
await syncBodyMediaRefs({ source: "QUIZ", lessonId: id }, []);
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/route.test.ts"
git add "src/app/api/lessons/[id]/quiz"
git commit -m "feat(media): index media JSONB của quiz, dọn ref khi xoá quiz"
```

---

### Task 8: Index bank-question JSONB media (4 write paths)

**Files:**

- Modify: `src/app/api/bank/questions/route.ts` (POST, after `create`)
- Modify: `src/app/api/bank/questions/[id]/route.ts` (PATCH, after the transaction)
- Modify: `src/app/api/bank/questions/import-json/route.ts` (after the transaction)
- Modify: `src/app/api/bank/questions/import-docx/route.ts` (after the transaction)
- Test: the four matching `route.test.ts` files (all exist — add cases)

**Interfaces:**

- Consumes: `syncBodyMediaRefs`, `collectQuestionMediaUrls`.
- Produces: `MediaBodyRef` rows with `source = "BANK"`; `BankQuestion.indexedAt` stamped on every
  write path.

Note the import routes do **not** persist for the _lesson quiz_
(`lessons/[id]/quiz/import-json|docx` return a reviewable draft and save through
`PUT …/quiz` — verified at `import-json/route.ts:16-19`), so they need no hook. The **bank** import
routes DO persist (`tx.bankQuestion.create`) and do need one.

- [ ] **Step 1: Write the failing tests**

For `src/app/api/bank/questions/route.test.ts`:

```ts
it("POST ghi ref BANK cho media JSONB và đóng dấu indexedAt", async () => {
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  prismaMock.bankQuestion.create.mockResolvedValue({ id: "b1", options: [] });
  // (dựng auth teacher theo khuôn test sẵn có)
  await POST(
    makeReq("http://x/api/bank/questions", {
      method: "POST",
      body: {
        prompt: "p",
        type: "MATCHING",
        options: [],
        data: {
          pairs: [
            { left: "a", right: "b", leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } },
            { left: "c", right: "d" },
          ],
        },
      },
    }),
  );
  expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
    data: [{ bankQuestionId: "b1", source: "BANK", usageKey: "https://cdn/l.png", assetId: null }],
  });
  expect(prismaMock.bankQuestion.update).toHaveBeenCalledWith({
    where: { id: "b1" },
    data: { indexedAt: expect.any(Date) },
  });
});
```

Write the analogous case in each of the other three test files (PATCH updates refs for the edited
row; each import route syncs + stamps **every** created row).

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/app/api/bank/questions`
Expected: FAIL in all four.

- [ ] **Step 3: Implement**

In each of the four routes add:

```ts
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
```

`route.ts` (POST) — after `const created = await prisma.bankQuestion.create({...})`:

```ts
// Index media JSONB của câu hỏi ngân hàng (spec §7). Cùng luật với quiz: chỉ
// những ổ JSONB, KHÔNG gồm `mediaUrl` cấp câu hỏi/option (pha B đã đếm bằng SQL).
await syncBodyMediaRefs(
  { source: "BANK", bankQuestionId: created.id },
  collectQuestionMediaUrls([data]),
);
// Cầu chì riêng cho ngân hàng câu hỏi — cùng vai trò với `Lesson.bodyIndexedAt`.
await prisma.bankQuestion.update({
  where: { id: created.id },
  data: { indexedAt: new Date() },
});
```

`[id]/route.ts` (PATCH) — after the `prisma.$transaction(...)` that returns `updated`:

```ts
await syncBodyMediaRefs(
  { source: "BANK", bankQuestionId: id },
  collectQuestionMediaUrls([updated]),
);
await prisma.bankQuestion.update({ where: { id }, data: { indexedAt: new Date() } });
```

> `updated` is the row read back from the DB (with `data` as stored), so a PATCH that omits `data`
> still re-indexes against the row's real current payload rather than the partial patch.

`import-json/route.ts` and `import-docx/route.ts` — after their transaction, loop the created rows:

```ts
for (const row of createdRows) {
  await syncBodyMediaRefs(
    { source: "BANK", bankQuestionId: row.id },
    collectQuestionMediaUrls([row]),
  );
}
await prisma.bankQuestion.updateMany({
  where: { id: { in: createdRows.map((r) => r.id) } },
  data: { indexedAt: new Date() },
});
```

(If the transaction currently discards the created rows, change its `create` calls to `select`
`{ id: true, data: true }` and collect them into `createdRows` — read the file before editing.)

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/app/api/bank/questions`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/bank/questions/route.ts "src/app/api/bank/questions/[id]/route.ts" src/app/api/bank/questions/import-json/route.ts src/app/api/bank/questions/import-docx/route.ts src/app/api/bank/questions/*.test.ts "src/app/api/bank/questions/[id]/route.test.ts" src/app/api/bank/questions/import-json/route.test.ts src/app/api/bank/questions/import-docx/route.test.ts
git add src/app/api/bank/questions
git commit -m "feat(media): index media JSONB của ngân hàng câu hỏi ở cả 4 đường ghi"
```

---

### Task 9: Index on course restore

**Files:**

- Modify: `src/lib/course-backup-restore.ts` (after the `$transaction` in `restoreCourseBackup`)
- Test: `src/lib/course-backup-restore.test.ts` (exists — add cases)

**Interfaces:**

- Consumes: `syncBodyMediaRefs`, `collectBodyMediaUrls`, `collectQuestionMediaUrls`.

**Why after the transaction:** `MediaBodyRef.lessonId` is a FK. Lessons that the restore _creates_
do not exist until the transaction commits, so syncing inside would violate the FK. Removed lessons
are handled by cascade, so nothing needs cleaning up.

- [ ] **Step 1: Write the failing test**

```ts
it("restore đánh index cả thân bài lẫn media JSONB của quiz, rồi mới đóng dấu cầu chì", async () => {
  // (dựng backup 1 module / 1 lesson có content + quiz theo khuôn test sẵn có)
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  await restoreCourseBackup("c1", backup);
  expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
    data: [{ lessonId: "l1", source: "BODY", usageKey: "https://cdn/a.png", assetId: null }],
  });
  expect(prismaMock.lesson.update).toHaveBeenCalledWith({
    where: { id: "l1" },
    data: { bodyIndexedAt: expect.any(Date) },
  });
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npx vitest run src/lib/course-backup-restore.test.ts`
Expected: FAIL — `mediaBodyRef.createMany` never called.

- [ ] **Step 3: Implement**

Add imports:

```ts
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectBodyMediaUrls, collectQuestionMediaUrls } from "@/lib/media-ref-keys";
```

After the `await prisma.$transaction(...)` call in `restoreCourseBackup` (before the R2
reconciliation / the `return diff`):

```ts
// Index tham chiếu media SAU khi transaction commit (spec §7). Bắt buộc phải
// sau: `MediaBodyRef.lessonId` là FK, và bài học restore vừa TẠO chưa tồn tại
// trước khi commit. Bài học bị xoá thì cascade tự dọn — không phải làm gì.
//
// Restore là chỗ ref chéo chủ sở hữu sinh ra (nó copy `mediaUrl` nguyên văn),
// nên index đúng ở đây là điều kiện để `findUsage` liệt kê được — dưới cùng cái
// cổng quyền của `gateCandidates`, không có đường vòng nào.
for (const mod of backup.modules) {
  for (const lesson of mod.lessons) {
    await syncBodyMediaRefs(
      { source: "BODY", lessonId: lesson.id },
      hasReadableBody(lesson) && lesson.content !== undefined
        ? collectBodyMediaUrls(lesson.content)
        : [],
    );
    await syncBodyMediaRefs(
      { source: "QUIZ", lessonId: lesson.id },
      lesson.quiz ? collectQuestionMediaUrls(lesson.quiz.questions) : [],
    );
    await prisma.lesson.update({
      where: { id: lesson.id },
      data: { bodyIndexedAt: new Date() },
    });
  }
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/course-backup-restore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/course-backup-restore.ts src/lib/course-backup-restore.test.ts
git add src/lib/course-backup-restore.ts src/lib/course-backup-restore.test.ts
git commit -m "feat(media): khôi phục khoá học đánh lại index tham chiếu media"
```

---

### Task 10: Backfill script

**Files:**

- Create: `scripts/backfill-media-body-refs.ts`, `scripts/backfill-media-body-refs.test.ts`
- Modify: `package.json` (`db:backfill:media-refs`)

**Interfaces:**

- Produces (exported for tests, pure — no DB/R2):
  - `planLessonRefs(input: { body: string | null; bodyMissing: boolean; questions: unknown[] }):
{ bodyKeys: string[]; quizKeys: string[]; stamp: boolean }`
- CLI: `npm run db:backfill:media-refs -- --dry-run` / `-- --limit=500`.

**The one rule that must not slip:** an unreadable or non-JSON body counts as "no refs" but **must
not** stamp `bodyIndexedAt` (invariant #5 — if you can't prove it, don't say zero). A **missing** R2
object is different and DOES stamp: `getObjectText` returns `null` only for `NoSuchKey` and
**throws** on any other S3 error (`cloudflare-bucket.ts:221-232`), so "missing" really means the
lesson has no body — 0 refs, proven.

- [ ] **Step 1: Write the failing test**

```ts
// scripts/backfill-media-body-refs.test.ts
import { describe, expect, it } from "vitest";
import { planLessonRefs } from "./backfill-media-body-refs";

describe("planLessonRefs", () => {
  it("thân đọc được ⇒ rút khoá và ĐÓNG DẤU", () => {
    const body = JSON.stringify({
      type: "doc",
      content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
    });
    expect(planLessonRefs({ body, bodyMissing: false, questions: [] })).toEqual({
      bodyKeys: ["https://cdn/a.png"],
      quizKeys: [],
      stamp: true,
    });
  });

  it("KHÔNG có object trên R2 ⇒ 0 ref nhưng VẪN đóng dấu (bài học không có thân là chứng minh được)", () => {
    expect(planLessonRefs({ body: null, bodyMissing: true, questions: [] })).toEqual({
      bodyKeys: [],
      quizKeys: [],
      stamp: true,
    });
  });

  it("thân KHÔNG parse được ⇒ 0 ref và KHÔNG đóng dấu — chưa chứng minh được thì đừng nói 0", () => {
    expect(
      planLessonRefs({ body: "{ khong-phai-json", bodyMissing: false, questions: [] }),
    ).toEqual({
      bodyKeys: [],
      quizKeys: [],
      stamp: false,
    });
  });

  it("gom cả media JSONB của quiz trong cùng một lượt (không cần thêm R2 GET)", () => {
    expect(
      planLessonRefs({
        body: null,
        bodyMissing: true,
        questions: [{ data: { classification: { cards: [{ mediaUrl: "https://cdn/c.png" }] } } }],
      }),
    ).toEqual({ bodyKeys: [], quizKeys: ["https://cdn/c.png"], stamp: true });
  });
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npx vitest run scripts/backfill-media-body-refs.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the script**

```ts
// scripts/backfill-media-body-refs.ts
/**
 * Backfill một lần: dựng `media_body_refs` cho dữ liệu đã có, và đóng dấu
 * `MediaAsset.usageKey` cho row cũ (spec 2026-08-08 §7, pha C).
 *
 * Ba việc, theo thứ tự BẮT BUỘC:
 *   1. `MediaAsset.usageKey` — phải trước, vì bước 2/3 nối `assetId` bằng cột này.
 *   2. Bài học: 1 R2 GET/bài, dựng ref BODY + QUIZ, rồi đóng dấu `bodyIndexedAt`.
 *   3. Câu hỏi ngân hàng: DB-only, dựng ref BANK, đóng dấu `indexedAt`.
 *
 * Idempotent và RESUME được: chỉ soi row còn `bodyIndexedAt`/`indexedAt = null`,
 * nên chạy lại tiếp đúng chỗ dở. Chạy nhiều lần vô hại.
 *
 *   npm run db:backfill:media-refs -- --dry-run          # chỉ log
 *   npm run db:backfill:media-refs -- --limit=500        # cắt lô
 *   npm run db:backfill:media-refs
 *
 * Cờ `--conditions=react-server` (xem package.json) vô hiệu hoá `server-only`
 * trong helper R2 để chạy được dưới tsx.
 */
import { collectBodyMediaUrls, collectQuestionMediaUrls, toUsageKeys } from "@/lib/media-ref-keys";
import { mediaUsageKey } from "@/lib/media-usage-key";

export interface LessonPlan {
  bodyKeys: string[];
  quizKeys: string[];
  /**
   * Có được phép đóng dấu `bodyIndexedAt` không. `false` khi thân TỒN TẠI nhưng
   * không parse được: coi là 0 ref thì được, nhưng KHÔNG được khai "đã soi hết"
   * (bất biến #5). Object không tồn tại thì KHÁC — bài học không có thân là một
   * sự thật chứng minh được, nên vẫn đóng dấu.
   */
  stamp: boolean;
}

export function planLessonRefs(input: {
  body: string | null;
  bodyMissing: boolean;
  questions: unknown[];
}): LessonPlan {
  const quizKeys = toUsageKeys(collectQuestionMediaUrls(input.questions));
  if (input.bodyMissing || input.body === null) {
    return { bodyKeys: [], quizKeys, stamp: input.bodyMissing };
  }
  let doc: unknown;
  try {
    doc = JSON.parse(input.body);
  } catch {
    return { bodyKeys: [], quizKeys, stamp: false };
  }
  return { bodyKeys: toUsageKeys(collectBodyMediaUrls(doc)), quizKeys, stamp: true };
}

function invokedDirectly(): boolean {
  const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
  return entry.includes("scripts/backfill-media-body-refs");
}

async function main() {
  const { config: loadEnv } = await import("dotenv");
  loadEnv({ path: ".env.local" });
  loadEnv();

  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const { getObjectText } = await import("@/utils/cloudflare-bucket");
  const { lessonContentKey } = await import("@/utils/lesson-content");

  const dryRun = process.argv.includes("--dry-run");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : undefined;
  const log = (msg: string) => console.log(`${dryRun ? "[dry-run] " : ""}${msg}`);

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    // ── 1. MediaAsset.usageKey ────────────────────────────────────────────────
    const assets = await prisma.mediaAsset.findMany({
      where: { usageKey: null, url: { not: null } },
      select: { id: true, url: true },
    });
    for (const a of assets) {
      const key = mediaUsageKey(a.url);
      if (!key) continue;
      if (!dryRun) {
        await prisma.mediaAsset.update({ where: { id: a.id }, data: { usageKey: key } });
      }
    }
    log(`MediaAsset: ${assets.length} row đóng dấu usageKey`);

    // ── 2. Bài học ────────────────────────────────────────────────────────────
    const lessons = await prisma.lesson.findMany({
      where: { bodyIndexedAt: null },
      select: {
        id: true,
        module: { select: { courseId: true } },
        quiz: { select: { questions: { select: { data: true } } } },
      },
      ...(limit ? { take: limit } : {}),
    });
    log(`Lesson: ${lessons.length} bài chưa index`);

    let stamped = 0;
    let skipped = 0;
    for (const lesson of lessons) {
      const courseId = lesson.module?.courseId;
      /* v8 ignore next -- `module` là quan hệ bắt buộc trong schema */
      if (!courseId) continue;
      const raw = await getObjectText(lessonContentKey(courseId, lesson.id));
      const plan = planLessonRefs({
        body: raw,
        bodyMissing: raw === null,
        questions: (lesson.quiz?.questions ?? []).map((q) => ({ data: q.data })),
      });
      if (!plan.stamp) {
        skipped += 1;
        log(`  BỎ QUA ${lesson.id}: thân tồn tại nhưng không phải JSON — KHÔNG đóng dấu`);
        continue;
      }
      if (dryRun) {
        stamped += 1;
        continue;
      }
      await writeRefs(prisma, { lessonId: lesson.id, source: "BODY" }, plan.bodyKeys);
      await writeRefs(prisma, { lessonId: lesson.id, source: "QUIZ" }, plan.quizKeys);
      await prisma.lesson.update({
        where: { id: lesson.id },
        data: { bodyIndexedAt: new Date() },
      });
      stamped += 1;
    }
    log(`Lesson: ${stamped} đóng dấu, ${skipped} bỏ qua (thân hỏng)`);

    // ── 3. Câu hỏi ngân hàng (DB-only, không R2) ──────────────────────────────
    const bank = await prisma.bankQuestion.findMany({
      where: { indexedAt: null },
      select: { id: true, data: true },
      ...(limit ? { take: limit } : {}),
    });
    for (const b of bank) {
      if (dryRun) continue;
      await writeRefs(
        prisma,
        { bankQuestionId: b.id, source: "BANK" },
        toUsageKeys(collectQuestionMediaUrls([{ data: b.data }])),
      );
      await prisma.bankQuestion.update({ where: { id: b.id }, data: { indexedAt: new Date() } });
    }
    log(`BankQuestion: ${bank.length} row index`);

    log("Xong.");
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Ghi thẳng, không qua `syncBodyMediaRefs`: hàm kia là `server-only` và bám vào
 * singleton `@/lib/prisma`, còn script này dựng client riêng từ `DATABASE_URL`.
 */
async function writeRefs(
  prisma: {
    mediaBodyRef: {
      deleteMany: (a: unknown) => Promise<unknown>;
      createMany: (a: unknown) => Promise<unknown>;
    };
    mediaAsset: { findMany: (a: unknown) => Promise<{ id: string; usageKey: string | null }[]> };
    $transaction: (ops: unknown[]) => Promise<unknown>;
  },
  where: Record<string, string>,
  keys: string[],
): Promise<void> {
  const assets = keys.length
    ? await prisma.mediaAsset.findMany({
        where: { usageKey: { in: keys } },
        select: { id: true, usageKey: true },
      })
    : [];
  const byKey = new Map<string, string>();
  for (const a of assets) if (a.usageKey) byKey.set(a.usageKey, a.id);
  await prisma.mediaBodyRef.deleteMany({ where });
  if (keys.length) {
    await prisma.mediaBodyRef.createMany({
      data: keys.map((usageKey) => ({ ...where, usageKey, assetId: byKey.get(usageKey) ?? null })),
    });
  }
}

if (invokedDirectly()) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
```

- [ ] **Step 4: Add the npm script**

In `package.json`, beside `db:backfill:classes`:

```json
    "db:backfill:media-refs": "tsx --conditions=react-server scripts/backfill-media-body-refs.ts"
```

- [ ] **Step 5: Run tests — green**

Run: `npx vitest run scripts/backfill-media-body-refs.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 6: Commit**

```bash
npx prettier --write scripts/backfill-media-body-refs.ts scripts/backfill-media-body-refs.test.ts package.json
git add scripts/backfill-media-body-refs.ts scripts/backfill-media-body-refs.test.ts package.json
git commit -m "feat(media): script backfill index tham chiếu, resume theo cầu chì"
```

---

### Task 11: `countUsage` — count refs and replace the constant `complete`

**Files:**

- Modify: `src/lib/media-usage.ts` (`countUsage`, plus a new `bodyIndexComplete`)
- Test: `src/lib/media-usage.test.ts`

**Interfaces:**

- Consumes: `mediaUsageKey`.
- Produces:
  - `countUsage(assets: UsageAsset[], scope?: { ownerId: string | null }): Promise<Map<string, UsageCount>>`
    — `scope` omitted ⇒ `{ ownerId: null }` ⇒ global fuse.
  - `bodyIndexComplete(ownerId: string | null): Promise<boolean>` — exported for Task 13.

**prismaMock warning:** `countUsage` now also calls `prisma.mediaBodyRef.groupBy`,
`prisma.lesson.count` and `prisma.bankQuestion.count`. All three must be added to `mockNoAudioRefs`
and `mockNoImageRefs` in `src/lib/media-usage.test.ts`, or every existing test in that file will
break on `undefined` (the proxy returns `undefined`, **not** `[]`).

- [ ] **Step 1: Write the failing tests**

```ts
// thêm vào mockNoAudioRefs + mockNoImageRefs (bắt buộc — proxy trả undefined):
//   prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
//   prismaMock.lesson.count.mockResolvedValue(0);
//   prismaMock.bankQuestion.count.mockResolvedValue(0);

describe("countUsage — index thân bài (pha C)", () => {
  it("cộng ref từ MediaBodyRef vào con số đếm", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([
      { usageKey: "courses/a", _count: { _all: 2 } },
    ]);
    const map = await countUsage([
      {
        id: "m1",
        kind: "IMAGE",
        bunnyVideoId: null,
        url: "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
      },
    ]);
    expect(map.get("m1")).toEqual({ count: 2, complete: true });
  });

  it("`complete` là CẦU CHÌ THẬT, không còn là hằng theo kind: còn bài học chưa index ⇒ false", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
    prismaMock.lesson.count.mockResolvedValue(3);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")).toEqual({ count: 0, complete: false });
  });

  it("cầu chì mở + có ref SQL ⇒ vẫn giữ con số (nhãn 'Ít nhất n nơi', không rơi về Không xác định)", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
    prismaMock.question.groupBy.mockResolvedValue([
      { mediaUrl: "https://cdn/a.png", _count: { _all: 2 } },
    ]);
    prismaMock.lesson.count.mockResolvedValue(1);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")).toEqual({ count: 2, complete: false });
  });

  it("câu hỏi ngân hàng chưa index cũng mở cầu chì — media JSONB của nó cũng là chỗ SQL không đọc được", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.bankQuestion.count.mockResolvedValue(2);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")?.complete).toBe(false);
  });

  it("cầu chì áp cho MỌI loại, không riêng ảnh: audio dán vào videoEmbed cũng là ref trong thân bài", async () => {
    mockNoAudioRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
    prismaMock.lesson.count.mockResolvedValue(1);
    const map = await countUsage([
      { id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "https://cdn/a.mp3" },
    ]);
    expect(map.get("a1")?.complete).toBe(false);
  });

  it("scope theo owner: chỉ soi bài học của khoá học người đó sở hữu", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
    await countUsage([{ id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" }], {
      ownerId: "u1",
    });
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { bodyIndexedAt: null, module: { course: { ownerId: "u1" } } },
    });
  });
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/lib/media-usage.test.ts`
Expected: FAIL — `complete` still constant per kind, no `mediaBodyRef` query.

- [ ] **Step 3: Implement**

Add the import to `src/lib/media-usage.ts`:

```ts
import { mediaUsageKey } from "@/lib/media-usage-key";
```

Add the fuse (before `countUsage`):

```ts
/**
 * Cầu chì của bất biến #5 (spec §3): đã soi hết mọi nơi CHƯA?
 *
 * Còn bất kỳ bài học (thân bài trên R2) hoặc câu hỏi ngân hàng (media trong
 * JSONB) chưa được đánh index trong phạm vi này ⇒ `false` ⇒ nền tảng KHÔNG được
 * phép nói "Chưa dùng". Bài học/câu hỏi tạo mới được đóng dấu ngay lúc tạo, nên
 * sau khi backfill chạy xong cầu chì này đóng và ở yên đó.
 *
 * `ownerId = null` ⇒ phạm vi TOÀN HỆ THỐNG (admin). Phạm vi owner cố ý không phủ
 * được ref chéo chủ sở hữu (restore copy `mediaUrl` nguyên văn) — chỉ backfill
 * mới đóng được lỗ đó; xem §10 của spec.
 */
export async function bodyIndexComplete(ownerId: string | null): Promise<boolean> {
  const [lessons, bank] = await Promise.all([
    prisma.lesson.count({
      where: ownerId
        ? { bodyIndexedAt: null, module: { course: { ownerId } } }
        : { bodyIndexedAt: null },
    }),
    prisma.bankQuestion.count({
      where: ownerId ? { indexedAt: null, ownerId } : { indexedAt: null },
    }),
  ]);
  return lessons === 0 && bank === 0;
}
```

Then in `countUsage`:

```ts
export async function countUsage(
  assets: UsageAsset[],
  scope: { ownerId: string | null } = { ownerId: null },
): Promise<Map<string, UsageCount>> {
```

Add a key map + the ref query beside the existing jobs:

```ts
// Khoá index của từng asset (spec §7). VIDEO không có `url` nên không có khoá —
// một video Bunny không bao giờ nằm trong thân bài dưới dạng URL của chính nó.
const keyByAsset = new Map<string, string>();
for (const a of assets) {
  const k = mediaUsageKey(a.url);
  if (k) keyByAsset.set(a.id, k);
}
const refKeys = [...new Set(keyByAsset.values())];
const byKey = new Map<string, number>();

if (refKeys.length) {
  jobs.push(
    prisma.mediaBodyRef
      .groupBy({
        by: ["usageKey"],
        where: { usageKey: { in: refKeys } },
        _count: { _all: true },
      })
      .then((rows) => tallyRows(byKey, rows as never, "usageKey")),
  );
}
```

and replace the final loop:

```ts
  const [, complete] = await Promise.all([Promise.all(jobs), bodyIndexComplete(scope.ownerId)]);

  const counts = new Map<string, UsageCount>();
  for (const a of assets) {
    const sqlCount =
      a.kind === "VIDEO"
        ? a.bunnyVideoId
          ? (byVideo.get(a.bunnyVideoId) ?? 0)
          : 0
        : a.url
          ? (byUrl.get(a.url) ?? 0)
          : 0;
    const key = keyByAsset.get(a.id);
    // Ref từ index cộng THÊM vào con số SQL, không thay thế: hai tập rời nhau
    // theo thiết kế — `collectQuestionMediaUrls` cố ý bỏ `mediaUrl` cấp câu
    // hỏi/option vì pha B đã đếm chúng từ cột SQL (chống đếm đôi).
    const refCount = key ? (byKey.get(key) ?? 0) : 0;
    // `complete` KHÔNG còn là hằng theo kind. Trước pha C nó là `kind !== "IMAGE"`,
    // tức một lời khai cứng; giờ là cầu chì thật, và áp cho MỌI loại — audio/video
    // dán vào một khối `videoEmbed` cũng là ref trong thân bài mà SQL không đọc được.
    counts.set(a.id, { count: sqlCount + refCount, complete });
  }
  return counts;
}
```

Update the doc comment on `UsageCount.complete` to describe the fuse instead of the phase-B constant.

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-usage.test.ts`
Expected: PASS (existing + 6 new). If old tests fail on `complete`, that is the intended behaviour
change — update their expectations, do **not** weaken the fuse.

- [ ] **Step 5: Pass the scope from the two callers**

`src/app/api/media/assets/route.ts:160`:

```ts
const usage = await countUsage(
  rows.map((r) => ({ id: r.id, kind: r.kind, bunnyVideoId: r.bunnyVideoId, url: r.url })),
  // Admin nhìn toàn hệ thống nên cầu chì cũng phải toàn hệ thống.
  { ownerId: user.role === "admin" ? null : user.id },
);
```

`src/app/api/media/assets/[id]/route.ts:197`:

```ts
const usage = await countUsage(
  [{ id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url }],
  { ownerId: asset.ownerId },
);
```

Also delete the now-wrong fallback at `assets/route.ts:167`
(`?? { count: 0, complete: r.kind !== "IMAGE" }`) → `?? { count: 0, complete: false }`: fail closed.

- [ ] **Step 6: Run the media route tests**

Run: `npx vitest run src/app/api/media`
Expected: PASS (adjust mocks per the prismaMock warning above).

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/lib/media-usage.test.ts src/app/api/media/assets/route.ts "src/app/api/media/assets/[id]/route.ts"
git add src/lib/media-usage.ts src/lib/media-usage.test.ts src/app/api/media/assets
git commit -m "feat(media): đếm ref thân bài, usageComplete thành cầu chì thật"
```

---

### Task 12: `findUsage` — list body/JSONB references through the same permission gate

**Files:**

- Modify: `src/lib/media-usage.ts` (`findUsage`)
- Test: `src/lib/media-usage.test.ts`

**Interfaces:**

- Consumes: the existing `gateCandidates` / `lessonCandidate`.
- Produces: `UsageRef` entries for lessons and bank questions discovered through `MediaBodyRef`,
  deduplicated against the SQL-derived candidates by the existing `key` (`lesson:<id>` / `bank:<id>`).

**The gate is not optional:** every new candidate goes through `gateCandidates` exactly like the SQL
ones. A ref the viewer may not see becomes `hiddenCount`, never a leaked lesson title (this is
lỗi #6 from the spec, closed in phase B — do not re-open it with a side door).

- [ ] **Step 1: Write the failing tests**

```ts
describe("findUsage — ref từ index thân bài (pha C)", () => {
  it("liệt kê bài học phát hiện qua MediaBodyRef, dùng chung cổng quyền", async () => {
    mockFindUsageEmpty(); // helper sẵn có của khối findUsage trong file này
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      {
        lessonId: "l1",
        bankQuestionId: null,
        lesson: { id: "l1", title: "Bài 1", module: { course: { id: "c1", slug: "s" } } },
        bankQuestion: null,
      },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    const out = await findUsage(
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
      { userId: "u1", isAdmin: false },
    );
    expect(out.refs).toEqual([
      expect.objectContaining({ kind: "lesson", lessonId: "l1", label: "Bài 1" }),
    ]);
    expect(out.hiddenCount).toBe(0);
  });

  it("ref ở khoá học người hỏi KHÔNG được xem ⇒ vào hiddenCount, không lộ tên bài", async () => {
    mockFindUsageEmpty();
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      {
        lessonId: "l9",
        bankQuestionId: null,
        lesson: { id: "l9", title: "Bí mật", module: { course: { id: "cX", slug: "x" } } },
        bankQuestion: null,
      },
    ]);
    prismaMock.course.findMany.mockResolvedValue([]); // không thấy khoá nào
    const out = await findUsage(
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
      { userId: "u1", isAdmin: false },
    );
    expect(out.refs).toEqual([]);
    expect(out.hiddenCount).toBe(1);
    expect(JSON.stringify(out)).not.toContain("Bí mật");
  });

  it("một bài học vừa có ref SQL vừa có ref index ⇒ CHỈ liệt kê một lần", async () => {
    mockFindUsageEmpty();
    const lesson = { id: "l1", title: "Bài 1", module: { course: { id: "c1", slug: "s" } } };
    prismaMock.lesson.findMany.mockResolvedValue([lesson]);
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      { lessonId: "l1", bankQuestionId: null, lesson, bankQuestion: null },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    const out = await findUsage(
      { id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "https://cdn/a.mp3" },
      { userId: "u1", isAdmin: false },
    );
    expect(out.refs).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/lib/media-usage.test.ts -t "ref từ index"`
Expected: FAIL — `mediaBodyRef.findMany` never called.

- [ ] **Step 3: Implement**

In `findUsage`, after `const url = asset.url; if (!url) return …;` compute the key and add the query
to the existing `Promise.all` destructuring:

```ts
const url = asset.url;
if (!url) return { refs: [], hiddenCount: 0 };
// Khoá index — CÙNG hàm chuẩn hoá mà `syncBodyMediaRefs` dùng để ghi; hai bên
// lệch khoá thì `findUsage` im lặng bỏ sót đúng những nơi chỉ index mới biết.
const key = mediaUsageKey(url);

const [
  lessons,
  questions,
  questionOptions,
  bankQuestions,
  bankOptions,
  courses,
  avatars,
  discussions,
  bodyRefs,
] = await Promise.all([
  /* …tám query sẵn có, giữ nguyên… */
  key
    ? prisma.mediaBodyRef.findMany({
        where: { usageKey: key },
        select: {
          lessonId: true,
          bankQuestionId: true,
          lesson: { select: LESSON_SELECT },
          bankQuestion: { select: { id: true, prompt: true, ownerId: true } },
        },
      })
    : Promise.resolve([]),
]);
```

Then, before `const gated = await gateCandidates(candidates, viewer);`:

```ts
// Ref ở những chỗ SQL không đọc được (spec §7): thân bài học và media trong
// JSONB. Đi qua ĐÚNG `gateCandidates` như mọi ứng viên khác — dedup theo `key`
// nên một bài học vừa có ref SQL vừa có ref index chỉ hiện MỘT lần, và nơi
// người hỏi không được xem rơi vào `hiddenCount` chứ không lộ tên.
for (const r of bodyRefs as Array<{
  lesson?: LessonShape | null;
  bankQuestion?: { id: string; prompt: string; ownerId: string } | null;
}>) {
  if (r.lesson) candidates.push(lessonCandidate(r.lesson));
  else if (r.bankQuestion) {
    candidates.push({
      key: `bank:${r.bankQuestion.id}`,
      userId: r.bankQuestion.ownerId,
      ref: { kind: "bank", label: r.bankQuestion.prompt.slice(0, 80) },
    });
  }
}
```

- [ ] **Step 4: Run tests — green**

Run: `npx vitest run src/lib/media-usage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/lib/media-usage.test.ts
git add src/lib/media-usage.ts src/lib/media-usage.test.ts
git commit -m "feat(media): liệt kê nơi dùng phát hiện qua index, qua đúng cổng quyền"
```

---

### Task 13: Open `unusedOnly` for images — behind the fuse, with a notice

**Files:**

- Modify: `src/lib/media-usage.ts` (`usedMediaKeys` gains an image branch)
- Modify: `src/app/api/media/assets/route.ts:84-115` + the response payload
- Modify: `src/app/api/media/assets/route.test.ts` (the phase-B regression test flips — consciously)
- Modify: `src/app/teach/multimedia/MediaManager.tsx` (notice)
- Modify: `src/components/Media/MediaLibraryPicker.tsx:67-83` (restore the image filter)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `bodyIndexComplete` (Task 11).
- Produces: `GET /api/media/assets` response gains `indexIncomplete: boolean`.

**Three places encode the phase-B "images always return 0 rows" decision. All three change here, on
purpose — do not just delete the test to make things green:**

1. `src/app/api/media/assets/route.test.ts` — the test named
   _"ảnh: `unusedOnly` VẪN trả 0 dòng sau pha B (chưa có index thân bài học)"_ (`:367`).
2. `src/app/api/media/assets/route.ts:109-114` — the comment explaining why IMAGE has no branch.
3. `src/components/Media/MediaLibraryPicker.tsx:67-73` — the comment plus the `kind === "IMAGE" ? []`
   removal of the filter group.

- [ ] **Step 1: Write the failing tests**

Rewrite the phase-B regression test and add the fuse cases:

```ts
it("ảnh: cầu chì ĐÃ ĐÓNG ⇒ lọc bằng index + 8 cột SQL (pha C mở khoá lọc này)", async () => {
  prismaMock.lesson.count.mockResolvedValue(0);
  prismaMock.bankQuestion.count.mockResolvedValue(0);
  // usedMediaKeys — nhánh ảnh
  prismaMock.course.findMany.mockResolvedValue([{ coverImage: "https://cdn/used.png" }]);
  // …các findMany còn lại của nhánh ảnh trả []
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.count.mockResolvedValue(0);
  const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=IMAGE"));
  expect(res.status).toBe(200);
  const where = prismaMock.mediaAsset.findMany.mock.calls[0][0].where;
  expect(where.AND[0].OR).toEqual([
    expect.objectContaining({ kind: "IMAGE", bodyRefs: { none: {} } }),
  ]);
});

it("ảnh: cầu chì CÒN MỞ ⇒ 0 dòng KÈM ghi chú, KHÔNG phải một danh sách sai", async () => {
  prismaMock.lesson.count.mockResolvedValue(4); // còn bài học chưa index
  prismaMock.bankQuestion.count.mockResolvedValue(0);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.count.mockResolvedValue(0);
  const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=IMAGE"));
  const json = await res.json();
  expect(json.data.assets).toEqual([]);
  // Ghi chú là phần BẮT BUỘC: 0 dòng im lặng đọc thành "không có tệp nào khớp",
  // cũng là một lời nói dối — đúng thứ bất biến #5 tồn tại để chặn.
  expect(json.data.indexIncomplete).toBe(true);
  const where = prismaMock.mediaAsset.findMany.mock.calls[0][0].where;
  expect(where.AND[0]).toEqual({ kind: { in: [] } });
});

it("cầu chì mở cũng khoá luôn nhánh video/audio — cùng một sự thật, không nói hai kiểu", async () => {
  prismaMock.lesson.count.mockResolvedValue(1);
  prismaMock.bankQuestion.count.mockResolvedValue(0);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.count.mockResolvedValue(0);
  const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1"));
  const json = await res.json();
  expect(json.data.indexIncomplete).toBe(true);
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/app/api/media/assets/route.test.ts`
Expected: FAIL — no `indexIncomplete` field, IMAGE still has no branch.

- [ ] **Step 3: Extend `usedMediaKeys` with the image branch**

In `src/lib/media-usage.ts`, change the signature to
`usedMediaKeys(want: { video: boolean; audio: boolean; image: boolean })`, add `imageUrls: string[]`
to the return, and collect distinct values from the **same eight columns** `countUsage` reads —
`Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`,
`BankQuestionOption.mediaUrl`, `Course.coverImage`, `Course.bgImage`, `User.image`,
`DiscussionMessage.imageUrl`. Replace the "IMAGE cố ý vắng mặt" doc block with:

```ts
 * IMAGE có mặt từ PHA C: 8 cột SQL ở đây, cộng với `bodyRefs: { none: {} }` phía
 * nơi gọi cho phần thân bài. Hai vế phải đi CÙNG nhau — chỉ một vế là lọc nói dối.
 * `notIn` của tập ảnh vẫn là điểm cần ĐO LẠI nếu số ảnh làm cover/bg/media câu hỏi
 * vượt ~2000 (spec §10), khi đó chuyển sang `NOT EXISTS` raw.
```

- [ ] **Step 4: Rewrite the `unusedOnly` block in `assets/route.ts`**

```ts
// "Chưa dùng" lọc NGAY TRONG TRUY VẤN (lý do: xem khối cũ — lọc sau phân
// trang làm trang 1 hụt dòng và `total` đếm cả dòng đã bị loại).
//
// PHA C: cầu chì trước, lọc sau. Còn bài học `bodyIndexedAt = null` (hoặc câu
// hỏi ngân hàng `indexedAt = null`) trong phạm vi này ⇒ chưa ai chứng minh
// được "chưa dùng", nên trả 0 dòng KÈM `indexIncomplete` để UI nói ra lý do,
// thay vì một danh sách sai hoặc một câu "không có tệp nào khớp" im lặng.
// Áp cho CẢ BA loại: audio/video dán vào khối `videoEmbed` cũng nằm trong
// thân bài, nên nói "đã soi hết" cho chúng mà chưa index cũng là nói dối.
let indexIncomplete = false;
if (unusedOnly) {
  const scopeOwnerId = user.role === "admin" ? null : user.id;
  indexIncomplete = !(await bodyIndexComplete(scopeOwnerId));
  if (indexIncomplete) {
    where.AND = [{ kind: { in: [] } }];
  } else {
    const wantVideo = !kinds.length || kinds.includes("VIDEO");
    const wantAudio = !kinds.length || kinds.includes("AUDIO");
    const wantImage = !kinds.length || kinds.includes("IMAGE");
    const used = await usedMediaKeys({
      video: wantVideo,
      audio: wantAudio,
      image: wantImage,
    });
    const branches: Record<string, unknown>[] = [];
    // `notIn: []` là câu SQL vô nghĩa; và một cột NULL thì `NOT IN` trả NULL
    // ⇒ phải nêu nhánh `null` ra, nếu không file chưa có url sẽ biến mất dù
    // nó đúng là chưa dùng.
    if (wantVideo) {
      branches.push(
        used.videoIds.length
          ? {
              kind: "VIDEO",
              bodyRefs: { none: {} },
              OR: [{ bunnyVideoId: null }, { bunnyVideoId: { notIn: used.videoIds } }],
            }
          : { kind: "VIDEO", bodyRefs: { none: {} } },
      );
    }
    if (wantAudio) {
      branches.push(
        used.audioUrls.length
          ? {
              kind: "AUDIO",
              bodyRefs: { none: {} },
              OR: [{ url: null }, { url: { notIn: used.audioUrls } }],
            }
          : { kind: "AUDIO", bodyRefs: { none: {} } },
      );
    }
    if (wantImage) {
      // `bodyRefs: { none: {} }` là 0 tham số và đi qua index `assetId` —
      // đây là lý do pha C chọn bảng ref thay vì một cột mảng khoá trên Lesson.
      branches.push(
        used.imageUrls.length
          ? {
              kind: "IMAGE",
              bodyRefs: { none: {} },
              OR: [{ url: null }, { url: { notIn: used.imageUrls } }],
            }
          : { kind: "IMAGE", bodyRefs: { none: {} } },
      );
    }
    where.AND = [branches.length ? { OR: branches } : { kind: { in: [] } }];
  }
}
```

and add `indexIncomplete` to the `jsonOk({...})` payload.

- [ ] **Step 5: i18n**

`src/i18n/messages/vi.ts`, in the `teach.media` block:

```ts
      indexIncomplete:
        "Chưa lọc được: hệ thống vẫn đang rà lượt dùng trong thân bài học. Trong lúc chờ, bộ lọc này để trống thay vì hiện một danh sách có thể sai.",
```

`src/i18n/messages/en.ts`, same key:

```ts
      indexIncomplete:
        "Can't filter yet: lesson bodies are still being scanned for usage. Until that finishes this filter stays empty rather than showing a list that may be wrong.",
```

- [ ] **Step 6: Surface it in `MediaManager`**

Add `const [indexIncomplete, setIndexIncomplete] = useState(false);` beside the other list state,
`setIndexIncomplete(json.data.indexIncomplete ?? false);` in `load()` (beside
`setTrashedBytes(...)`, `MediaManager.tsx:231`), and render right after the error alert
(`MediaManager.tsx:717`):

```tsx
{
  indexIncomplete && filters.unusedOnly ? (
    <ModernAlert severity="info" sx={{ mb: 2 }}>
      {t("teach.media.indexIncomplete")}
    </ModernAlert>
  ) : null;
}
```

- [ ] **Step 7: Restore the image filter in `MediaLibraryPicker`**

Replace the `...(kind === "IMAGE" ? [] : ([...] as FilterGroup[]))` block (`:67-83`) with the plain
group, and replace the comment with:

```tsx
    // Từ pha C (spec 2026-08-08 §7) ảnh CÓ index thân bài + cầu chì
    // `Lesson.bodyIndexedAt`, nên "chưa dùng" cho ảnh không còn là lời nói dối và
    // nhóm này quay lại cho MỌI loại. Khi cầu chì còn mở, API trả 0 dòng kèm
    // `indexIncomplete` — bề mặt này không có chỗ hiện ghi chú, nên nó chỉ rỗng;
    // `MediaManager` là nơi nói ra lý do.
    {
      name: "unusedOnly",
      label: t("editor.media.filterUsage"),
      type: "single",
      options: [{ value: "1", label: t("teach.media.unusedOnly") }],
    },
```

- [ ] **Step 8: Run tests — green**

```bash
npx vitest run src/app/api/media src/lib/media-usage.test.ts src/app/teach/multimedia src/components/Media
npm run test:i18n 2>/dev/null || npx tsx scripts/check-i18n.ts
```

Expected: PASS; i18n check reports no missing key in either language.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts src/app/teach/multimedia/MediaManager.tsx src/components/Media/MediaLibraryPicker.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/lib/media-usage.ts src/app/api/media/assets src/app/teach/multimedia src/components/Media src/i18n/messages
git commit -m "feat(media): mở lọc chưa-dùng cho ảnh sau cầu chì, kèm ghi chú khi chưa rà xong"
```

---

### Task 14: Invariant tests only phase C can have

**Files:**

- Modify: `src/app/api/media/assets/[id]/route.test.ts`
- Modify: `src/app/api/lessons/[id]/content/route.test.ts`

These are the behaviours the whole plan exists for. Each must be red before the earlier tasks land
and green after — if any is green with the code from Task 11–13 reverted, the test is wrong.

- [ ] **Step 1: 409 now blocks an image embedded in a lesson BODY (all four roles)**

```ts
describe("DELETE — ảnh nhúng trong THÂN BÀI (pha C)", () => {
  const bodyRefImage = () => {
    // Ảnh không nằm ở cột SQL nào; chỉ index thân bài biết.
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([
      { usageKey: "courses/a", _count: { _all: 1 } },
    ]);
    prismaMock.lesson.count.mockResolvedValue(0);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
  };

  it("owner ⇒ 409 IN_USE, kèm usedCount trong details", async () => {
    bodyRefImage();
    // asset IMAGE của u1, url cloudinary → usageKey "courses/a"
    const res = await DELETE(makeReq("http://x/api/media/assets/m1", { method: "DELETE" }), {
      params: Promise.resolve({ id: "m1" }),
    });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe("IN_USE");
    expect(json.details.usedCount).toBe(1);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("student ⇒ 403 (không tới được chốt 409)", async () => {
    /* auth student */
    const res = await DELETE(/* … */);
    expect(res.status).toBe(403);
  });

  it("giáo viên khác — kể cả co-teacher ACCEPTED ⇒ 404 (media scope cứng theo ownerId)", async () => {
    /* auth teacher u2, asset.ownerId = u1 */
    const res = await DELETE(/* … */);
    expect(res.status).toBe(404);
  });

  it("admin ?force=1 ⇒ vượt được 409 và vẫn vào thùng rác (7 ngày hoàn tác)", async () => {
    bodyRefImage();
    const res = await DELETE(
      makeReq("http://x/api/media/assets/m1?force=1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "m1" }) },
    );
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
  });
});
```

- [ ] **Step 2: The phase-A sidecar still works, unchanged, for a trashed image**

```ts
it("sidecar trashedMedia của pha A vẫn hoạt động y như cũ — pha C không đụng đường đọc", async () => {
  // ảnh đã vào thùng rác, doc có ảnh đó
  const res = await GET(/* GET /api/lessons/l1/content */);
  const json = await res.json();
  expect(json.data.trashedMedia).toEqual(["https://cdn/a.png"]);
  // và doc trả về KHÔNG đổi một byte
  expect(json.data.content).toEqual(originalDoc);
});
```

- [ ] **Step 3: The anti-data-loss regression still holds with the index in place**

```ts
it("nạp doc có ảnh trong thùng rác ⇒ PUT lại y nguyên ⇒ R2 vẫn còn URL gốc (bất biến #2)", async () => {
  const loaded = (await (await GET(/* … */)).json()).data.content;
  await PUT(
    makeReq("http://x/api/lessons/l1/content", { method: "PUT", body: { content: loaded } }),
    {
      params: Promise.resolve({ id: "l1" }),
    },
  );
  expect(writeLessonContent).toHaveBeenCalledWith("c1", "l1", originalDoc);
  expect(JSON.stringify(writeLessonContent.mock.calls[0][2])).toContain("https://cdn/a.png");
});
```

- [ ] **Step 4: Run them**

```bash
npx vitest run "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/lessons/[id]/content/route.test.ts"
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/lessons/[id]/content/route.test.ts"
git add "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/lessons/[id]/content/route.test.ts"
git commit -m "test(media): chốt 409 cho ảnh trong thân bài, sidecar và chống mất dữ liệu"
```

---

### Task 15: Run the backfill, verify everything, write the record

**Files:**

- Modify: `docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md`
- Modify: `docs/changelogs.html` (append `D-353`)
- Memory: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\media-trash-epic-phase-a.md` + `MEMORY.md`

- [ ] **Step 1: Dry-run the backfill and report the scale to the owner**

```bash
npm run db:backfill:media-refs -- --dry-run
```

Expected output: counts for `MediaAsset`, `Lesson`, `BankQuestion` plus any `BỎ QUA` lines. **Stop
and show the owner the numbers before running it for real** — this is the step that closes the fuse
on production data.

- [ ] **Step 2: Run the backfill for real (after owner approval)**

```bash
npm run db:backfill:media-refs
```

Expected: `Xong.` with `skipped = 0`, or a listed set of lesson ids whose bodies are not JSON. Any
skipped lesson keeps the fuse open **by design** — report them, do not force-stamp.

- [ ] **Step 3: Full verification**

```bash
npm run lint
npm run build
npm test
```

Expected: lint clean apart from the **9 pre-existing errors in `src/components/icons/*.js`**;
build green; test suite green with **no** reduction from the 645 files / 7238 tests baseline (this
plan adds files and tests, so both numbers should go up).

- [ ] **Step 4: Coverage on the new code**

```bash
npm run test:coverage -- src/lib/media-usage-key.ts src/lib/media-ref-keys.ts src/lib/media-body-refs.ts
```

Expected: ≥70% **branches** on the new files (D-234). Do **not** lower
`coverage-baseline.json` or the floor in `vitest.config.ts` for any reason.

- [ ] **Step 5: Update the spec**

Change the header to `**Status:** pha A + B + C thi hành xong` and add
`**Decision Log entry:** D-351 (pha A), D-352 (pha B), D-353 (pha C)`. Add a short block under §7
recording the three deviations from the "Deviations" section at the top of this plan (`source`
column, the wider JSONB set, `videoEmbed` in the body index) plus the two documented non-goals.

- [ ] **Step 6: Append the Decision Log entry**

`Edit` only the `];` tail of `docs/changelogs.html` — do **not** read the whole file (~100k tokens).

```js
,{ "id":"D-353", "date":"2026-08-08", "decision":"**Index thân bài học + late binding (pha C thùng rác media).** Bảng `MediaBodyRef` khoá theo `usageKey` chuẩn hoá (`src/lib/media-usage-key.ts`) đánh index những tham chiếu SQL không đọc được: thân bài học (block JSON trên R2) và media nằm trong JSONB `Question.data`/`BankQuestion.data`. `usageComplete` không còn là hằng theo kind — nó là cầu chì thật (`Lesson.bodyIndexedAt` + `BankQuestion.indexedAt`). Lọc **chưa dùng** mở cho ảnh, nhưng chỉ khi cầu chì đã đóng; còn mở thì trả 0 dòng **kèm ghi chú** chứ không phải một danh sách sai.",
   "notes":"Ba chỗ chệch spec §7, đều bắt buộc: (1) `MediaBodyRef` cần cột `source` — thân bài và quiz của CÙNG một bài học đều neo vào `lessonId`, thiếu nó thì lưu quiz xoá sạch ref của thân bài; (2) ổ media JSONB rộng hơn spec nói — ngoài `classification.cards[].mediaUrl` còn `pairs[].leftMedia/rightMedia.url` và `group.children[].options[].mediaUrl` (option con GROUP nằm inline, KHÔNG có row `QuestionOption`); (3) index gom cả `videoEmbed.url`, vì URL audio/video dán vào khối video trong thân bài là ref thật mà trước pha C không ai đếm — tức `usedMediaKeys` vẫn khai audio 'đã soi hết'. Bẫy đã đóng: xoá quiz KHÔNG cascade ref (ref neo `lessonId` chứ không `quizId`) nên `DELETE …/quiz` phải tự dọn; `collectQuestionMediaUrls` CỐ Ý bỏ `mediaUrl` cấp câu hỏi/option để không đếm đôi với 8 cột SQL của pha B; bài học/câu hỏi tạo mới đóng dấu cầu chì NGAY lúc tạo, nếu không mỗi lần tạo bài học mới là cầu chì mở lại và cả thư viện về nhãn 'Không xác định'. Cố ý KHÔNG làm: `replace` không re-point `MediaBodyRef` (sửa được thì phải viết lại body JSON — bất biến #2 cấm); cầu chì scope theo owner nên ref chéo chủ sở hữu vẫn có thể đếm thiếu cho tới khi backfill chạy xong.",
   "tags":["Media","Database","Testing"] }
```

- [ ] **Step 7: Update memory (outside the repo)**

Update `media-trash-epic-phase-a.md`: phase C done, all three phases on
`feat/media-trash-phase-a`, still unmerged; the backfill must run before the fuse closes on
production; the three spec deviations; and the fact that the phase-B `unusedOnly` regression test
was flipped deliberately (it is no longer a guard). Keep the `MEMORY.md` index line pointing at it
and refresh its hook.

- [ ] **Step 8: Commit the docs**

```bash
npx prettier --write docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md
git add docs/
git commit -F <(printf 'docs: D-353 — index thân bài học, late binding, backfill (pha C)\n')
```

---

## Self-review notes

**Spec coverage.** §7's six bullets map to: normalisation → Task 1; hook → Tasks 6–9; delete needs
no hook → verified (lesson/module/course cascade), **except** quiz delete, covered in Task 7; late
binding → Task 5; backfill → Task 10; `unusedOnly` + fuse → Tasks 11 and 13. §6's deferred
`classification.cards[].mediaUrl` → Task 3. §11's phase-C test list → Tasks 3, 4, 5, 10, 11, 13, 14.
§4's data model → Task 2, with the `source` correction recorded.

**Not covered, on purpose** (all stated in the Deviations section and the D-353 notes): `replace`
re-pointing `MediaBodyRef`; cross-owner fuse scope; a trash bin for `LessonAttachment` (spec §3
invariant #4 explicitly scopes itself to `MediaAsset`).

**Risk the executor must keep watching:** every task that adds a query to `countUsage` /
`findUsage` / the assets route can silently break unrelated tests through `prismaMock`'s
`undefined`-not-`[]` behaviour. When a test in a file you did not touch goes red, check the mock
helpers first (`mockNoAudioRefs` / `mockNoImageRefs`) before assuming a real regression.
