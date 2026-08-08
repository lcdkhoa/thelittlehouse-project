# Thùng rác media (pha A) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành plan
> này theo từng task (Inline Execution). **KHÔNG dùng `subagent-driven-development`** — `CLAUDE.md`
> §Conventions cấm. Các step dùng checkbox (`- [ ]`) để theo dõi.

**Goal:** Mọi lệnh xoá media đi qua **thùng rác 7 ngày** thay vì xoá thẳng bits trên provider; ảnh
trong thân bài học **ẩn ngay** khi file vào thùng rác; và ba con số dung lượng đang lệch nhau được
kéo về **một nguồn sự thật**.

**Architecture:** Ba cột mới trên `MediaAsset` (`deletedAt`/`deletedById`/`purgeWarnedAt`) làm trục
"trong thùng rác", độc lập với `status` (vòng đời upload). Logic dùng chung nằm ở
`src/lib/media-trash.ts` để route và cron không cãi nhau. Việc "ẩn" đi qua **sidecar
`trashedMedia`** + một React context mà `ContentImage` đọc — **không bao giờ** sửa block JSON.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 + PostgreSQL (Supabase), Vitest +
RTL, Vercel Cron.

**Spec:** `docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md` (pha A).
Pha B (đếm lượt dùng của ảnh) và pha C (index thân bài) là plan riêng, **không** làm ở đây.

## Global Constraints

- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ đọc tận mắt trong repo.
- **Bất biến #2 của spec — TUYỆT ĐỐI KHÔNG transform block JSON.** Đường đọc của editor cũng là
  đường ghi (`BlockEditor.tsx:75` fetch, `:123` PUT); một transform sẽ bị autosave đóng đinh lên R2
  và xoá vĩnh viễn URL ảnh gốc. Việc ẩn chỉ đi qua sidecar + renderer.
- **Placeholder quyết theo BỀ MẶT, không theo VAI.** Player ⇒ ẩn; editor ⇒ badge. Rẽ theo vai sẽ làm
  `simulate=1` (D-349) mất trung thực.
- **Trashed vẫn tính quota** (quyết định owner) — `usedBytesForOwner` **không** được lọc `deletedAt`.
- **Admin bypass** mọi ownership check; `?force=1` chỉ bỏ qua 409 IN_USE, không phải bỏ qua thùng rác.
- **Mọi chữ người dùng thấy phải có i18n cả `vi` và `en`** (D-200).
- **Báo lỗi 3 tầng:** lỗi thuộc một ô ⇒ helper text dưới ô (không toast); nghiệp vụ ⇒ `ModernAlert`;
  500/mất mạng ⇒ toast. Server trả **key i18n**, client **không được** vứt body lỗi.
- **Reuse component sẵn có** (`ModernTabs`, `ModernTable`, `ModernDialog`, `ModernChip`,
  `ModernButton`, `ModernAlert`). Cần sửa component dùng chung ⇒ **hỏi owner trước**.
- **Test đủ 4 vai (D-213):** student ⇒ 403; teacher **không phải owner (kể cả co-teacher ACCEPTED)**
  ⇒ 404; owner ⇒ OK; admin ⇒ bypass. Ma trận này đúng vì scope media cứng theo `ownerId`
  (`assets/[id]/route.ts:147`).
- **Ngưỡng test:** ~70% trên code mới; file mới trong `src/lib/`, `src/app/api/**`, `scripts/` ⇒
  **phải** có `.test.ts`; bug fix ⇒ test đỏ TRƯỚC.
- **Prettier:** chỉ `npx prettier --write <file đã sửa>`. **KHÔNG** `npm run format`.
- **Commit:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** trailer `Co-Authored-By:`.
- **Migration:** `prisma migrate dev` **không chạy được** ở máy này (shadow DB thiếu schema `auth`
  của Supabase). Hand-author SQL rồi `npm run db:migrate:deploy`.

## Nền đã có — đọc trước khi bắt đầu

| Thứ                     | Ở đâu                                                    | Ghi chú                                                                                                                                       |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Model `MediaAsset`      | `prisma/schema.prisma:925`, `@@map("media_assets")`      | `url` và `bunnyVideoId` đều `@unique`                                                                                                         |
| List + storage bar      | `src/app/api/media/assets/route.ts`                      | `:133-136` tự `aggregate` thay vì gọi `usedBytesForOwner` ⇒ lệch cổng chặn                                                                    |
| Detail / PATCH / DELETE | `src/app/api/media/assets/[id]/route.ts`                 | `:151` force, `:160` 409 IN_USE, `:204-214` provider cleanup                                                                                  |
| Replace                 | `src/app/api/media/assets/[id]/replace/route.ts`         | `:49` chặn IMAGE, `:96-104` **xoá bits gốc ngay**                                                                                             |
| Đếm lượt dùng           | `src/lib/media-usage.ts`                                 | IMAGE cố ý không có nhánh (pha B mới mở)                                                                                                      |
| Quota                   | `src/lib/media-storage.ts`                               | `usedBytesForOwner` **đã** cộng `LessonAttachment`                                                                                            |
| Đăng ký upload          | `src/lib/media-assets.ts`                                | `createMediaAsset`, `resolveOwnerId`                                                                                                          |
| Cron mẫu                | `src/app/api/cron/notifications-cleanup/route.ts:16-20`  | Bearer `CRON_SECRET`, thiếu secret ⇒ 401                                                                                                      |
| Thông báo               | `src/lib/notifications.ts:221`                           | `createTransactionalNotification({userId,title,body,ctaUrl,icon,data})`; text tiếng Việt cứng (tiền lệ `classes/[id]/invites/route.ts:91-96`) |
| Ảnh trong body          | `renderDoc.tsx:220` node `contentImage` → `ContentImage` | `ContentImage` **dùng chung** editor NodeView + player renderer                                                                               |
| Body bài học            | `src/utils/lesson-content.ts`                            | 1 slot R2 cho READING/ASSIGNMENT/VIDEO/AUDIO instructions                                                                                     |
| Upload ảnh              | `src/app/api/media/upload-image/route.ts:32-33`          | trần **5 MB** > trần body Vercel **4.5 MB**                                                                                                   |
| Client upload           | `src/components/Media/upload-helpers.ts:67`              | `uploadImageFile`                                                                                                                             |
| Chuyển chủ              | `src/lib/owner-transfer.ts:155,176,397`                  | 3 lỗi kế toán, xem Task 9                                                                                                                     |
| Test harness route      | `src/app/api/media/assets/[id]/route.test.ts:1-60`       | `prismaMock` + mock `@/lib/auth` kèm `AuthError`                                                                                              |

## File Structure

**Tạo mới**

| File                                                         | Trách nhiệm                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `prisma/migrations/20260808120000_media_trash/migration.sql` | 3 cột + 1 index                                                                                      |
| `src/lib/media-trash.ts`                                     | Hằng số retention, `deleteProviderBits`, `purgeAsset`, `daysLeftBeforePurge`, `trashedBytesForOwner` |
| `src/lib/media-trash.test.ts`                                | Unit test cho lib trên                                                                               |
| `src/app/api/media/assets/[id]/restore/route.ts`             | `POST` khôi phục                                                                                     |
| `src/app/api/media/assets/[id]/restore/route.test.ts`        | 4 vai + trạng thái sai                                                                               |
| `src/app/api/cron/media-purge/route.ts`                      | Cảnh báo → purge theo lô → báo lỗ                                                                    |
| `src/app/api/cron/media-purge/route.test.ts`                 | Auth, 24h, lô 50, mồ côi, báo lỗ                                                                     |
| `src/components/content/TrashedMediaContext.tsx`             | Provider + hook; `mode: "hide" \| "badge"`                                                           |
| `src/components/content/TrashedMediaContext.test.tsx`        | Hai mode + default rỗng                                                                              |
| `src/lib/image-compress.ts`                                  | Thu nhỏ ảnh ở client bằng canvas                                                                     |
| `src/lib/image-compress.test.ts`                             | Ngưỡng + trả nguyên file khi đã nhỏ                                                                  |

**Sửa**

| File                                             | Sửa gì                                                |
| ------------------------------------------------ | ----------------------------------------------------- |
| `prisma/schema.prisma:925-972`                   | 3 cột + index                                         |
| `src/app/api/media/assets/[id]/route.ts`         | DELETE ⇒ trash; `?permanent=1`; PATCH 409 khi trashed |
| `src/app/api/media/assets/route.ts`              | lọc `deletedAt: null`; `?trashed=1`; số dung lượng    |
| `src/app/api/media/assets/[id]/replace/route.ts` | bits cũ vào thùng rác thay vì xoá                     |
| `src/lib/media-storage.ts`                       | `trashedMb` trong `FeatureError`                      |
| `src/app/api/media/upload-image/route.ts`        | trần 4 MB                                             |
| `src/components/Media/upload-helpers.ts`         | nén trước khi gửi                                     |
| `src/app/api/lessons/[id]/content/route.ts`      | sidecar `trashedMedia`                                |
| `src/app/courses/[slug]/learn/page.tsx`          | tính + truyền `trashedMedia`                          |
| `src/components/content/ContentImage.tsx`        | đọc context ⇒ placeholder/badge                       |
| `src/lib/owner-transfer.ts`                      | 3 lỗi kế toán                                         |
| `src/app/teach/multimedia/MediaManager.tsx`      | tab thùng rác, hành động, thanh dung lượng, copy      |
| `src/i18n/messages/{vi,en}.ts`                   | chữ mới                                               |
| `vercel.json`                                    | cron `0 5 * * *`                                      |
| `docs/changelogs.html`                           | entry Decision Log                                    |

---

### Task 1: Schema + migration

**Files:**

- Modify: `prisma/schema.prisma:925-972`
- Create: `prisma/migrations/20260808120000_media_trash/migration.sql`

**Interfaces:**

- Produces: `MediaAsset.deletedAt: Date | null`, `MediaAsset.deletedById: string | null`,
  `MediaAsset.purgeWarnedAt: Date | null` — mọi task sau dùng đúng ba tên này.

- [ ] **Step 1: Thêm cột vào schema**

Trong `model MediaAsset`, ngay dưới `courseId`/`updatedAt` (giữ thứ tự nhóm cho dễ đọc):

```prisma
  // ── Thùng rác (spec 2026-08-08) ──
  // null = đang hoạt động. Có giá trị = trong thùng rác và đây là mốc đếm 7 ngày.
  // Trục ĐỘC LẬP với `status` (status mô tả vòng đời upload: UPLOADING/READY/FAILED);
  // nhồi hai nghĩa vào một cột sẽ buộc mọi filter `status` sẵn có phải nhớ nghĩa mới.
  deletedAt     DateTime?
  deletedById   String?
  // Đã gửi thông báo "còn 2 ngày" chưa. Thiếu cột này thì cron gửi lại mỗi ngày.
  purgeWarnedAt DateTime?

  @@index([ownerId, deletedAt])
```

- [ ] **Step 2: Hand-author migration**

```sql
-- Thùng rác media (spec 2026-08-08) — thuần cộng thêm, không xoá gì.
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "purgeWarnedAt" TIMESTAMP(3);

CREATE INDEX "media_assets_ownerId_deletedAt_idx" ON "littlehouse"."media_assets"("ownerId", "deletedAt");
```

- [ ] **Step 3: Áp migration + sinh client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration `20260808120000_media_trash` applied; client sinh lại không lỗi.

- [ ] **Step 4: Kiểm client có cột mới**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | head -20`
Expected: không có lỗi nào liên quan `deletedAt`/`purgeWarnedAt`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260808120000_media_trash/migration.sql
git commit -m "feat(media): cột thùng rác cho MediaAsset"
```

---

### Task 2: `src/lib/media-trash.ts`

**Files:**

- Create: `src/lib/media-trash.ts`
- Test: `src/lib/media-trash.test.ts`

**Interfaces:**

- Consumes: cột từ Task 1; `deleteBunnyVideo` (`@/utils/bunny-stream`), `deleteObject`
  (`@/utils/cloudflare-bucket`), `cloudinary.uploader.destroy`.
- Produces:
  - `TRASH_RETENTION_DAYS = 7`, `TRASH_WARN_DAYS = 5`, `PURGE_BATCH_SIZE = 50`
  - `daysLeftBeforePurge(deletedAt: Date, now?: Date): number`
  - `deleteProviderBits(asset: ProviderBits): Promise<void>`
  - `purgeAsset(asset: PurgeTarget, now?: Date): Promise<{ refs: UsageRef[] }>`
  - `trashedBytesForOwner(ownerId: string): Promise<number>`

- [ ] **Step 1: Viết test đỏ**

`src/lib/media-trash.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));
vi.mock("@/lib/media-usage", () => ({ findUsage: vi.fn().mockResolvedValue([]) }));
vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { destroy: vi.fn() } } }));

import { v2 as cloudinary } from "cloudinary";
import { daysLeftBeforePurge, purgeAsset, trashedBytesForOwner } from "./media-trash";
import { findUsage } from "@/lib/media-usage";
import { deleteBunnyVideo } from "@/utils/bunny-stream";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("daysLeftBeforePurge", () => {
  it("trả 7 ngay lúc vừa bỏ vào thùng rác", () => {
    const now = new Date("2026-08-10T00:00:00Z");
    expect(daysLeftBeforePurge(now, now)).toBe(7);
  });

  it("trả 2 ở ngày thứ 5", () => {
    expect(
      daysLeftBeforePurge(new Date("2026-08-05T00:00:00Z"), new Date("2026-08-10T00:00:00Z")),
    ).toBe(2);
  });

  it("không bao giờ âm", () => {
    expect(
      daysLeftBeforePurge(new Date("2026-07-01T00:00:00Z"), new Date("2026-08-10T00:00:00Z")),
    ).toBe(0);
  });
});

describe("purgeAsset", () => {
  it("tính ref TRƯỚC khi xoá row — nếu tính sau thì mối nối đã đứt và báo-lỗ luôn rỗng", async () => {
    const order: string[] = [];
    vi.mocked(findUsage).mockImplementation(async () => {
      order.push("findUsage");
      return [{ kind: "lesson", label: "Bài 1", lessonId: "l1" }] as never;
    });
    prismaMock.mediaAsset.delete.mockImplementation(async () => {
      order.push("delete");
      return {} as never;
    });

    const res = await purgeAsset({
      id: "m1",
      kind: "VIDEO",
      bunnyVideoId: "bv1",
      url: null,
      providerKey: null,
    });

    expect(order).toEqual(["findUsage", "delete"]);
    expect(res.refs).toHaveLength(1);
    expect(deleteBunnyVideo).toHaveBeenCalledWith("bv1");
  });

  it("provider lỗi thì row vẫn bị xoá (best-effort như route hiện tại)", async () => {
    vi.mocked(cloudinary.uploader.destroy).mockRejectedValueOnce(new Error("boom"));
    await expect(
      purgeAsset({ id: "m2", kind: "IMAGE", bunnyVideoId: null, url: "u", providerKey: "pk" }),
    ).resolves.toBeTruthy();
    expect(prismaMock.mediaAsset.delete).toHaveBeenCalledWith({ where: { id: "m2" } });
  });
});

describe("trashedBytesForOwner", () => {
  it("chỉ cộng row đang ở thùng rác, bỏ FAILED", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 2048 } } as never);
    await expect(trashedBytesForOwner("u1")).resolves.toBe(2048);
    expect(prismaMock.mediaAsset.aggregate).toHaveBeenCalledWith({
      where: { ownerId: "u1", deletedAt: { not: null }, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    });
  });
});
```

- [ ] **Step 2: Chạy test để thấy ĐỎ**

Run: `npx vitest run src/lib/media-trash.test.ts`
Expected: FAIL — `Failed to resolve import "./media-trash"`.

- [ ] **Step 3: Viết `src/lib/media-trash.ts`**

```ts
import "server-only";
import { v2 as cloudinary } from "cloudinary";
import { findUsage, type UsageRef } from "@/lib/media-usage";
import { prisma } from "@/lib/prisma";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/** Owner chốt 2026-08-08: giữ 7 ngày, cảnh báo khi còn 2 ngày (tức ngày thứ 5). */
export const TRASH_RETENTION_DAYS = 7;
export const TRASH_WARN_DAYS = 5;
/**
 * Vercel cắt function ở 300s (vercel.com/docs/functions/limitations). N lệnh gọi
 * provider tuần tự sẽ đứt giữa đường, nên purge theo lô; xử lý idempotent nên
 * lần chạy sau tiếp tục đúng chỗ dở.
 */
export const PURGE_BATCH_SIZE = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ProviderBits {
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  bunnyVideoId: string | null;
  url: string | null;
  providerKey: string | null;
}

export interface PurgeTarget extends ProviderBits {
  id: string;
}

/** Số ngày còn lại trước khi purge; 0 khi đã tới hạn. */
export function daysLeftBeforePurge(deletedAt: Date, now: Date = new Date()): number {
  const elapsed = (now.getTime() - deletedAt.getTime()) / DAY_MS;
  return Math.max(0, Math.ceil(TRASH_RETENTION_DAYS - elapsed));
}

/**
 * Xoá bits trên provider. Best-effort — hàm này KHÔNG ném, y như route hiện tại
 * (`assets/[id]/route.ts:212-214`): row DB đã là nguồn sự thật, và một lỗi mạng
 * ở Cloudinary không được phép làm cả lượt purge đứt.
 */
export async function deleteProviderBits(asset: ProviderBits): Promise<void> {
  try {
    if (asset.kind === "VIDEO" && asset.bunnyVideoId) {
      await deleteBunnyVideo(asset.bunnyVideoId);
    } else if (asset.kind === "AUDIO" && asset.providerKey) {
      await deleteObject(asset.providerKey);
    } else if (asset.kind === "IMAGE" && asset.providerKey) {
      await cloudinary.uploader.destroy(asset.providerKey);
    }
  } catch (err) {
    console.error("[media] provider cleanup failed for", asset.providerKey, err);
  }
}

/**
 * Xoá vĩnh viễn. Trả về những ref CÒN LẠI để nơi gọi báo lỗ cho owner.
 *
 * Thứ tự bắt buộc: **tính ref TRƯỚC khi xoá row**. Sau khi row biến mất,
 * `MediaBodyRef.assetId` (pha C) là `SetNull` và các cột đối chiếu vẫn còn URL
 * chết — nghĩa là không còn cách nào dựng lại danh sách, và thông báo báo-lỗ sẽ
 * luôn rỗng: một tính năng an toàn xanh vỏ.
 */
export async function purgeAsset(asset: PurgeTarget): Promise<{ refs: UsageRef[] }> {
  const refs = await findUsage({
    id: asset.id,
    kind: asset.kind,
    bunnyVideoId: asset.bunnyVideoId,
    url: asset.url,
  });
  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  await deleteProviderBits(asset);
  return { refs };
}

/** Số byte đang nằm trong thùng rác của một owner (để UI hiện tách). */
export async function trashedBytesForOwner(ownerId: string): Promise<number> {
  const agg = await prisma.mediaAsset.aggregate({
    where: { ownerId, deletedAt: { not: null }, status: { not: "FAILED" } },
    _sum: { sizeBytes: true },
  });
  return agg._sum.sizeBytes ?? 0;
}
```

- [ ] **Step 4: Chạy test để thấy XANH**

Run: `npx vitest run src/lib/media-trash.test.ts`
Expected: PASS (7 test).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-trash.ts src/lib/media-trash.test.ts
git add src/lib/media-trash.ts src/lib/media-trash.test.ts
git commit -m "feat(media): lib thùng rác — retention, purge tính ref trước khi xoá"
```

---

### Task 3: `DELETE` ⇒ bỏ vào thùng rác, `?permanent=1` mới xoá thật

**Files:**

- Modify: `src/app/api/media/assets/[id]/route.ts:136-232`
- Test: `src/app/api/media/assets/[id]/route.test.ts`

**Interfaces:**

- Consumes: `purgeAsset` từ Task 2.
- Produces: hợp đồng `DELETE`: mặc định ⇒ trash (200 `{ trashed: true }`); `?permanent=1` ⇒ xoá thật
  (200 `{ deleted: true }`); row đã trashed + không `permanent` ⇒ 409 `ALREADY_TRASHED`; row chưa
  trashed + `permanent=1` ⇒ 409 `NOT_TRASHED`.

- [ ] **Step 1: Viết test đỏ (nối vào file test sẵn có)**

```ts
describe("DELETE — thùng rác", () => {
  const asset = {
    id: "m1",
    kind: "IMAGE",
    bunnyVideoId: null,
    url: "https://res.cloudinary.com/x/a.png",
    providerKey: "courses/a",
    name: "a.png",
    ownerId: "u1",
    deletedAt: null,
  };

  it("mặc định là bỏ vào thùng rác, KHÔNG gọi provider cleanup", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(asset as never);
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "m1" },
        data: expect.objectContaining({ deletedById: "u1" }),
      }),
    );
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
    expect(vi.mocked(cloudinary.v2.uploader.destroy)).not.toHaveBeenCalled();
  });

  it("bỏ vào thùng rác lần hai ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...asset,
      deletedAt: new Date("2026-08-08"),
    } as never);
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
  });

  it("?permanent=1 trên row CHƯA ở thùng rác ⇒ 409 (không cho xoá vĩnh viễn một cú)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(asset as never);
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(
      makeReq(undefined, "http://x/api/media/assets/m1?permanent=1"),
      params,
    );
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it("?permanent=1 trên row ĐÃ ở thùng rác ⇒ xoá row + bits", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...asset,
      deletedAt: new Date("2026-08-01"),
    } as never);
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(
      makeReq(undefined, "http://x/api/media/assets/m1?permanent=1"),
      params,
    );
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.delete).toHaveBeenCalledWith({ where: { id: "m1" } });
  });

  it("đang dùng ⇒ 409 ngay ở bước bỏ vào thùng rác (đó là lúc nội dung bắt đầu ẩn)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...asset, kind: "AUDIO" } as never);
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("admin ?force=1 vượt được 409 nhưng vẫn chỉ vào thùng rác", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...asset, kind: "AUDIO" } as never);
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalled();
  });

  it("student ⇒ 403", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    expect((await DELETE(makeReq(), params)).status).toBe(403);
  });

  it("giáo viên khác (kể cả co-teacher) ⇒ 404, không lộ sự tồn tại", async () => {
    mockedAuth.mockResolvedValue({ id: "u2", role: "teacher", email: "c@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(asset as never);
    expect((await DELETE(makeReq(), params)).status).toBe(404);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts" -t "thùng rác"`
Expected: FAIL — route hiện tại xoá thẳng, `mediaAsset.update` không được gọi.

- [ ] **Step 3: Sửa route**

Thay toàn bộ thân `DELETE` sau đoạn resolve `asset` (`:146-149` giữ nguyên) bằng:

```ts
const forced = req.nextUrl.searchParams.get("force") === "1" && user.role === "admin";
const permanent = req.nextUrl.searchParams.get("permanent") === "1";

// Hai chốt trạng thái. `permanent` chỉ hợp lệ trên row ĐÃ ở thùng rác — nếu
// không, một cú bấm sẽ xoá vĩnh viễn và cả thùng rác thành vô nghĩa.
if (permanent && !asset.deletedAt) return jsonError(409, "NOT_TRASHED");
if (!permanent && asset.deletedAt) return jsonError(409, "ALREADY_TRASHED");

if (permanent) {
  const { refs } = await purgeAsset({
    id: asset.id,
    kind: asset.kind,
    bunnyVideoId: asset.bunnyVideoId,
    url: asset.url,
    providerKey: asset.providerKey,
  });
  if (forced || refs.length) {
    await logAdminAction({
      actor: { id: user.id, email: user.email },
      action: "media_asset.delete",
      resource: "media_asset",
      targetId: asset.id,
      targetLabel: asset.name,
      detail: { kind: asset.kind, permanent: true, refs: refs.length },
    });
  }
  return jsonOk({ deleted: true });
}

// Chặn khi đang dùng ở BƯỚC BỎ VÀO THÙNG RÁC — đó là lúc nội dung bắt đầu ẩn
// (spec §5.4), nên đó là lúc phải chặn. Ảnh chưa có số đếm ở pha A nên nhánh
// này hiện chỉ chạm video/âm thanh; pha B mở cho ảnh.
const usage = await countUsage([
  { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
]);
const usedCount = usage.get(asset.id) ?? 0;
if (usedCount > 0 && !forced) {
  const refs = await findUsage({
    id: asset.id,
    kind: asset.kind,
    bunnyVideoId: asset.bunnyVideoId,
    url: asset.url,
  });
  return jsonError(409, "IN_USE", { usedCount, usage: refs });
}

await prisma.mediaAsset.update({
  where: { id: asset.id },
  data: { deletedAt: new Date(), deletedById: user.id, purgeWarnedAt: null },
});

if (forced) {
  await logAdminAction({
    actor: { id: user.id, email: user.email },
    action: "media_asset.trash",
    resource: "media_asset",
    targetId: asset.id,
    targetLabel: asset.name,
    detail: { kind: asset.kind, forced: true, usedCount },
  });
}

return jsonOk({ trashed: true });
```

Thêm `deletedAt: true` vào `DETAIL_SELECT`, import `purgeAsset` từ `@/lib/media-trash`, và **gỡ**
`deleteBunnyVideo`/`deleteObject`/`cloudinary` khỏi file này (chúng đã chuyển sang `media-trash.ts`);
gỡ luôn nhánh `forced` cũ null-out cột DB — với thùng rác thì bits vẫn còn nên **không** được xoá ref.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts"`
Expected: PASS toàn file (test cũ về force-clear-reference phải được **sửa lại** cho khớp hợp đồng
mới — ghi rõ trong commit message rằng hành vi đổi có chủ ý).

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts"
git add "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts"
git commit -m "feat(media): DELETE đưa vào thùng rác, permanent=1 mới xoá thật"
```

---

### Task 4: `POST /restore`

**Files:**

- Create: `src/app/api/media/assets/[id]/restore/route.ts`
- Test: `src/app/api/media/assets/[id]/restore/route.test.ts`

**Interfaces:**

- Produces: `POST /api/media/assets/[id]/restore` ⇒ 200 `{ restored: true }`; row chưa ở thùng rác ⇒
  409 `NOT_TRASHED`.

- [ ] **Step 1: Viết test đỏ**

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn() };
});

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";

const mockedAuth = vi.mocked(requireAuth);
const params = { params: Promise.resolve({ id: "m1" }) };
const req = () =>
  ({ headers: new Headers(), nextUrl: new URL("http://x/r") }) as unknown as NextRequest;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", email: "t@x.com" } as never);
});

it("khôi phục xoá cả deletedAt, deletedById và purgeWarnedAt", async () => {
  prismaMock.mediaAsset.findUnique.mockResolvedValue({
    id: "m1",
    ownerId: "u1",
    deletedAt: new Date("2026-08-05"),
  } as never);
  const res = await POST(req(), params);
  expect(res.status).toBe(200);
  expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
    where: { id: "m1" },
    data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
  });
});

it("row chưa ở thùng rác ⇒ 409", async () => {
  prismaMock.mediaAsset.findUnique.mockResolvedValue({
    id: "m1",
    ownerId: "u1",
    deletedAt: null,
  } as never);
  expect((await POST(req(), params)).status).toBe(409);
});

it("student ⇒ 403; giáo viên khác ⇒ 404; admin ⇒ OK", async () => {
  mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x" } as never);
  expect((await POST(req(), params)).status).toBe(403);

  mockedAuth.mockResolvedValue({ id: "u2", role: "teacher", email: "c@x" } as never);
  prismaMock.mediaAsset.findUnique.mockResolvedValue({
    id: "m1",
    ownerId: "u1",
    deletedAt: new Date(),
  } as never);
  expect((await POST(req(), params)).status).toBe(404);

  mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x" } as never);
  expect((await POST(req(), params)).status).toBe(200);
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/restore/route.test.ts"`
Expected: FAIL — không resolve được `./route`.

- [ ] **Step 3: Viết route**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// POST /api/media/assets/[id]/restore — đưa file ra khỏi thùng rác. Khôi phục là
// tức thì và không mất gì: bits chưa bao giờ bị xoá, chỉ đường đọc bị chặn.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { id: true, ownerId: true, deletedAt: true },
    });
    // Scope cứng theo ownerId như GET/PATCH/DELETE: thiếu hoặc của người khác đều
    // là 404, không lộ sự tồn tại.
    if (!asset || (user.role !== "admin" && asset.ownerId !== user.id)) {
      return jsonError(404, "Asset not found");
    }
    if (!asset.deletedAt) return jsonError(409, "NOT_TRASHED");

    await prisma.mediaAsset.update({
      where: { id },
      data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
    });
    return jsonOk({ restored: true });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/restore");
  }
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/restore/route.test.ts"`
Expected: PASS (3 test).

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/restore/route.ts" "src/app/api/media/assets/[id]/restore/route.test.ts"
git add "src/app/api/media/assets/[id]/restore"
git commit -m "feat(media): endpoint khôi phục file khỏi thùng rác"
```

---

### Task 5: Danh sách — lọc thùng rác + số dung lượng đúng

**Files:**

- Modify: `src/app/api/media/assets/route.ts:50-173`
- Test: `src/app/api/media/assets/route.test.ts`

**Interfaces:**

- Consumes: `usedBytesForOwner` (`@/lib/media-storage`), `trashedBytesForOwner` (Task 2).
- Produces: payload thêm `trashedBytes: number`; `?trashed=1` liệt kê thùng rác; mặc định luôn có
  `deletedAt: null`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("mặc định KHÔNG liệt kê file trong thùng rác", async () => {
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", tier: "premium" } as never);
  prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);
  prismaMock.mediaAsset.count.mockResolvedValue(0 as never);
  await GET(makeReq("http://x/api/media/assets"));
  expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
  );
});

it("?trashed=1 chỉ liệt kê file trong thùng rác", async () => {
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", tier: "premium" } as never);
  prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);
  prismaMock.mediaAsset.count.mockResolvedValue(0 as never);
  await GET(makeReq("http://x/api/media/assets?trashed=1"));
  expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ deletedAt: { not: null } }),
    }),
  );
});

it("số dung lượng lấy từ usedBytesForOwner để KHỚP cổng chặn upload, và trả trashedBytes", async () => {
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", tier: "premium" } as never);
  prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);
  prismaMock.mediaAsset.count.mockResolvedValue(0 as never);
  vi.mocked(usedBytesForOwner).mockResolvedValue(5000);
  vi.mocked(trashedBytesForOwner).mockResolvedValue(1200);
  const res = await GET(makeReq("http://x/api/media/assets"));
  const json = await res.json();
  expect(json.data.usedBytes).toBe(5000);
  expect(json.data.trashedBytes).toBe(1200);
});
```

Thêm mock ở đầu file test:

```ts
vi.mock("@/lib/media-storage", () => ({ usedBytesForOwner: vi.fn().mockResolvedValue(0) }));
vi.mock("@/lib/media-trash", () => ({ trashedBytesForOwner: vi.fn().mockResolvedValue(0) }));
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/api/media/assets/route.test.ts -t "thùng rác"`
Expected: FAIL — `where` chưa có `deletedAt`.

- [ ] **Step 3: Sửa route**

```ts
const trashed = sp.get("trashed") === "1";
// Trục thùng rác luôn được nêu tường minh: thiếu nó thì danh sách chính trộn
// cả file đã xoá và người dùng không hiểu vì sao "xoá rồi vẫn còn".
const where: Record<string, unknown> = {
  ...scope,
  deletedAt: trashed ? { not: null } : null,
};
```

Bỏ `prisma.mediaAsset.aggregate(...)` khỏi `Promise.all` và thay bằng:

```ts
const [usedBytes, trashedBytes] = await Promise.all([
  // MỘT nguồn sự thật với cổng chặn upload (`assertStorageWithin`) — trước đây
  // route này tự aggregate trên mediaAsset nên bỏ sót LessonAttachment và hiện
  // số nhỏ hơn số mà cổng chặn dùng.
  user.role === "admin" ? Promise.resolve(0) : usedBytesForOwner(user.id),
  user.role === "admin" ? Promise.resolve(0) : trashedBytesForOwner(user.id),
]);
```

Trả về `usedBytes, trashedBytes` thay cho `storageAgg._sum.sizeBytes ?? 0`. Facet giữ nguyên `scope`
(không thêm `deletedAt`) để danh sách khoá học không co lại khi đứng ở tab thùng rác.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/app/api/media/assets/route.test.ts`
Expected: PASS toàn file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git add src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git commit -m "fix(media): danh sách lọc thùng rác, dung lượng dùng chung nguồn với cổng chặn"
```

---

### Task 6: `replace` đẩy bits cũ vào thùng rác

**Files:**

- Modify: `src/app/api/media/assets/[id]/replace/route.ts:60-104`
- Test: `src/app/api/media/assets/[id]/replace/route.test.ts`

**Interfaces:**

- Produces: sau `replace`, tồn tại một row `MediaAsset` mới `deletedAt != null` mang
  `bunnyVideoId`/`url`/`providerKey` **cũ** của A; **không** gọi `deleteBunnyVideo`/`deleteObject`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("bits cũ của A đi vào thùng rác thay vì bị xoá vĩnh viễn", async () => {
  // A đang giữ bv-old, B mang bv-new.
  prismaMock.mediaAsset.findUnique
    .mockResolvedValueOnce({
      id: "A",
      kind: "VIDEO",
      bunnyVideoId: "bv-old",
      url: null,
      providerKey: null,
      status: "READY",
      ownerId: "u1",
      courseId: null,
      name: "A",
      sizeBytes: 10,
      durationSec: 5,
      deletedAt: null,
    } as never)
    .mockResolvedValueOnce({
      id: "B",
      kind: "VIDEO",
      bunnyVideoId: "bv-new",
      url: null,
      providerKey: null,
      status: "READY",
      ownerId: "u1",
      courseId: null,
      name: "B",
      sizeBytes: 20,
      durationSec: 6,
      deletedAt: null,
    } as never);

  const res = await POST(makeReq({ newAssetId: "B" }), params);
  expect(res.status).toBe(200);

  expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ bunnyVideoId: "bv-old", deletedAt: expect.any(Date) }),
    }),
  );
  expect(deleteBunnyVideo).not.toHaveBeenCalled();
});

it("từ chối khi A hoặc B đang ở thùng rác", async () => {
  prismaMock.mediaAsset.findUnique
    .mockResolvedValueOnce({
      id: "A",
      kind: "VIDEO",
      ownerId: "u1",
      deletedAt: new Date(),
    } as never)
    .mockResolvedValueOnce({
      id: "B",
      kind: "VIDEO",
      ownerId: "u1",
      deletedAt: null,
      status: "READY",
    } as never);
  expect((await POST(makeReq({ newAssetId: "B" }), params)).status).toBe(409);
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts" -t "thùng rác"`
Expected: FAIL — route vẫn gọi `deleteBunnyVideo`.

- [ ] **Step 3: Sửa route**

Sau bước validate, thêm:

```ts
// Không thay bằng/thay cho một file đang chờ purge — trạng thái sau đó không
// ai giải thích được.
if (A.deletedAt || B.deletedAt) return jsonError(409, "ASSET_TRASHED");
```

Trong transaction, **sau** `tx.mediaAsset.update` cho A, thêm:

```ts
// Bits GỐC của A không bị xoá nữa mà vào thùng rác: thay video bằng bản mới
// vốn là hành động không hoàn tác được (route này từng gọi deleteBunnyVideo
// ngay sau commit). Hai cột @unique đã trống vì A vừa nhận giá trị của B.
if (A.bunnyVideoId !== B.bunnyVideoId || A.url !== B.url) {
  await tx.mediaAsset.create({
    data: {
      kind: A.kind,
      provider: A.provider,
      status: A.status,
      bunnyVideoId: A.bunnyVideoId,
      url: A.url,
      providerKey: A.providerKey,
      name: `${A.name} (bản trước)`,
      sizeBytes: A.sizeBytes,
      durationSec: A.durationSec,
      ownerId: A.ownerId,
      uploadedById: user.id,
      courseId: A.courseId,
      deletedAt: new Date(),
      deletedById: user.id,
    },
  });
}
```

Và **xoá** khối `try { ... deleteBunnyVideo / deleteObject ... }` ở `:95-104`.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts"`
Expected: PASS toàn file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/replace/route.ts" "src/app/api/media/assets/[id]/replace/route.test.ts"
git add "src/app/api/media/assets/[id]/replace"
git commit -m "fix(media): replace giữ bản cũ trong thùng rác thay vì xoá vĩnh viễn"
```

---

### Task 7: Sidecar `trashedMedia` + placeholder theo bề mặt

**Files:**

- Create: `src/components/content/TrashedMediaContext.tsx`
- Test: `src/components/content/TrashedMediaContext.test.tsx`
- Modify: `src/components/content/ContentImage.tsx`
- Modify: `src/app/api/lessons/[id]/content/route.ts:36-38`
- Modify: `src/app/courses/[slug]/learn/page.tsx:107-110`
- Test: `src/app/api/lessons/[id]/content/route.test.ts`

**Interfaces:**

- Produces:
  - `collectImageUrls(doc: unknown): string[]` (export từ `src/lib/media-trash.ts` phần client-safe?
    **không** — đặt trong `src/lib/doc-image-urls.ts` vì cả server route và learn page dùng, và nó
    không cần `server-only`).
  - `<TrashedMediaProvider urls={string[]} mode="hide" | "badge">`, `useTrashedMedia(src: string)`.
  - `GET /api/lessons/[id]/content` ⇒ `{ content, trashedMedia: string[] }`.

- [ ] **Step 1: Viết test đỏ cho context + rút URL**

`src/lib/doc-image-urls.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { collectImageUrls } from "./doc-image-urls";

describe("collectImageUrls", () => {
  it("rút src của mọi node contentImage, kể cả lồng trong callout", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "contentImage", attrs: { src: "a.png" } },
        { type: "callout", content: [{ type: "contentImage", attrs: { src: "b.png" } }] },
        { type: "paragraph", content: [{ type: "text", text: "x" }] },
      ],
    };
    expect(collectImageUrls(doc).sort()).toEqual(["a.png", "b.png"]);
  });

  it("doc rỗng / không phải doc ⇒ mảng rỗng (không ném)", () => {
    expect(collectImageUrls(null)).toEqual([]);
    expect(collectImageUrls({ type: "paragraph" })).toEqual([]);
  });

  it("bỏ trùng", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "contentImage", attrs: { src: "a.png" } },
        { type: "contentImage", attrs: { src: "a.png" } },
      ],
    };
    expect(collectImageUrls(doc)).toEqual(["a.png"]);
  });
});
```

`src/components/content/TrashedMediaContext.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrashedMediaProvider, useTrashedMedia } from "./TrashedMediaContext";

function Probe({ src }: { src: string }) {
  return <span>{useTrashedMedia(src)}</span>;
}

describe("TrashedMediaContext", () => {
  it("không có provider ⇒ 'ok' (mặc định an toàn: hiện ảnh)", () => {
    render(<Probe src="a.png" />);
    expect(screen.getByText("ok")).toBeInTheDocument();
  });

  it("mode hide ⇒ 'hide' cho URL trong danh sách", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="hide">
        <Probe src="a.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("hide")).toBeInTheDocument();
  });

  it("mode badge ⇒ 'badge' — bề mặt editor giữ ảnh, chỉ dán nhãn", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="badge">
        <Probe src="a.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("badge")).toBeInTheDocument();
  });

  it("URL không trong danh sách ⇒ 'ok' ở cả hai mode", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="hide">
        <Probe src="b.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/doc-image-urls.test.ts src/components/content/TrashedMediaContext.test.tsx`
Expected: FAIL — hai module chưa tồn tại.

- [ ] **Step 3: Viết hai module**

`src/lib/doc-image-urls.ts`:

```ts
/**
 * Rút mọi URL ảnh trong block JSON. Dùng cho sidecar `trashedMedia` (spec §5.4) —
 * KHÔNG dùng để sửa doc: doc là nguồn sự thật mà editor sẽ PUT ngược lại.
 */
export function collectImageUrls(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: string; attrs?: { src?: unknown }; content?: unknown };
    if (n.type === "contentImage" && typeof n.attrs?.src === "string" && n.attrs.src) {
      out.add(n.attrs.src);
    }
    if (Array.isArray(n.content)) for (const child of n.content) walk(child);
  };
  walk(doc);
  return [...out];
}
```

`src/components/content/TrashedMediaContext.tsx`:

```tsx
"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

export type TrashedMediaMode = "hide" | "badge";
export type TrashedMediaState = "ok" | "hide" | "badge";

interface Ctx {
  urls: Set<string>;
  mode: TrashedMediaMode;
}

const TrashedMediaCtx = createContext<Ctx | null>(null);

/**
 * Bao quanh một vùng nội dung để nói: những URL này đang ở thùng rác.
 *
 * `mode` do **BỀ MẶT** quyết định, không phải vai người xem: player truyền
 * `"hide"`, editor truyền `"badge"`. Rẽ theo vai sẽ làm giáo viên đang mô phỏng
 * học sinh chặt (`simulate=1`, D-349) thấy badge của editor thay vì ô trống —
 * đúng lớp lệch D-349 vừa dọn xong.
 */
export function TrashedMediaProvider({
  urls,
  mode,
  children,
}: {
  urls: string[];
  mode: TrashedMediaMode;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ urls: new Set(urls), mode }), [urls, mode]);
  return <TrashedMediaCtx.Provider value={value}>{children}</TrashedMediaCtx.Provider>;
}

/** `"ok"` khi không có provider — mặc định an toàn là hiện ảnh như trước. */
export function useTrashedMedia(src: string): TrashedMediaState {
  const ctx = useContext(TrashedMediaCtx);
  if (!ctx || !src || !ctx.urls.has(src)) return "ok";
  return ctx.mode;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/doc-image-urls.test.ts src/components/content/TrashedMediaContext.test.tsx`
Expected: PASS (7 test).

- [ ] **Step 5: Viết test đỏ cho `ContentImage` + route sidecar**

Nối vào `src/components/content/ContentImage.test.tsx`:

```tsx
it("mode hide ⇒ vẽ placeholder, KHÔNG render <img>", () => {
  render(
    <TrashedMediaProvider urls={["a.png"]} mode="hide">
      <ContentImage src="a.png" alt="A" />
    </TrashedMediaProvider>,
  );
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByText("content.imageUnavailable")).toBeInTheDocument();
});

it("mode badge ⇒ VẪN render <img> kèm nhãn (editor không được mất ảnh)", () => {
  render(
    <TrashedMediaProvider urls={["a.png"]} mode="badge">
      <ContentImage src="a.png" alt="A" />
    </TrashedMediaProvider>,
  );
  expect(screen.getByRole("img")).toBeInTheDocument();
  expect(screen.getByText("content.imageInTrash")).toBeInTheDocument();
});
```

Nối vào `src/app/api/lessons/[id]/content/route.test.ts`:

```ts
it("GET trả sidecar trashedMedia và KHÔNG đổi doc một byte", async () => {
  const doc = { type: "doc", content: [{ type: "contentImage", attrs: { src: "a.png" } }] };
  mockedReadLessonContent.mockResolvedValue(doc);
  prismaMock.mediaAsset.findMany.mockResolvedValue([{ url: "a.png" }] as never);

  const res = await GET(makeReq(), params);
  const json = await res.json();

  expect(json.data.trashedMedia).toEqual(["a.png"]);
  // Bất biến #2: doc trả về phải giống hệt doc trên R2 — editor sẽ PUT nó ngược lại.
  expect(json.data.content).toEqual(doc);
});

it("doc không có ảnh ⇒ không truy vấn MediaAsset", async () => {
  mockedReadLessonContent.mockResolvedValue({ type: "doc", content: [] });
  await GET(makeReq(), params);
  expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
});
```

- [ ] **Step 6: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/content/ContentImage.test.tsx "src/app/api/lessons/[id]/content/route.test.ts"`
Expected: FAIL — chưa có placeholder, chưa có `trashedMedia`.

- [ ] **Step 7: Sửa `ContentImage` + route + learn page**

`ContentImage.tsx` — ngay đầu thân component:

```tsx
const trashState = useTrashedMedia(src);
```

và trước `return` chính, thêm nhánh:

```tsx
// Bề mặt player: file đã vào thùng rác ⇒ ô trống trung tính. KHÔNG sửa doc —
// chỉ đổi cách vẽ (spec bất biến #2).
if (trashState === "hide") {
  return (
    <Box
      sx={{
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: 2,
        py: 4,
        textAlign: "center",
        color: "text.secondary",
      }}
    >
      <Typography variant="body2">{t("content.imageUnavailable")}</Typography>
    </Box>
  );
}
```

Trong nhánh thường, khi `trashState === "badge"` thì render thêm một `ModernChip`/`Typography` nhỏ
phía trên ảnh với `t("content.imageInTrash")`.

`content/route.ts` — thay `return jsonOk({ content })`:

```ts
const content = await readLessonContent(gate.courseId, id);
// Sidecar: chỉ NÓI cho renderer biết URL nào đang ở thùng rác. Không sửa doc —
// GET này cũng là bộ nạp của editor (BlockEditor.tsx:75) và autosave sẽ PUT
// doc ngược lại (:123), nên một transform sẽ xoá vĩnh viễn URL gốc.
const urls = collectImageUrls(content);
const trashedMedia = urls.length
  ? (
      await prisma.mediaAsset.findMany({
        where: { url: { in: urls }, deletedAt: { not: null } },
        select: { url: true },
      })
    )
      .map((r) => r.url)
      .filter((u): u is string => !!u)
  : [];
return jsonOk({ content, trashedMedia });
```

`learn/page.tsx` — sau khi có `content`:

```tsx
// Cùng một sidecar cho đường server-render của player.
const contentImageUrls = collectImageUrls(content);
const trashedMedia = contentImageUrls.length
  ? (
      await prisma.mediaAsset.findMany({
        where: { url: { in: contentImageUrls }, deletedAt: { not: null } },
        select: { url: true },
      })
    )
      .map((r) => r.url)
      .filter((u): u is string => !!u)
  : [];
```

rồi bọc phần render nội dung bằng `<TrashedMediaProvider urls={trashedMedia} mode="hide">`.

Trong `BlockEditor.tsx`, sau khi fetch, lưu `json.data.trashedMedia` vào state và bọc editor bằng
`<TrashedMediaProvider urls={trashedMedia} mode="badge">`.

- [ ] **Step 8: Chạy để thấy XANH**

Run: `npx vitest run src/components/content "src/app/api/lessons/[id]/content" src/components/BlockEditor`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/lib/doc-image-urls.ts src/lib/doc-image-urls.test.ts src/components/content/TrashedMediaContext.tsx src/components/content/TrashedMediaContext.test.tsx src/components/content/ContentImage.tsx "src/app/api/lessons/[id]/content/route.ts" "src/app/courses/[slug]/learn/page.tsx" src/components/BlockEditor/BlockEditor.tsx
git add -A src/lib/doc-image-urls.ts src/lib/doc-image-urls.test.ts src/components/content "src/app/api/lessons/[id]/content" "src/app/courses/[slug]/learn/page.tsx" src/components/BlockEditor/BlockEditor.tsx
git commit -m "feat(media): ẩn ảnh trong thùng rác bằng sidecar, không sửa block JSON"
```

---

### Task 8: Cron purge — cảnh báo, purge theo lô, báo lỗ

**Files:**

- Create: `src/app/api/cron/media-purge/route.ts`
- Test: `src/app/api/cron/media-purge/route.test.ts`
- Modify: `vercel.json`

**Interfaces:**

- Consumes: `PURGE_BATCH_SIZE`, `TRASH_RETENTION_DAYS`, `TRASH_WARN_DAYS`, `purgeAsset` (Task 2);
  `createTransactionalNotification` (`@/lib/notifications`).
- Produces: `GET /api/cron/media-purge` ⇒ `{ warned: number, purged: number, reported: number }`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("thiếu CRON_SECRET ⇒ 401 (không bao giờ để cron destructive mở)", async () => {
  delete process.env.CRON_SECRET;
  expect((await GET(makeReq(null))).status).toBe(401);
});

it("cảnh báo ở ngày thứ 5 và stamp purgeWarnedAt để không gửi lại mỗi ngày", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([{ id: "m1", ownerId: "u1", name: "a.png" }] as never) // cần cảnh báo
    .mockResolvedValueOnce([] as never); // tới hạn purge
  const res = await GET(makeReq("s"));
  expect((await res.json()).data.warned).toBe(1);
  expect(createTransactionalNotification).toHaveBeenCalledTimes(1);
  expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({ data: { purgeWarnedAt: expect.any(Date) } }),
  );
});

it("gộp nhiều file của cùng owner thành MỘT thông báo", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([
      { id: "m1", ownerId: "u1", name: "a.png" },
      { id: "m2", ownerId: "u1", name: "b.png" },
    ] as never)
    .mockResolvedValueOnce([] as never);
  await GET(makeReq("s"));
  expect(createTransactionalNotification).toHaveBeenCalledTimes(1);
});

it("KHÔNG purge row chưa được cảnh báo, và KHÔNG purge row vừa cảnh báo < 24h", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([] as never);
  await GET(makeReq("s"));
  const purgeQuery = prismaMock.mediaAsset.findMany.mock.calls[1][0];
  expect(purgeQuery.where.purgeWarnedAt).toEqual({ not: null, lte: expect.any(Date) });
});

it("bỏ qua asset mồ côi (ownerId null) — không có ai để cảnh báo", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([] as never);
  await GET(makeReq("s"));
  expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].where.ownerId).toEqual({ not: null });
  expect(prismaMock.mediaAsset.findMany.mock.calls[1][0].where.ownerId).toEqual({ not: null });
});

it("giới hạn lô 50 vì Vercel cắt function ở 300s", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([] as never);
  await GET(makeReq("s"));
  expect(prismaMock.mediaAsset.findMany.mock.calls[1][0].take).toBe(50);
});

it("purge row còn ref ⇒ thông báo BÁO LỖ kèm danh sách bài học", async () => {
  prismaMock.mediaAsset.findMany
    .mockResolvedValueOnce([] as never)
    .mockResolvedValueOnce([
      {
        id: "m9",
        ownerId: "u1",
        name: "v.mp4",
        kind: "VIDEO",
        bunnyVideoId: "bv",
        url: null,
        providerKey: null,
      },
    ] as never);
  vi.mocked(purgeAsset).mockResolvedValue({ refs: [{ kind: "lesson", label: "Bài 3" }] } as never);
  const res = await GET(makeReq("s"));
  const json = await res.json();
  expect(json.data.purged).toBe(1);
  expect(json.data.reported).toBe(1);
  expect(vi.mocked(createTransactionalNotification).mock.calls.at(-1)?.[0].body).toContain("Bài 3");
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/api/cron/media-purge/route.test.ts`
Expected: FAIL — route chưa tồn tại.

- [ ] **Step 3: Viết route**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import {
  PURGE_BATCH_SIZE,
  TRASH_RETENTION_DAYS,
  TRASH_WARN_DAYS,
  purgeAsset,
} from "@/lib/media-trash";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── GET /api/cron/media-purge ────────────────────────────────────────────────
// Vercel Cron (vercel.json, 0 5 * * *). Ba bước: cảnh báo → purge theo lô → báo lỗ.
// Auth theo đúng mẫu cron/notifications-cleanup: thiếu CRON_SECRET ⇒ 401.
export async function GET(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    const auth = req.headers.get("authorization");
    if (!secret || auth !== `Bearer ${secret}`) return jsonError(401, "Unauthorized");

    const now = new Date();
    // Asset mồ côi (ownerId null — schema cho phép) không có ai để cảnh báo, nên
    // purge tự động ở đó là xoá im lặng không người giám sát. Chỉ admin
    // `?permanent=1` dọn được chúng.
    const notOrphan = { not: null } as const;

    // ── 1. Cảnh báo: còn 2 ngày (tức đã ở thùng rác >= 5 ngày) ──
    const toWarn = await prisma.mediaAsset.findMany({
      where: {
        ownerId: notOrphan,
        purgeWarnedAt: null,
        deletedAt: { not: null, lte: new Date(now.getTime() - TRASH_WARN_DAYS * DAY_MS) },
      },
      select: { id: true, ownerId: true, name: true },
      take: PURGE_BATCH_SIZE,
    });

    const byOwner = new Map<string, string[]>();
    for (const a of toWarn) {
      const list = byOwner.get(a.ownerId as string) ?? [];
      list.push(a.name);
      byOwner.set(a.ownerId as string, list);
    }
    for (const [ownerId, names] of byOwner) {
      // Một thông báo GỘP cho mỗi owner — không phải mỗi file một cái.
      await createTransactionalNotification({
        userId: ownerId,
        title: "Thùng rác media sắp được dọn",
        body: `${names.length} tệp trong thùng rác sẽ bị xoá vĩnh viễn sau 2 ngày: ${names
          .slice(0, 5)
          .join(", ")}${names.length > 5 ? "…" : ""}. Khôi phục ngay nếu bạn vẫn cần.`,
        ctaUrl: "/teach/multimedia",
      });
    }
    if (toWarn.length) {
      await prisma.mediaAsset.updateMany({
        where: { id: { in: toWarn.map((a) => a.id) } },
        data: { purgeWarnedAt: now },
      });
    }

    // ── 2. Purge: quá 7 ngày VÀ đã cảnh báo >= 24h ──
    // Điều kiện thứ hai chống kịch bản cron chết vài ngày rồi chạy bù: nếu không,
    // một lần chạy sẽ vừa cảnh báo vừa xoá, cảnh báo thành vô nghĩa.
    const toPurge = await prisma.mediaAsset.findMany({
      where: {
        ownerId: notOrphan,
        deletedAt: { not: null, lte: new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS) },
        purgeWarnedAt: { not: null, lte: new Date(now.getTime() - DAY_MS) },
      },
      select: {
        id: true,
        ownerId: true,
        name: true,
        kind: true,
        bunnyVideoId: true,
        url: true,
        providerKey: true,
      },
      take: PURGE_BATCH_SIZE,
    });

    let purged = 0;
    let reported = 0;
    for (const a of toPurge) {
      const { refs } = await purgeAsset({
        id: a.id,
        kind: a.kind,
        bunnyVideoId: a.bunnyVideoId,
        url: a.url,
        providerKey: a.providerKey,
      });
      purged += 1;
      // ── 3. Báo lỗ ──
      if (refs.length && a.ownerId) {
        reported += 1;
        await createTransactionalNotification({
          userId: a.ownerId,
          title: "Một tệp vừa bị xoá vĩnh viễn còn đang được dùng",
          body: `"${a.name}" đã hết 7 ngày trong thùng rác và bị xoá, nhưng vẫn còn được dùng ở: ${refs
            .map((r) => r.label)
            .slice(0, 5)
            .join(", ")}. Hãy thay tệp khác ở những chỗ đó.`,
          ctaUrl: "/teach/multimedia",
        });
      }
    }

    return jsonOk({ warned: toWarn.length, purged, reported });
  } catch (error) {
    return handleApiError(error, "GET /api/cron/media-purge");
  }
}
```

- [ ] **Step 4: Thêm vào `vercel.json`**

```json
{
  "path": "/api/cron/media-purge",
  "schedule": "0 5 * * *"
}
```

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/app/api/cron/media-purge/route.test.ts`
Expected: PASS (7 test).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/api/cron/media-purge/route.ts src/app/api/cron/media-purge/route.test.ts vercel.json
git add src/app/api/cron/media-purge vercel.json
git commit -m "feat(media): cron dọn thùng rác — cảnh báo ngày 5, purge theo lô, báo lỗ"
```

---

### Task 9: Ba lỗi kế toán dung lượng ở `owner-transfer`

**Files:**

- Modify: `src/lib/owner-transfer.ts:155,176,397`
- Test: `src/lib/owner-transfer.test.ts`

**Interfaces:**

- Consumes: `usedBytesForOwner` (`@/lib/media-storage`).
- Produces: `preflight.course.mediaBytes` gồm cả byte đính kèm và **không** gồm byte thùng rác;
  `preflight.recipient.usedBytes` = `usedBytesForOwner(recipient.id)`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("mediaBytes của khoá học KHÔNG tính file trong thùng rác của chủ cũ", async () => {
  // ... dựng preflight như các test sẵn có
  expect(prismaMock.mediaAsset.aggregate).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ courseId: "c1", deletedAt: null }),
    }),
  );
});

it("usedBytes của người nhận đi qua usedBytesForOwner nên tính cả tệp đính kèm", async () => {
  vi.mocked(usedBytesForOwner).mockResolvedValue(777);
  const pre = await getTransferPreflight(/* ... */);
  expect(pre?.recipient.usedBytes).toBe(777);
});

it("chuyển chủ đổi ownerId của TỆP ĐÍNH KÈM (schema nói quota luôn thuộc chủ khoá học)", async () => {
  await acceptTransfer(/* ... */);
  expect(prismaMock.lessonAttachment.updateMany).toHaveBeenCalledWith({
    where: { courseId: "c1" },
    data: { ownerId: "u2" },
  });
});

it("KHÔNG chuyển asset đang ở thùng rác, nhưng KHÔI PHỤC rồi chuyển nếu khoá học vẫn dùng", async () => {
  await acceptTransfer(/* ... */);
  expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
    where: { courseId: "c1", deletedAt: null },
    data: { ownerId: "u2" },
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/owner-transfer.test.ts -t "thùng rác"`
Expected: FAIL.

- [ ] **Step 3: Sửa `owner-transfer.ts`**

`:155` — thêm `deletedAt: null` và cộng byte đính kèm:

```ts
    db.mediaAsset.aggregate({
      // Rác của chủ cũ không đi theo khoá học, nên cũng không được tính vào
      // preflight của người nhận (spec §8.1).
      where: { courseId, status: { not: "FAILED" }, deletedAt: null },
      _sum: { sizeBytes: true },
    }),
    db.lessonAttachment.aggregate({ where: { courseId }, _sum: { sizeBytes: true } }),
```

`:176` — thay `aggregate` bằng `usedBytesForOwner(recipient.id)` (cùng hàm với cổng chặn upload, nên
preflight không còn nói một số mà cổng chặn nói số khác).

`:226` — `mediaBytes: (mediaAgg._sum.sizeBytes ?? 0) + (attachAgg._sum.sizeBytes ?? 0)`.

`:397` — thêm `deletedAt: null` vào `where`, và **trước** đó khôi phục những asset trashed mà khoá
học vẫn dùng:

```ts
// Ý định xoá của chủ cũ không được phép purge mất nội dung của khoá học giờ đã
// thuộc người khác: file trashed mà khoá học vẫn dùng thì khôi phục rồi chuyển.
await tx.mediaAsset.updateMany({
  where: {
    courseId: row.courseId,
    deletedAt: { not: null },
    OR: [{ bunnyVideoId: { in: usedVideoIds } }, { url: { in: usedAudioUrls } }],
  },
  data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
});

await tx.mediaAsset.updateMany({
  where: { courseId: row.courseId, deletedAt: null },
  data: { ownerId: row.toUserId },
});

await tx.lessonAttachment.updateMany({
  where: { courseId: row.courseId },
  data: { ownerId: row.toUserId },
});
```

`usedVideoIds`/`usedAudioUrls` lấy trong cùng transaction:

```ts
const lessons = await tx.lesson.findMany({
  where: { module: { courseId: row.courseId } },
  select: { bunnyVideoId: true, audioUrl: true },
});
const usedVideoIds = lessons.map((l) => l.bunnyVideoId).filter((v): v is string => !!v);
const usedAudioUrls = lessons.map((l) => l.audioUrl).filter((v): v is string => !!v);
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/owner-transfer.test.ts`
Expected: PASS toàn file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
git add src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
git commit -m "fix(transfer): đính kèm đổi chủ theo khoá học, preflight dùng chung nguồn dung lượng"
```

---

### Task 10: Trần upload ảnh 4 MB + nén ở client

**Files:**

- Modify: `src/app/api/media/upload-image/route.ts:32-33`
- Create: `src/lib/image-compress.ts`
- Test: `src/lib/image-compress.test.ts`
- Modify: `src/components/Media/upload-helpers.ts:67-76`
- Modify: `src/i18n/messages/{vi,en}.ts`

**Interfaces:**

- Produces: `IMAGE_MAX_BYTES = 4 * 1024 * 1024`, `compressImageIfNeeded(file: File): Promise<File>`.

- [ ] **Step 1: Viết test đỏ**

```ts
import { describe, expect, it, vi } from "vitest";
import { IMAGE_MAX_BYTES, compressImageIfNeeded } from "./image-compress";

describe("IMAGE_MAX_BYTES", () => {
  it("dưới trần body 4.5 MB của Vercel — body multipart lớn hơn chính file", () => {
    expect(IMAGE_MAX_BYTES).toBe(4 * 1024 * 1024);
    expect(IMAGE_MAX_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });
});

describe("compressImageIfNeeded", () => {
  it("file đã nhỏ ⇒ trả nguyên file, không đụng canvas", async () => {
    const small = new File([new Uint8Array(10)], "a.png", { type: "image/png" });
    await expect(compressImageIfNeeded(small)).resolves.toBe(small);
  });

  it("không phải ảnh ⇒ trả nguyên file", async () => {
    const pdf = new File([new Uint8Array(10)], "a.pdf", { type: "application/pdf" });
    await expect(compressImageIfNeeded(pdf)).resolves.toBe(pdf);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/image-compress.test.ts`
Expected: FAIL — module chưa tồn tại.

- [ ] **Step 3: Viết `src/lib/image-compress.ts`**

```ts
/**
 * Trần upload ảnh. Vercel cắt body của function ở **4.5 MB** và trả
 * 413 FUNCTION_PAYLOAD_TOO_LARGE (vercel.com/docs/functions/limitations), nên
 * trần cũ 5 MB là trần không thể đạt: ảnh 4.6–5 MB bị chặn TRƯỚC khi vào code và
 * client chỉ thấy 413 mơ hồ. Lấy 4 MB chứ không phải 4.5 vì body multipart còn
 * cõng boundary + header.
 */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** Cạnh dài tối đa sau khi thu nhỏ — ảnh chụp điện thoại 3–8 MB là bình thường. */
export const IMAGE_MAX_EDGE = 2000;
const JPEG_QUALITY = 0.85;

/**
 * Thu nhỏ ảnh về dưới trần trước khi gửi. Trả về chính `file` khi đã đủ nhỏ hoặc
 * khi không phải ảnh — nơi gọi không cần phân biệt.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.size <= IMAGE_MAX_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) return file;
  const name = file.name.replace(/\.[^/.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
```

- [ ] **Step 4: Sửa server + client + i18n**

Server (`upload-image/route.ts`): dùng `IMAGE_MAX_BYTES` và trả **key i18n** thay vì câu tiếng Anh:

```ts
if (file.size > IMAGE_MAX_BYTES) return jsonError(413, "errors.field.imageTooLarge");
```

Client (`upload-helpers.ts:67`):

```ts
export async function uploadImageFile(file: File): Promise<UploadedAsset> {
  // Nén TRƯỚC khi gửi: trần 4 MB một mình sẽ chặn đúng ảnh chụp điện thoại.
  const prepared = await compressImageIfNeeded(file);
  const fd = new FormData();
  fd.append("file", prepared);
  const res = await fetch("/api/media/upload-image", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.error ?? "Upload failed");
  return { url: json.data.url as string, bunnyVideoId: null, durationSec: null, assetId: null };
}
```

i18n — sửa `teach.media.uploadImageTooBig` thành `"{name}: ảnh phải từ 4 MB trở xuống."` (en:
`"{name}: image must be 4 MB or smaller."`) và thêm `errors.field.imageTooLarge` ở **cả** `vi` + `en`.
Sửa luôn mọi chỗ kiểm 5 MB ở client (`MediaUploadDialog`) về `IMAGE_MAX_BYTES`.

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/lib/image-compress.test.ts src/components/Media src/app/api/media/upload-image`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/image-compress.ts src/lib/image-compress.test.ts src/components/Media/upload-helpers.ts src/app/api/media/upload-image/route.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A src/lib/image-compress.ts src/lib/image-compress.test.ts src/components/Media src/app/api/media/upload-image src/i18n
git commit -m "fix(media): trần upload ảnh 4 MB + nén ở client (trần body Vercel là 4.5 MB)"
```

---

### Task 11: Cổng quota không upsell khi thùng rác đang giữ chỗ

**Files:**

- Modify: `src/lib/media-storage.ts:35-50`
- Test: `src/lib/media-storage.test.ts`

**Interfaces:**

- Consumes: `trashedBytesForOwner` (Task 2).
- Produces: `FeatureError` detail thêm `trashedMb: number`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("vượt cap mà thùng rác còn file ⇒ lỗi mang trashedMb để UI mời dọn rác chứ không mời nâng gói", async () => {
  vi.mocked(getLimitForTier).mockResolvedValue(10); // 10 MB
  prismaMock.mediaAsset.aggregate.mockResolvedValue({
    _sum: { sizeBytes: 9 * 1024 * 1024 },
  } as never);
  prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } } as never);
  vi.mocked(trashedBytesForOwner).mockResolvedValue(5 * 1024 * 1024);

  await expect(
    assertStorageWithin({ ownerId: "u1", ownerTier: "free", addBytes: 2 * 1024 * 1024 }),
  ).rejects.toMatchObject({ details: expect.objectContaining({ trashedMb: 5 }) });
});

it("thùng rác rỗng ⇒ trashedMb = 0 (UI mới được upsell)", async () => {
  vi.mocked(trashedBytesForOwner).mockResolvedValue(0);
  // ... như trên
  await expect(
    assertStorageWithin({ ownerId: "u1", ownerTier: "free", addBytes: 2 * 1024 * 1024 }),
  ).rejects.toMatchObject({ details: expect.objectContaining({ trashedMb: 0 }) });
});
```

(Tên thuộc tính chứa detail của `FeatureError` phải khớp `src/lib/entitlements-core.ts` — đọc file đó
trước khi viết assertion; nếu là `meta` thay vì `details` thì dùng đúng tên đó.)

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/media-storage.test.ts -t "thùng rác"`
Expected: FAIL — không có `trashedMb`.

- [ ] **Step 3: Sửa `assertStorageWithin`**

```ts
if (used + opts.addBytes > capBytes) {
  // Nếu số byte đang chặn họ nằm trong thùng rác của chính họ thì câu trả lời
  // đúng là "dọn thùng rác", không phải "trả thêm tiền". UI rẽ theo trashedMb.
  const trashedBytes = await trashedBytesForOwner(opts.ownerId);
  throw new FeatureError("storage_max_mb", null, {
    message: "Storage limit reached",
    limit: capMb,
    current: Math.round(used / (1024 * 1024)),
    trashedMb: Math.round(trashedBytes / (1024 * 1024)),
  });
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/media-storage.test.ts`
Expected: PASS toàn file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-storage.ts src/lib/media-storage.test.ts
git add src/lib/media-storage.ts src/lib/media-storage.test.ts
git commit -m "fix(quota): lỗi hết dung lượng nói rõ phần đang nằm trong thùng rác"
```

---

### Task 12: UI — tab Thùng rác, hành động, thanh dung lượng, copy

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx`
- Modify: `src/i18n/messages/{vi,en}.ts`
- Test: `src/app/teach/multimedia/MediaManager.test.tsx`

**Interfaces:**

- Consumes: `?trashed=1`, `POST /restore`, `DELETE ?permanent=1`, `trashedBytes` (Task 3–5).

- [ ] **Step 1: Viết test đỏ**

```tsx
it("nút xoá ở tab chính đọc là 'Chuyển vào thùng rác'", async () => {
  // ... render với 1 asset, mở drawer
  expect(screen.getByText("teach.media.trashCta")).toBeInTheDocument();
});

it("tab Thùng rác gọi ?trashed=1 và hiện số ngày còn lại", async () => {
  render(<MediaManager />);
  await userEvent.click(screen.getByText("teach.media.tabTrash"));
  expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("trashed=1");
  expect(await screen.findByText("teach.media.daysLeft")).toBeInTheDocument();
});

it("Khôi phục gọi POST /restore rồi tải lại danh sách", async () => {
  // ...
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/media/assets/m1/restore",
    expect.objectContaining({ method: "POST" }),
  );
});

it("Xoá vĩnh viễn gọi DELETE ?permanent=1", async () => {
  // ...
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/media/assets/m1?permanent=1",
    expect.objectContaining({ method: "DELETE" }),
  );
});

it("thanh dung lượng hiện phần trong thùng rác khi trashedBytes > 0", async () => {
  // payload trả trashedBytes: 3 * 1024 * 1024
  expect(await screen.findByText("teach.media.storageWithTrash")).toBeInTheDocument();
});

it("bỏ vào thùng rác khi lượt dùng chưa xác định ⇒ snackbar nói rõ hậu quả + 7 ngày", async () => {
  // asset IMAGE (usedCount null)
  expect(await screen.findByText("teach.media.trashedUnknownUsage")).toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/teach/multimedia/MediaManager.test.tsx -t "thùng rác"`
Expected: FAIL.

- [ ] **Step 3: Sửa `MediaManager.tsx`**

- Thêm state `tab: "active" | "trash"`, render `ModernTabs` phía trên `ModernFilter`; `load()` thêm
  `trashed=1` khi `tab === "trash"`.
- Ở tab thùng rác: cột **CÒN LẠI** dùng `daysLeftBeforePurge` (import từ `@/lib/media-trash` —
  **không** được: đó là `server-only`. Thay bằng tính tại chỗ từ `deletedAt` trong client, hoặc để
  server trả sẵn `daysLeft` trong payload. **Chọn: server trả `daysLeft`** để không nhân đôi hằng số).
- Hai hành động dòng (`Khôi phục`, `Xoá vĩnh viễn`) + hai hành động hàng loạt tương ứng, dùng
  `ModernDialog` xác nhận như `bulkDeleteConfirm` sẵn có.
- Thanh dung lượng: khi `trashedBytes > 0` dùng key `storageWithTrash` (kèm link sang tab thùng rác).
- Snackbar sau khi trash: `usedCount === null` ⇒ `trashedUnknownUsage`, ngược lại ⇒ `trashed`.
- Sửa `subtitle` thành câu đúng phạm vi (không còn "toàn bộ"): vi
  `"Quản lý video, âm thanh và hình ảnh dùng trong nội dung khoá học."`

- [ ] **Step 4: i18n cả hai ngôn ngữ**

Thêm vào `teach.media` (vi + en): `tabActive`, `tabTrash`, `trashCta`, `trashConfirmTitle`,
`trashConfirmBody`, `trashed`, `trashedUnknownUsage`, `restoreCta`, `restored`, `permanentCta`,
`permanentConfirmTitle`, `permanentConfirmBody`, `permanentDeleted`, `colDaysLeft`, `daysLeft`,
`storageWithTrash`, `trashEmpty`, `bulkRestoreCta`, `bulkRestored`, `bulkPermanentCta`.

- [ ] **Step 5: Chạy để thấy XANH + toàn suite media**

Run: `npx vitest run src/app/teach/multimedia src/app/api/media`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia src/i18n
git commit -m "feat(media): tab thùng rác — khôi phục, xoá vĩnh viễn, dung lượng tách rác"
```

---

### Task 13: Chốt hạ — build, suite đầy đủ, Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append vào đuôi `DECISIONS[]`)

- [ ] **Step 1: Lint + build**

Run: `npm run lint && npm run build`
Expected: cả hai xanh. Nếu type lỗi ở route đã xoá/đổi ⇒ xoá `.next` rồi build lại.

- [ ] **Step 2: Toàn bộ test**

Run: `npx vitest run`
Expected: 0 test đỏ. Mốc so sánh: master phải đang **0 đỏ** (D-350) — bất kỳ đỏ nào là của nhánh này.

- [ ] **Step 3: Coverage cho code mới**

Run: `npm run test:coverage -- src/lib/media-trash.ts src/lib/doc-image-urls.ts src/lib/image-compress.ts`
Expected: ≥ ~70% branches trên các file mới (D-234).

- [ ] **Step 4: Append Decision Log**

`Edit` phần đuôi `];` của `DECISIONS[]` trong `docs/changelogs.html` (KHÔNG đọc cả file):

```js
,{ "id":"D-351", "date":"2026-08-08", "decision":"**Thùng rác 7 ngày cho media, thay cho xoá thẳng.** `DELETE /api/media/assets/[id]` giờ set `deletedAt`; chỉ `?permanent=1` và cron `media-purge` mới xoá bits. Ảnh trong thân bài **ẩn ngay** khi file vào thùng rác, qua **sidecar `trashedMedia` + renderer** — tuyệt đối không sửa block JSON. `replace` cũng đẩy bản cũ vào thùng rác thay vì xoá.",
   "notes":"Lý do: route cũ gọi `cloudinary.uploader.destroy` cho ảnh mà KHÔNG có 409 chặn (`route.ts:153-158`), nên xoá một ảnh là phá bài học ngay, không undo. Bẫy đã tránh: transform doc trên đường đọc sẽ bị autosave (min 3s) đóng đinh lên R2 và xoá vĩnh viễn URL gốc — `GET /api/lessons/[id]/content` chính là bộ nạp của `BlockEditor`. Placeholder quyết theo BỀ MẶT chứ không theo vai, để `simulate=1` (D-349) không lệch. Purge: bỏ qua asset mồ côi, chỉ chạy khi đã cảnh báo ≥24h, lô 50 (Vercel cắt 300s), và tính ref TRƯỚC khi xoá row để báo lỗ không rỗng. Kèm 3 lỗi kế toán dung lượng: thanh dung lượng lệch cổng chặn, preflight chuyển chủ bỏ sót `LessonAttachment`, và đính kèm không bao giờ đổi chủ theo khoá học. Trần upload ảnh 5 MB → 4 MB vì trần body Vercel là 4.5 MB. Pha B (đếm lượt dùng của ảnh) và pha C (index thân bài) chưa làm.",
   "tags":["Media","Storage","Safety"] }
```

- [ ] **Step 5: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: D-351 — thùng rác media, ẩn ảnh bằng sidecar, 3 lỗi kế toán dung lượng"
```

---

## Self-Review

**Spec coverage (pha A):** §4 data model ⇒ Task 1. §5.1 API ⇒ Task 3, 4, 5. §5.2 dung lượng ⇒ Task
5, 11. §5.3 cron ⇒ Task 8. §5.4 ẩn ảnh ⇒ Task 7. §5.5 trần 4 MB ⇒ Task 10. §5.6 UI ⇒ Task 12. §8
owner transfer ⇒ Task 9. Bất biến #4 (`replace`) ⇒ Task 6. Decision Log ⇒ Task 13.

**Chưa thuộc pha A (đúng chủ ý, có plan riêng):** đếm lượt dùng của ảnh + `usageComplete` + nhãn "ít
nhất n nơi" + chặn xoá cho ảnh (pha B); `MediaBodyRef`/`mediaUsageKey`/backfill (pha C); ba chỗ
`usedCount ?? 0` ở `MediaManager.tsx:275,280,351` **đi cùng pha B** vì chỉ khi ảnh trả số thật thì
chúng mới đổi hành vi.

**Điểm cần xác minh khi thi hành (đã ghi trong task, đừng đoán):**

1. Tên thuộc tính detail của `FeatureError` (`src/lib/entitlements-core.ts`) — Task 11 Step 1.
2. `daysLeft` phải do **server** trả, vì `media-trash.ts` là `server-only` (Task 12 Step 3).
3. Test cũ của `DELETE` về force-clear-reference sẽ đỏ do hành vi đổi có chủ ý — sửa test, đừng sửa
   hành vi ngược lại (Task 3 Step 4).
