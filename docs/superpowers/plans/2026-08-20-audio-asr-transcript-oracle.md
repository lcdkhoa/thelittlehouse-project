# Transcript tự động cho audio (Oracle) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành từng
> task. **CẤM dùng subagent** — CLAUDE.md §Conventions. Steps dùng checkbox (`- [ ]`).

**Goal:** Giáo viên bấm một nút và nhận transcript + WebVTT cho tệp audio, miễn phí, chạy nền trên
máy Oracle qua REST Workers AI.

**Architecture:** Đợt A vá ba lỗi nền móng đã xác nhận trên dữ liệu production. Đợt B thêm bốn cột
trạng thái vào `MediaAsset`, một lib thuần dựng WebVTT, một lib gọi Cloudflare, một route trả 202 rồi
chạy nền, một cron quét job kẹt, và một nút trong `MediaManager`.

**Tech Stack:** Next.js 16 route handlers (`runtime = "nodejs"`), Prisma 7, `@aws-sdk/client-s3` cho
R2, `fetch` gọi REST Workers AI, Vitest (projects `unit` + `dom`), MUI 9.

**Spec:** `docs/superpowers/specs/2026-08-20-audio-asr-transcript-oracle-design.md`

## Global Constraints

- **Không bịa.** Mọi khẳng định về hành vi code phải đọc tận mắt trước.
- **Bug fix ⇒ test tái hiện viết TRƯỚC, phải thấy ĐỎ, rồi mới sửa.**
- **Đủ 4 vai** ở mọi route: `student` / `teacher` chủ khoá / **co-teacher ACCEPTED** / `admin`.
- **Miễn phí mọi gói.** Không thêm khoá `FEATURE_REGISTRY`, không gọi `requireFeature`/`getLimit`.
- **Chỉ AUDIO.** Không đụng VIDEO, không thêm `ffmpeg`.
- Mọi chữ người dùng thấy phải có **cả `vi` và `en`** trong `src/i18n/messages/`.
- Lỗi form theo 3 tầng (D-317): lỗi một ô ⇒ helper text; nghiệp vụ ⇒ banner; hệ thống ⇒ toast.
  Server trả **khoá i18n**, không trả câu tiếng Anh.
- Cột `transcriptVtt` **không bao giờ** xuất hiện trong `select` của một endpoint danh sách.
- Chạy `npx prettier --write` **chỉ trên file đã sửa**. **Không** `npm run format`.
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có trailer `Co-Authored-By`.
- Nhánh làm việc: `feat/asr-transcript`, cắt từ `master`.

---

## ĐỢT A — vá nền móng

### Task 1: Quyền theo ĐỘI dạy, không theo một chủ sở hữu

**Files:**

- Modify: `src/lib/media-assets.ts` (thêm `canManageAsset`)
- Modify: `src/app/api/media/assets/[id]/route.ts:73,105-108,154`
- Test: `src/app/api/media/assets/[id]/route.test.ts`

**Interfaces:**

- Produces: `canManageAsset(user: { id: string; role: string }, asset: { ownerId: string | null; courseId: string | null }): Promise<boolean>`

- [ ] **Step 1: Viết test ĐỎ — co-teacher bị 404 ở cả ba handler**

```ts
describe("co-teacher (D-199 precedent)", () => {
  beforeEach(() => {
    mockedAuth.mockResolvedValue({ id: "co1", role: "teacher", email: "co@x.com" } as never);
  });

  it("GET lets an accepted co-teacher read an asset owned by the course owner", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1", ownerId: "owner1", courseId: "c1", kind: "AUDIO",
      bunnyVideoId: null, url: "https://r2/a.mp3", name: "A",
      createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-02"),
    } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
  });

  it("GET still 404s a teacher who is on no course team", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1", ownerId: "owner1", courseId: "c1", kind: "AUDIO",
      bunnyVideoId: null, url: "https://r2/a.mp3", name: "A",
      createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-02"),
    } as never);
    mockedIsCourseTeacher.mockResolvedValue(false);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("GET 404s when the asset has no course at all (no team to belong to)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1", ownerId: "owner1", courseId: null, kind: "AUDIO",
      bunnyVideoId: null, url: "https://r2/a.mp3", name: "A",
      createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-02"),
    } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("PATCH lets a co-teacher edit the transcript", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ownerId: "owner1", courseId: "c1",
    } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1", name: "A", createdAt: new Date(), updatedAt: new Date(),
    } as never);
    const res = await PATCH(makeReq({ transcript: "xin chao" }), params);
    expect(res.status).toBe(200);
  });
});
```

Thêm vào khối mock đầu file (`vi.mock("@/lib/auth", ...)`) khoá `isCourseTeacher: vi.fn()`, và ở
phần import thêm `import { isCourseTeacher } from "@/lib/auth";` +
`const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);`. Trong `beforeEach` gốc đặt
`mockedIsCourseTeacher.mockResolvedValue(false);` để mọi test cũ giữ nguyên hành vi.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts" -t "co-teacher"`
Expected: FAIL — 3 test nhận 404/403 thay vì 200.

- [ ] **Step 3: Thêm `canManageAsset`**

Trong `src/lib/media-assets.ts`, thêm import `isCourseTeacher` và hàm:

```ts
import { isCourseTeacher } from "@/lib/auth";

/**
 * Ai được quản lí một asset. `createMediaAsset` gán `ownerId` = CHỦ KHOÁ cho một
 * upload thuộc khoá (xem `resolveOwnerId`), nên phép so `ownerId === user.id` một
 * mình khoá trợ giảng ra ngoài chính tệp họ vừa tải lên. Đội dạy là đơn vị đúng —
 * cùng tiền lệ với `media/video/[id]/status` (D-199).
 *
 * Asset KHÔNG thuộc khoá nào (`courseId` null) không có đội, nên chỉ chủ sở hữu
 * và admin quản lí được: đó là tệp riêng của kho cá nhân.
 */
export async function canManageAsset(
  user: { id: string; role: string },
  asset: { ownerId: string | null; courseId: string | null },
): Promise<boolean> {
  if (user.role === "admin") return true;
  if (asset.ownerId && asset.ownerId === user.id) return true;
  if (!asset.courseId) return false;
  return isCourseTeacher(user.id, asset.courseId);
}
```

- [ ] **Step 4: Dùng nó ở cả ba handler**

`src/app/api/media/assets/[id]/route.ts`:

- GET: thay `if (!asset || (user.role !== "admin" && asset.ownerId !== user.id))` bằng
  `if (!asset || !(await canManageAsset(user, asset)))`.
- PATCH: `select` đổi từ `{ ownerId: true }` thành `{ ownerId: true, courseId: true }`, rồi cùng
  phép kiểm như trên.
- DELETE: cùng phép kiểm (dùng `DETAIL_SELECT`, đã có `courseId`).

- [ ] **Step 5: Chạy lại toàn bộ file test**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts"`
Expected: PASS, không test cũ nào đỏ.

- [ ] **Step 6: Commit**

```bash
git add "src/lib/media-assets.ts" "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts"
git commit -m "fix(media): tro giang quan li duoc asset trong khoa cua chu khoa"
```

---

### Task 2: Transcript đi theo BITS khi thay tệp

**Files:**

- Modify: `src/app/api/media/assets/[id]/replace/route.ts:12-26,88-97,112-129`
- Test: `src/app/api/media/assets/[id]/replace/route.test.ts`

**Interfaces:**

- Consumes: `canManageAsset` từ Task 1 (không bắt buộc ở task này; replace giữ nguyên phép kiểm
  chủ-sở-hữu-hoặc-admin, xem Step 3 để biết lý do)

- [ ] **Step 1: Viết test ĐỎ**

```ts
it("A takes B's transcript when the bits move (fresh upload B has none ⇒ A's is cleared)", async () => {
  prismaMock.mediaAsset.findUnique
    .mockResolvedValueOnce({
      id: "A", ownerId: "u1", courseId: "c1", kind: "AUDIO", status: "READY",
      provider: "R2", bunnyVideoId: null, url: "https://r2/old.mp3",
      providerKey: "old.mp3", sizeBytes: 10, durationSec: 60, deletedAt: null,
      name: "A", transcript: "loi cua file CU", transcriptSource: "manual",
      transcriptVtt: "WEBVTT\n\ncu", transcriptStatus: "DONE",
    } as never)
    .mockResolvedValueOnce({
      id: "B", ownerId: "u1", courseId: "c1", kind: "AUDIO", status: "UPLOADING",
      provider: "R2", bunnyVideoId: null, url: "https://r2/new.mp3",
      providerKey: "new.mp3", sizeBytes: 20, durationSec: 90, deletedAt: null,
      name: "B", transcript: null, transcriptSource: null,
      transcriptVtt: null, transcriptStatus: null,
    } as never);

  const res = await POST(makeReq({ newAssetId: "B" }), params);
  expect(res.status).toBe(200);

  const updateCall = prismaMock.mediaAsset.update.mock.calls.find(
    (c) => (c[0] as { where: { id: string } }).where.id === "A",
  );
  expect(updateCall?.[0].data).toMatchObject({
    transcript: null,
    transcriptSource: null,
    transcriptVtt: null,
    transcriptStatus: null,
    transcriptError: null,
    transcriptRequestedAt: null,
  });
});

it("the archive row keeps A's OLD transcript, because it keeps A's old bits", async () => {
  // ...cùng dựng như trên...
  const createCall = prismaMock.mediaAsset.create.mock.calls[0];
  expect(createCall?.[0].data).toMatchObject({
    transcript: "loi cua file CU",
    transcriptSource: "manual",
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts" -t "transcript"`
Expected: FAIL — `data` không chứa khoá `transcript` nào.

- [ ] **Step 3: Sửa route**

Thêm sáu khoá vào `ASSET_SELECT`: `transcript`, `transcriptSource`, `transcriptVtt`,
`transcriptStatus`, `transcriptError`, `transcriptRequestedAt`.

Trong `tx.mediaAsset.update` cho A, thêm:

```ts
        // Transcript thuộc về BITS, không thuộc về row (`src/lib/audio-transcript.ts`).
        // A vừa nhận bits của B nên A phải nhận luôn transcript của B — thường là
        // null, vì B là tệp vừa tải lên. Giữ nguyên transcript cũ ở đây là để
        // giáo viên đọc lời của tệp KHÁC (lỗi có từ D-251).
        transcript: B.transcript,
        transcriptSource: B.transcriptSource,
        transcriptVtt: B.transcriptVtt,
        transcriptStatus: B.transcriptStatus,
        transcriptError: B.transcriptError,
        transcriptRequestedAt: B.transcriptRequestedAt,
```

Trong `tx.mediaAsset.create` (row lưu trữ), thêm:

```ts
            // Row này giữ bits CŨ của A, nên nó giữ luôn transcript cũ của A.
            // Khôi phục từ thùng rác vì thế trả lại đúng cặp bits + lời.
            transcript: A.transcript,
            transcriptSource: A.transcriptSource,
            transcriptVtt: A.transcriptVtt,
```

**Không** đổi phép kiểm quyền của route này sang `canManageAsset`: replace là thao tác khó đảo
ngược trên tệp của chủ khoá và hiện chỉ chủ sở hữu/admin làm được. Mở rộng cho trợ giảng là một
quyết định sản phẩm riêng, không nằm trong phạm vi đã chốt.

- [ ] **Step 4: Chạy lại**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/media/assets/[id]/replace/route.ts" "src/app/api/media/assets/[id]/replace/route.test.ts"
git commit -m "fix(media): thay tep thi transcript di theo bits, khong giu lai loi cu"
```

*(Sáu cột `transcript*` mới chỉ tồn tại sau Task 4. Task này chạy TRƯỚC nên chỉ dùng hai cột đã có
là `transcript` + `transcriptSource`; bốn cột còn lại được thêm vào cùng lúc với migration ở
Task 4, Step 5.)*

---

### Task 3: Audio có độ dài và rời được `UPLOADING`

**Files:**

- Create: `src/utils/probe-audio-duration.ts`
- Create: `src/utils/probe-audio-duration.test.ts`
- Create: `src/app/api/media/assets/[id]/complete/route.ts`
- Create: `src/app/api/media/assets/[id]/complete/route.test.ts`
- Create: `scripts/backfill-audio-ready.ts`
- Modify: `src/components/Media/upload-helpers.ts:86-114`
- Modify: `src/app/api/media/audio-upload-url/route.ts:26-31,86-96`

**Interfaces:**

- Produces: `probeAudioDuration(file: File): Promise<number>` (0 = không đọc được)
- Produces: `POST /api/media/assets/[id]/complete` body `{}` → `{ success: true, data: { status: "READY" } }`

- [ ] **Step 1: Viết test cho `probeAudioDuration`**

```ts
import { describe, expect, it, vi } from "vitest";
import { probeAudioDuration } from "./probe-audio-duration";

describe("probeAudioDuration", () => {
  it("resolves the metadata duration", async () => {
    const el = { preload: "", src: "", duration: 12.4 } as Record<string, unknown>;
    vi.spyOn(document, "createElement").mockReturnValue(el as never);
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() });
    const p = probeAudioDuration(new File([], "a.mp3"));
    (el.onloadedmetadata as () => void)();
    await expect(p).resolves.toBe(12.4);
  });

  it("resolves 0 when the file cannot be decoded", async () => {
    const el = { preload: "", src: "" } as Record<string, unknown>;
    vi.spyOn(document, "createElement").mockReturnValue(el as never);
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() });
    const p = probeAudioDuration(new File([], "a.mp3"));
    (el.onerror as () => void)();
    await expect(p).resolves.toBe(0);
  });

  it("resolves 0 for a non-finite duration (streaming / unknown length)", async () => {
    const el = { preload: "", src: "", duration: Infinity } as Record<string, unknown>;
    vi.spyOn(document, "createElement").mockReturnValue(el as never);
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() });
    const p = probeAudioDuration(new File([], "a.mp3"));
    (el.onloadedmetadata as () => void)();
    await expect(p).resolves.toBe(0);
  });
});
```

File này phải khớp project `dom` (jsdom) — đặt ở `src/utils/` thì nó khớp `unit` (node). `document`
không tồn tại ở node env ⇒ **đặt tên file là `probe-audio-duration.test.tsx`** để rơi vào project
`dom` theo `src/app/**/*.test.tsx`? **Không** — `src/utils/**` chỉ được project `unit` gom
(`vitest.config.ts:101`). Vì vậy test này dựng `document` giả bằng `vi.stubGlobal("document", ...)`
thay vì dựa vào jsdom:

```ts
vi.stubGlobal("document", { createElement: () => el });
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/utils/probe-audio-duration.test.ts`
Expected: FAIL — "Failed to resolve import ./probe-audio-duration".

- [ ] **Step 3: Viết `probe-audio-duration.ts`**

```ts
/**
 * Đọc độ dài (giây) của một tệp audio ngay tại trình duyệt, bằng cách nạp metadata
 * vào một thẻ `<audio>` rời. Trả 0 khi không đọc được — người gọi coi 0 là "chưa
 * biết" chứ không phải "dài 0 giây".
 *
 * Cùng khuôn với `probe-video-height.ts`, và cùng lý do phải là module riêng:
 * jsdom không bắn `loadedmetadata` lẫn `error` cho `<audio>`, nên mọi test của
 * luồng upload phải chặn đúng mối nối này, nếu không sẽ treo.
 *
 * Đây là con số do CLIENT khai, tức là GỢI Ý chứ không phải sự thật. Đường ASR
 * ghi đè lại bằng `transcription_info.duration` — số đo thật của model.
 */
export function probeAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("audio") as HTMLAudioElement;
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = el.duration;
      resolve(Number.isFinite(d) && d > 0 ? d : 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/utils/probe-audio-duration.test.ts`
Expected: PASS (3 test).

- [ ] **Step 5: Gửi độ dài lúc xin presigned URL**

`src/app/api/media/audio-upload-url/route.ts` — thêm vào `bodySchema`:

```ts
  // Độ dài do client đo (`probeAudioDuration`). GỢI Ý, không phải sự thật: chỉ
  // dùng để hiện ra và để chặn sớm; đường ASR ghi đè bằng số của model.
  durationSec: z.number().positive().max(24 * 60 * 60).nullable().optional(),
```

và truyền vào `createMediaAsset`: `durationSec: durationSec ?? null,`.

`src/components/Media/upload-helpers.ts` — trong `uploadAudioFile`:

```ts
  const durationSec = await probeAudioDuration(file);
```

đặt trước `fetch("/api/media/audio-upload-url", ...)`, thêm `durationSec: durationSec || null` vào
body, và **sau khi PUT thành công** gọi route hoàn tất:

```ts
  // Bits đã nằm trong R2 ⇒ asset READY. Thiếu bước này thì mọi tệp audio kẹt
  // `UPLOADING` vĩnh viễn (đo 2026-08-19: 3/3 tệp thật đang kẹt như vậy).
  // Lỗi ở đây KHÔNG được làm hỏng cả lần upload — bits đã lên rồi.
  if (json.data.assetId) {
    try {
      await fetch(`/api/media/assets/${json.data.assetId}/complete`, { method: "POST" });
    } catch {
      /* cron/backfill sẽ dọn; không chặn giáo viên vì một cú ping trượt */
    }
  }
```

và trả `durationSec: durationSec || null` thay cho `null`.

- [ ] **Step 6: Viết test cho route hoàn tất (đủ 4 vai)**

`src/app/api/media/assets/[id]/complete/route.test.ts` — dựng theo đúng khuôn mock của
`src/app/api/media/assets/[id]/route.test.ts` (bắt buộc có `AuthError` trong mock `@/lib/auth`).
Các nhánh phải phủ:

```ts
it("403s a student", async () => { /* role student ⇒ 403 */ });
it("flips an AUDIO asset with bits to READY (owner)", async () => { /* 200, update status READY */ });
it("lets an accepted co-teacher complete it", async () => { /* isCourseTeacher true ⇒ 200 */ });
it("lets an admin complete it", async () => { /* role admin ⇒ 200 */ });
it("404s a teacher on no team", async () => { /* isCourseTeacher false ⇒ 404 */ });
it("400s a VIDEO asset (Bunny owns that lifecycle)", async () => { /* kind VIDEO ⇒ 400 */ });
it("409s when the asset has no url yet (no bits to be ready for)", async () => { /* url null ⇒ 409 */ });
it("is idempotent — completing an already READY asset returns 200", async () => { /* 200 */ });
```

- [ ] **Step 7: Chạy để thấy ĐỎ, rồi viết route**

Run: `npx vitest run "src/app/api/media/assets/[id]/complete/route.test.ts"` → FAIL.

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { canManageAsset } from "@/lib/media-assets";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/media/assets/[id]/complete — đóng dấu READY cho một upload AUDIO sau
// khi client PUT xong bits lên R2.
//
// Vì sao AUDIO cần route này mà VIDEO thì không: vòng đời video do Bunny đóng dấu
// qua `media/video/[id]/status` (D-199), còn audio đi thẳng lên R2 bằng presigned
// PUT nên KHÔNG có ai báo lại. Hệ quả đo được 2026-08-19: 3/3 asset AUDIO thật
// đang kẹt `UPLOADING`.
//
// Định nghĩa "sẵn sàng" của audio là "bits đã ở R2", tức là có `url` — chính định
// nghĩa mà `assets/[id]/replace/route.ts:57` đã dùng.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { id: true, kind: true, url: true, status: true, ownerId: true, courseId: true },
    });
    if (!asset || !(await canManageAsset(user, asset))) return jsonError(404, "Asset not found");
    if (asset.kind !== "AUDIO") return jsonError(400, "errors.media.completeAudioOnly");
    if (!asset.url) return jsonError(409, "errors.media.completeNoBits");

    // Idempotent: gọi lại trên row đã READY vẫn trả 200. Client gọi route này
    // trong khối try/catch không chặn, nên gọi trùng là chuyện bình thường.
    if (asset.status !== "READY") {
      await prisma.mediaAsset.update({ where: { id }, data: { status: "READY" } });
    }
    return jsonOk({ status: "READY" });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/complete");
  }
}
```

Run lại: PASS.

- [ ] **Step 8: Script backfill cho 3 dòng đang kẹt**

`scripts/backfill-audio-ready.ts` — dùng `objectExists` để chứng minh bits có thật rồi mới đóng dấu
READY. **Không** đoán độ dài: độ dài chỉ có khi chạy ASR hoặc khi tệp được thay.

```ts
import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { objectExists } from "@/utils/cloudflare-bucket";

/**
 * Đóng dấu READY cho asset AUDIO cũ đang kẹt `UPLOADING` (đo 2026-08-19: 3/3 tệp
 * thật). Chỉ đóng dấu khi `objectExists` xác nhận bits có trong R2 — trạng thái
 * phải dựa trên bằng chứng, không dựa trên suy đoán.
 *
 * `durationSec` CỐ Ý không được đoán: không có decoder ở server, và một con số bịa
 * ra sẽ trực tiếp làm sai phép kế toán hạn mức ASR.
 */
async function main() {
  const rows = await prisma.mediaAsset.findMany({
    where: { kind: "AUDIO", status: "UPLOADING", deletedAt: null },
    select: { id: true, name: true, providerKey: true, url: true },
  });
  let fixed = 0;
  for (const r of rows) {
    if (!r.providerKey || !r.url) {
      console.log(`bo qua ${r.id} (${r.name}): thieu providerKey/url`);
      continue;
    }
    if (!(await objectExists(r.providerKey))) {
      console.log(`bo qua ${r.id} (${r.name}): khong thay object trong R2`);
      continue;
    }
    await prisma.mediaAsset.update({ where: { id: r.id }, data: { status: "READY" } });
    fixed += 1;
    console.log(`READY ${r.id} (${r.name})`);
  }
  console.log(`xong: ${fixed}/${rows.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
```

Thêm `"db:backfill:audio-ready": "tsx --conditions=react-server --env-file=.env.local scripts/backfill-audio-ready.ts"` vào `package.json`.

Test `scripts/backfill-audio-ready.test.ts`: mock `@/lib/prisma` + `@/utils/cloudflare-bucket`, phủ
ba nhánh (thiếu key ⇒ bỏ qua, không có object ⇒ bỏ qua, có object ⇒ update).

- [ ] **Step 9: Commit**

```bash
git add src/utils/probe-audio-duration.ts src/utils/probe-audio-duration.test.ts \
  "src/app/api/media/assets/[id]/complete" src/components/Media/upload-helpers.ts \
  src/app/api/media/audio-upload-url/route.ts scripts/backfill-audio-ready.ts \
  scripts/backfill-audio-ready.test.ts package.json
git commit -m "fix(media): audio co durationSec va roi duoc trang thai UPLOADING"
```

---

## ĐỢT B — nút transcript tự động

### Task 4: Migration + schema cho bốn cột trạng thái

**Files:**

- Create: `prisma/migrations/20260820120000_asr_transcript/migration.sql`
- Modify: `prisma/schema.prisma` (model `MediaAsset`)
- Modify: `src/app/api/media/assets/[id]/replace/route.ts` (bật bốn cột còn lại của Task 2)

- [ ] **Step 1: Viết migration SQL bằng tay**

```sql
-- Transcript tự động cho audio (D-394). Thuần cộng thêm, nullable, không default:
-- code cũ không biết bốn cột này vẫn chạy, nên áp trước hay sau deploy đều được.
--
-- `transcriptStatus` là TEXT chứ không phải enum, để đồng bộ với `transcriptSource`
-- đã có sẵn trên CHÍNH model này. Tập giá trị đóng (PENDING/RUNNING/DONE/FAILED)
-- được ép ở tầng TypeScript.
--
-- `transcriptError` giữ KHOÁ i18n, không giữ câu tiếng Anh — cùng luật với envelope
-- lỗi 3 tầng (D-317).
--
-- `transcriptVtt` có thể ~366 KB cho một tệp 60 phút (đo 2026-08-19: 6,1 KB/phút
-- trên tiếng nói thật). KHÔNG bao giờ đưa cột này vào `select` của endpoint danh sách.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptStatus" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptError" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptRequestedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptVtt" TEXT;

-- Cổng chặn hạn mức đếm theo NGÀY trên `transcriptRequestedAt`; không có index thì
-- mỗi lần bấm nút là một lần quét bảng.
CREATE INDEX "media_assets_transcriptRequestedAt_idx"
  ON "littlehouse"."media_assets"("transcriptRequestedAt");
```

- [ ] **Step 2: Sửa `prisma/schema.prisma`**

Ngay dưới `transcriptSource` trong model `MediaAsset`:

```prisma
  // Vòng đời của một lần chạy ASR (D-394). null = chưa từng chạy.
  // Tập đóng: PENDING | RUNNING | DONE | FAILED — ép ở TS, xem src/lib/asr.ts.
  transcriptStatus      String?
  // KHOÁ i18n của lý do hỏng, không phải câu tiếng Anh (D-317).
  transcriptError       String?
  transcriptRequestedAt DateTime?
  // WebVTT do TA dựng từ `segments[]`, không phải `result.vtt` của model — bản của
  // model in `60:03.140` (phút = 60) sai chuẩn WebVTT với tệp > 60 phút, và mỗi cue
  // chỉ một TỪ. Đo 2026-08-19. ~366 KB cho tệp 60 phút ⇒ KHÔNG đưa vào select danh sách.
  transcriptVtt         String?
```

và thêm vào khối `@@index`: `@@index([transcriptRequestedAt])`.

- [ ] **Step 3: Sinh client + áp migration**

Run: `npm run db:generate && npm run db:migrate:deploy`
Expected: `prisma generate` xong, migration `20260820120000_asr_transcript` applied.

*(Nếu `migrate deploy` báo drift: **không** chạy `prisma migrate dev` — nó hỏng ở shadow DB trong môi
trường này. Hand-author là đúng đường, xem CLAUDE.md §Migrations note.)*

- [ ] **Step 4: Bật bốn cột còn lại ở replace route**

Bỏ chú thích tạm ở cuối Task 2 và thêm đủ sáu khoá vào `ASSET_SELECT` + hai khối `data`.
Chạy: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts"` → PASS.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260820120000_asr_transcript "src/app/api/media/assets/[id]/replace"
git commit -m "feat(media): them bon cot trang thai transcript tu dong"
```

---

### Task 5: Đọc bytes từ R2

**Files:**

- Modify: `src/utils/cloudflare-bucket.ts` (thêm `getObjectBytes`)
- Test: `src/utils/cloudflare-bucket.test.ts`

**Interfaces:**

- Produces: `getObjectBytes(key: string): Promise<Buffer | null>` (null = NoSuchKey)

- [ ] **Step 1: Test ĐỎ**

```ts
it("getObjectBytes returns the object body as a Buffer", async () => {
  sendMock.mockResolvedValue({ Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } });
  await expect(getObjectBytes("a.mp3")).resolves.toEqual(Buffer.from([1, 2, 3]));
});

it("getObjectBytes returns null when the key does not exist", async () => {
  const err = new Error("nope");
  err.name = "NoSuchKey";
  sendMock.mockRejectedValue(err);
  await expect(getObjectBytes("gone.mp3")).resolves.toBeNull();
});

it("getObjectBytes rethrows any other error", async () => {
  sendMock.mockRejectedValue(new Error("network down"));
  await expect(getObjectBytes("a.mp3")).rejects.toThrow("network down");
});
```

- [ ] **Step 2: Chạy → FAIL**

Run: `npx vitest run src/utils/cloudflare-bucket.test.ts -t getObjectBytes`

- [ ] **Step 3: Viết hàm** (đặt ngay dưới `getObjectText`)

```ts
/**
 * Đọc một object từ R2 ra Buffer. Trả null khi object không tồn tại (NoSuchKey).
 *
 * Khác `getObjectText`: audio là nhị phân, ép qua UTF-8 sẽ hỏng byte. Người gọi
 * duy nhất hiện nay là `src/lib/asr.ts`, và nó phải tự chặn kích thước TRƯỚC khi
 * gọi — hàm này nạp toàn bộ tệp vào bộ nhớ.
 */
export async function getObjectBytes(key: string): Promise<Buffer | null> {
  try {
    const result = await getR2Client().send(
      new GetObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    );
    if (!result.Body) return null;
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof Error && error.name === "NoSuchKey") return null;
    throw error;
  }
}
```

- [ ] **Step 4: Chạy → PASS. Commit**

```bash
git add src/utils/cloudflare-bucket.ts src/utils/cloudflare-bucket.test.ts
git commit -m "feat(r2): them getObjectBytes de doc audio nhi phan"
```

---

### Task 6: Dựng WebVTT từ `segments[]` (thuần)

**Files:**

- Create: `src/lib/asr-vtt.ts`
- Create: `src/lib/asr-vtt.test.ts`

**Interfaces:**

- Produces: `buildVtt(segments: AsrSegment[]): string`
- Produces: `type AsrSegment = { start: number; end: number; text: string }`
- Produces: `formatVttTime(seconds: number): string` (xuất để test trực tiếp mốc giờ)

- [ ] **Step 1: Viết test ĐỎ — mọi lỗi đã ĐO được của `result.vtt`**

```ts
import { describe, expect, it } from "vitest";
import { buildVtt, formatVttTime } from "./asr-vtt";

describe("formatVttTime", () => {
  it("pads to HH:MM:SS.mmm below one hour", () => {
    expect(formatVttTime(3.14)).toBe("00:00:03.140");
  });

  // Đây là lỗi ĐO ĐƯỢC của `result.vtt` ngày 2026-08-19: model in "60:03.140",
  // tức phút = 60 trong dạng MM:SS, sai chuẩn WebVTT.
  it("rolls over into the hours field past 60 minutes", () => {
    expect(formatVttTime(3603.14)).toBe("01:00:03.140");
  });

  it("handles multi-hour input", () => { expect(formatVttTime(7325.5)).toBe("02:02:05.500"); });
  it("clamps a negative timestamp to zero", () => { expect(formatVttTime(-1)).toBe("00:00:00.000"); });
  it("rounds milliseconds rather than truncating", () => {
    expect(formatVttTime(1.0009)).toBe("00:00:01.001");
  });
});

describe("buildVtt", () => {
  it("emits a WEBVTT header and one cue per segment", () => {
    expect(buildVtt([{ start: 0, end: 1.5, text: "Xin chao" }])).toBe(
      "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nXin chao\n",
    );
  });

  // Cue dài bằng 0 đã ĐO được trong `result.vtt`: "60:03.140 --> 60:03.140".
  it("drops a zero-length cue", () => {
    expect(buildVtt([{ start: 2, end: 2, text: "x" }])).toBe("WEBVTT\n");
  });

  it("drops a cue whose end precedes its start", () => {
    expect(buildVtt([{ start: 5, end: 4, text: "x" }])).toBe("WEBVTT\n");
  });

  it("drops a blank cue", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "   " }])).toBe("WEBVTT\n");
  });

  it("trims surrounding whitespace the model puts in front of each segment", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "  Xin chao  " }])).toContain("\nXin chao\n");
  });

  it("collapses a newline inside a segment so it cannot split the cue", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "a\n\nb" }])).toContain("\na b\n");
  });

  it("returns a header-only document for an empty list", () => {
    expect(buildVtt([])).toBe("WEBVTT\n");
  });

  it("skips a segment with non-finite numbers instead of emitting NaN", () => {
    expect(buildVtt([{ start: NaN, end: 1, text: "x" }])).toBe("WEBVTT\n");
  });
});
```

- [ ] **Step 2: Chạy → FAIL**

Run: `npx vitest run src/lib/asr-vtt.test.ts`
Expected: FAIL — "Failed to resolve import ./asr-vtt".

- [ ] **Step 3: Viết `src/lib/asr-vtt.ts`**

```ts
/**
 * Dựng WebVTT từ `segments[]` của Workers AI — THUẦN, không Prisma, không React.
 *
 * Vì sao không dùng `result.vtt` mà model trả sẵn (đo 2026-08-19, D-394):
 *   1. Qua mốc 60 phút nó in `60:03.140`, tức phút = 60 trong dạng `MM:SS`.
 *      WebVTT bắt buộc `HH:MM:SS.mmm` khi vượt một giờ và phần phút phải 00–59.
 *   2. Nó chứa cue dài bằng 0 (`60:03.140 --> 60:03.140`).
 *   3. Mỗi cue chỉ MỘT TỪ — 634 từ cho 10 phút — không đọc được như phụ đề.
 * `segments[]` thì đúng: segment cuối của tệp 3.610 giây là `{start: 3606.36,
 * end: 3608.6}`.
 */

export interface AsrSegment {
  start: number;
  end: number;
  text: string;
}

/** Giây → `HH:MM:SS.mmm`. Âm bị kẹp về 0; mili giây làm TRÒN, không cắt cụt. */
export function formatVttTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const ms = total % 1000;
  const s = Math.floor(total / 1000) % 60;
  const m = Math.floor(total / 60000) % 60;
  const h = Math.floor(total / 3600000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

export function buildVtt(segments: AsrSegment[]): string {
  const cues: string[] = [];
  for (const seg of segments) {
    if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end)) continue;
    if (seg.end <= seg.start) continue;
    // Xuống dòng bên trong một cue sẽ tách nó thành hai dòng thoại. Ép về một dòng.
    const text = seg.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    cues.push(`${formatVttTime(seg.start)} --> ${formatVttTime(seg.end)}\n${text}\n`);
  }
  return cues.length === 0 ? "WEBVTT\n" : `WEBVTT\n\n${cues.join("\n")}`;
}
```

- [ ] **Step 4: Chạy → PASS (14 test). Commit**

```bash
git add src/lib/asr-vtt.ts src/lib/asr-vtt.test.ts
git commit -m "feat(asr): dung WebVTT tu segments, tu sinh moc gio"
```

---

### Task 7: Lib gọi Workers AI + hai trần chi phí

**Files:**

- Create: `src/lib/asr.ts`
- Create: `src/lib/asr.test.ts`

**Interfaces:**

- Produces: `ASR_MAX_BYTES = 100 * 1024 * 1024`, `ASR_MAX_SECONDS = 3600`,
  `ASR_DAILY_SECONDS_GLOBAL = 7200`, `ASR_DAILY_SECONDS_OWNER = 3600`
- Produces: `type TranscriptStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED"`
- Produces: `transcribeObject(key: string): Promise<AsrResult>` với
  `AsrResult = { text: string; vtt: string; durationSec: number; language: string | null; neurons: number }`
- Produces: `assertDailyBudget(ownerId: string | null, seconds: number, now: Date): Promise<void>`

- [ ] **Step 1: Test ĐỎ**

```ts
it("posts the object as base64 and maps the response", async () => { /* fetch mock trả result đầy đủ */ });
it("throws ASR_FILE_TOO_LARGE before reading anything when the asset exceeds ASR_MAX_BYTES", async () => {});
it("throws ASR_OBJECT_MISSING when R2 has no such key", async () => {});
it("throws ASR_UPSTREAM when Cloudflare answers non-2xx", async () => {});
it("throws ASR_UPSTREAM when the envelope says success:false", async () => {});
it("builds the vtt from segments, never from result.vtt", async () => {
  // result.vtt cố ý đặt giá trị rác "60:03.140 --> 60:03.140" để chứng minh
  // hàm KHÔNG chép nó ra.
});
it("assertDailyBudget throws ASR_DAILY_LIMIT when the global total would exceed the cap", async () => {});
it("assertDailyBudget throws ASR_OWNER_LIMIT when one owner would exceed their cap", async () => {});
it("assertDailyBudget counts from 00:00 UTC, not from local midnight", async () => {});
it("assertDailyBudget passes when both totals stay under", async () => {});
```

- [ ] **Step 2: Chạy → FAIL. Viết `src/lib/asr.ts`**

```ts
import "server-only";
import { DomainError } from "@/lib/domain-error";
import { buildVtt, type AsrSegment } from "@/lib/asr-vtt";
import { prisma } from "@/lib/prisma";
import { getObjectBytes } from "@/utils/cloudflare-bucket";

const MODEL = "@cf/openai/whisper-large-v3-turbo";

/**
 * Trần MỘT TỆP. 100 MB đã đo là chạy được (2026-08-19: 200 MB cũng trả 200), nên
 * đây là trần BỘ NHỚ của máy ta chứ không phải trần của Cloudflare: base64 của N
 * byte tốn thêm 1,33 N, tức đỉnh ~233 MB cho một tệp 100 MB.
 */
export const ASR_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Trần độ dài MỘT TỆP. Đây là quyết định CHI PHÍ, không phải giới hạn kỹ thuật:
 * mốc 3.600 giây đã đo là KHÔNG phải trần cứng (tệp 3.610 s trả 200). 60 phút
 * tiêu 2.798 neurons ≈ 28 % hạn mức miễn phí một ngày.
 */
export const ASR_MAX_SECONDS = 3600;

/**
 * Hai trần NGÀY. Hạn mức miễn phí đo được là 214,5 phút/ngày (10.000 neurons ở
 * 0,7772 neuron/giây). 120 phút chừa biên 94,5 phút, và biên đó là thứ hấp thụ
 * sai số của phép đếm xấp xỉ mô tả trong `assertDailyBudget`.
 */
export const ASR_DAILY_SECONDS_GLOBAL = 7200;
export const ASR_DAILY_SECONDS_OWNER = 3600;

export type TranscriptStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED";

export interface AsrResult {
  text: string;
  vtt: string;
  durationSec: number;
  language: string | null;
  neurons: number;
}

/** 00:00 UTC của ngày chứa `now`. Hạn mức Cloudflare reset theo UTC, không theo giờ VN. */
function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Chặn trước khi tiêu hạn mức: tổng toàn hệ thống và tổng của một chủ sở hữu.
 *
 * PHÉP ĐẾM NÀY LÀ XẤP XỈ, và phải nói thẳng: nó cộng `durationSec` của những asset
 * có `transcriptRequestedAt` trong ngày UTC. Chạy lại cùng một tệp trong ngày ghi
 * đè mốc đó nên chỉ được đếm MỘT lần, dù mỗi lần chạy đều tiêu neuron. Owner đã
 * loại bảng đếm riêng (D-394); biên 94,5 phút dưới trần thật là thứ bù cho sai số.
 *
 * `durationSec` null (tệp cũ chưa từng đo) đóng góp 0 — nghĩa là đếm THIẾU chứ
 * không đếm thừa. Đó là lý do thứ hai để giữ trần thấp hơn hẳn trần thật.
 */
export async function assertDailyBudget(
  ownerId: string | null,
  seconds: number,
  now: Date,
): Promise<void> {
  const since = utcDayStart(now);
  const [globalAgg, ownerAgg] = await Promise.all([
    prisma.mediaAsset.aggregate({
      _sum: { durationSec: true },
      where: { transcriptRequestedAt: { gte: since } },
    }),
    ownerId
      ? prisma.mediaAsset.aggregate({
          _sum: { durationSec: true },
          where: { ownerId, transcriptRequestedAt: { gte: since } },
        })
      : Promise.resolve({ _sum: { durationSec: 0 } }),
  ]);
  if ((globalAgg._sum.durationSec ?? 0) + seconds > ASR_DAILY_SECONDS_GLOBAL) {
    throw new DomainError("ASR_DAILY_LIMIT", 429);
  }
  if ((ownerAgg._sum.durationSec ?? 0) + seconds > ASR_DAILY_SECONDS_OWNER) {
    throw new DomainError("ASR_OWNER_LIMIT", 429);
  }
}

/**
 * Chạy ASR trên một object R2.
 *
 * `audio` BẮT BUỘC là chuỗi base64 — ArrayBuffer / Uint8Array / Blob / stream đều
 * bị schema của model từ chối (PROBE §1, đo 2026-08-10).
 *
 * CỐ Ý không truyền `language`: đo được `language` là LỆNH chứ không phải phỏng
 * đoán — ép sai ngôn ngữ thì model im lặng trả transcript sai kèm
 * `language_probability: 1`. Để trống thì model tự nhận diện và ta hiện kết quả
 * nhận diện ra cho giáo viên.
 */
export async function transcribeObject(key: string): Promise<AsrResult> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_ASR_TOKEN;
  if (!accountId || !token) throw new DomainError("ASR_NOT_CONFIGURED", 503);

  const bytes = await getObjectBytes(key);
  if (!bytes) throw new DomainError("ASR_OBJECT_MISSING", 404);
  if (bytes.byteLength > ASR_MAX_BYTES) throw new DomainError("ASR_FILE_TOO_LARGE", 413);

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ audio: bytes.toString("base64") }),
    },
  );
  const json = (await res.json()) as {
    success?: boolean;
    result?: {
      text?: string;
      segments?: AsrSegment[];
      transcription_info?: { duration?: number; language?: string };
      usage?: { neurons?: number };
    };
  };
  if (!res.ok || !json.success || !json.result) throw new DomainError("ASR_UPSTREAM", 502);

  const r = json.result;
  return {
    text: (r.text ?? "").trim(),
    // `result.vtt` CỐ Ý bị bỏ qua — xem `asr-vtt.ts` để biết ba lỗi đã đo được.
    vtt: buildVtt(r.segments ?? []),
    durationSec: Math.round(r.transcription_info?.duration ?? 0),
    language: r.transcription_info?.language ?? null,
    neurons: r.usage?.neurons ?? 0,
  };
}
```

- [ ] **Step 3: Chạy → PASS. Commit**

```bash
git add src/lib/asr.ts src/lib/asr.test.ts
git commit -m "feat(asr): lib goi Workers AI kem hai tran chi phi theo ngay"
```

---

### Task 8: Route transcribe — 202 rồi chạy nền

**Files:**

- Create: `src/app/api/media/assets/[id]/transcribe/route.ts`
- Create: `src/app/api/media/assets/[id]/transcribe/route.test.ts`
- Create: `src/lib/asr-run.ts` (phần chạy nền, tách ra để test được không qua HTTP)
- Create: `src/lib/asr-run.test.ts`

**Interfaces:**

- Consumes: `transcribeObject`, `assertDailyBudget`, `ASR_MAX_SECONDS`, `canManageAsset`
- Produces: `runTranscription(assetId: string): Promise<void>` — không bao giờ ném; mọi lỗi hạ cánh
  vào `transcriptStatus = "FAILED"` + `transcriptError` là khoá i18n.

- [ ] **Step 1: Test cho `runTranscription`**

```ts
it("writes text, vtt, source=asr and the model's duration on success", async () => {});
it("overwrites the client-probed durationSec with the model's measured duration", async () => {});
it("lands a DomainError code in transcriptError and sets FAILED", async () => {});
it("lands an unknown error as ASR_UNKNOWN and sets FAILED", async () => {});
it("never rejects, so a fire-and-forget caller cannot produce an unhandled rejection", async () => {});
it("does nothing when the asset vanished mid-run", async () => {});
```

- [ ] **Step 2: Viết `src/lib/asr-run.ts`**

```ts
import "server-only";
import { DomainError } from "@/lib/domain-error";
import { transcribeObject } from "@/lib/asr";
import { prisma } from "@/lib/prisma";

/**
 * Chạy một lần ASR rồi hạ cánh kết quả vào DB. **Không bao giờ ném** — người gọi
 * là `void runTranscription(id)` sau khi route đã trả 202, và một promise bị từ
 * chối ở đó thành unhandled rejection giết cả tiến trình Node.
 *
 * Ghi đè `durationSec` bằng số của model: giá trị đang có do CLIENT khai
 * (`probeAudioDuration`) nên chỉ là gợi ý, còn `transcription_info.duration` là
 * số đo thật và cũng chính là thứ Cloudflare tính tiền.
 */
export async function runTranscription(assetId: string): Promise<void> {
  try {
    const asset = await prisma.mediaAsset.findUnique({
      where: { id: assetId },
      select: { id: true, providerKey: true },
    });
    if (!asset?.providerKey) return;

    await prisma.mediaAsset.update({
      where: { id: assetId },
      data: { transcriptStatus: "RUNNING" },
    });

    const out = await transcribeObject(asset.providerKey);
    await prisma.mediaAsset.update({
      where: { id: assetId },
      data: {
        transcript: out.text || null,
        transcriptVtt: out.vtt,
        transcriptSource: "asr",
        transcriptStatus: "DONE",
        transcriptError: null,
        ...(out.durationSec > 0 ? { durationSec: out.durationSec } : {}),
      },
    });
  } catch (error) {
    const code = error instanceof DomainError ? error.message : "ASR_UNKNOWN";
    // Ghi KHOÁ i18n, không ghi câu tiếng Anh của thư viện (D-317).
    await prisma.mediaAsset
      .update({
        where: { id: assetId },
        data: { transcriptStatus: "FAILED", transcriptError: code },
      })
      .catch(() => {
        /* row đã biến mất giữa chừng — không còn chỗ nào để ghi lỗi */
      });
  }
}
```

- [ ] **Step 3: Test route (đủ 4 vai + mọi cổng chặn)**

```ts
it("403s a student", async () => {});
it("404s a teacher on no team", async () => {});
it("202s for the course owner", async () => {});
it("202s for an accepted co-teacher", async () => {});
it("202s for an admin", async () => {});
it("400s a non-AUDIO asset", async () => {});
it("409s while a run is already PENDING", async () => {});
it("409s while a run is already RUNNING", async () => {});
it("409s when a transcript exists and ?overwrite=1 is absent", async () => {});
it("proceeds when a transcript exists and ?overwrite=1 is present", async () => {});
it("413s when durationSec exceeds ASR_MAX_SECONDS", async () => {});
it("429s when the daily budget is exhausted", async () => {});
it("stamps PENDING + transcriptRequestedAt before returning", async () => {});
```

- [ ] **Step 4: Viết route**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { ASR_MAX_SECONDS, assertDailyBudget } from "@/lib/asr";
import { runTranscription } from "@/lib/asr-run";
import { canManageAsset } from "@/lib/media-assets";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/media/assets/[id]/transcribe — xin một lần chạy ASR (D-394).
//
// Trả 202 rồi chạy tiếp bằng promise trong cùng tiến trình. KHÔNG chạy đồng bộ:
// tệp 60 phút mất 124 giây (đo 2026-08-19) trong khi biên Cloudflare cắt phản hồi
// gốc ở khoảng 100 giây, mà app đi qua Cloudflare Tunnel.
//
// Miễn phí mọi gói (D-394) — CỐ Ý không có `requireFeature`/`getLimit` ở đây.
// Thứ chặn lạm dụng là hai trần theo NGÀY trong `assertDailyBudget`.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: {
        id: true, kind: true, url: true, providerKey: true, ownerId: true, courseId: true,
        durationSec: true, transcript: true, transcriptStatus: true, deletedAt: true,
      },
    });
    if (!asset || !(await canManageAsset(user, asset))) return jsonError(404, "Asset not found");
    if (asset.kind !== "AUDIO") return jsonError(400, "errors.asr.audioOnly");
    if (asset.deletedAt) return jsonError(409, "ASSET_TRASHED");
    if (!asset.providerKey) return jsonError(409, "errors.asr.noBits");
    if (asset.transcriptStatus === "PENDING" || asset.transcriptStatus === "RUNNING") {
      return jsonError(409, "ASR_ALREADY_RUNNING");
    }

    // Ghi đè công sức gõ tay của giáo viên phải là hành động CÓ Ý, không phải hệ
    // quả phụ của một cú bấm nhầm.
    const overwrite = req.nextUrl.searchParams.get("overwrite") === "1";
    if (asset.transcript && asset.transcript.trim() && !overwrite) {
      return jsonError(409, "ASR_TRANSCRIPT_EXISTS");
    }

    // `durationSec` có thể null (tệp cũ) — khi đó không chặn được theo độ dài và
    // trần byte trong `transcribeObject` là hàng rào duy nhất. Nói ra chứ không giấu.
    if (asset.durationSec && asset.durationSec > ASR_MAX_SECONDS) {
      return jsonError(413, "ASR_FILE_TOO_LONG");
    }
    await assertDailyBudget(asset.ownerId, asset.durationSec ?? 0, new Date());

    await prisma.mediaAsset.update({
      where: { id },
      data: {
        transcriptStatus: "PENDING",
        transcriptError: null,
        transcriptRequestedAt: new Date(),
      },
    });

    // Fire-and-forget: `runTranscription` được viết để KHÔNG BAO GIỜ ném, nên chỗ
    // này không thể sinh unhandled rejection. Nếu tiến trình chết giữa chừng (một
    // lần deploy là đủ), cron `asr-sweep` nhặt lại job kẹt.
    void runTranscription(id);

    return jsonOk({ status: "PENDING" }, 202);
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/transcribe");
  }
}
```

*(Kiểm chữ ký `jsonOk` trong `src/lib/api-helpers.ts` trước khi truyền tham số thứ hai; nếu nó
không nhận status thì dùng `NextResponse.json` hoặc bỏ 202 xuống 200 và ghi lý do.)*

- [ ] **Step 5: Chạy cả hai file test → PASS. Commit**

```bash
git add src/lib/asr-run.ts src/lib/asr-run.test.ts "src/app/api/media/assets/[id]/transcribe"
git commit -m "feat(asr): route xin transcript tra 202 roi chay nen"
```

---

### Task 9: Cron nhặt job kẹt

**Files:**

- Create: `src/app/api/cron/asr-sweep/route.ts`
- Create: `src/app/api/cron/asr-sweep/route.test.ts`
- Modify: `deploy/crontab.oracle`

- [ ] **Step 1: Test**

```ts
it("401s without the CRON_SECRET bearer", async () => {});
it("401s when CRON_SECRET is unset (never leave a cron endpoint open)", async () => {});
it("re-runs a job stuck in RUNNING past the deadline", async () => {});
it("re-runs a job stuck in PENDING past the deadline", async () => {});
it("leaves a young job alone", async () => {});
it("caps how many jobs one sweep restarts", async () => {});
```

- [ ] **Step 2: Viết route** (theo đúng khuôn xác thực của `src/app/api/cron/media-purge/route.ts`)

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { runTranscription } from "@/lib/asr-run";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Một job coi là KẸT sau 15 phút. Tệp dài nhất được phép là 60 phút và mất ~124
 * giây ở phía Cloudflare (đo 2026-08-19), nên 15 phút là biên rất rộng: nó chỉ
 * bắt job mà TIẾN TRÌNH đã chết giữa chừng, không bắt job đang chạy chậm.
 */
const STUCK_AFTER_MS = 15 * 60 * 1000;
/** Một lượt quét không được tự biến thành cơn bão gọi Cloudflare. */
const MAX_PER_SWEEP = 3;

export async function GET(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    const auth = req.headers.get("authorization");
    if (!secret || auth !== `Bearer ${secret}`) return jsonError(401, "Unauthorized");

    const stuck = await prisma.mediaAsset.findMany({
      where: {
        transcriptStatus: { in: ["PENDING", "RUNNING"] },
        transcriptRequestedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
        deletedAt: null,
      },
      select: { id: true },
      take: MAX_PER_SWEEP,
    });

    // Tuần tự, không song song: mỗi job nạp cả tệp vào bộ nhớ (tới 100 MB, base64
    // thêm 1,33 lần). Ba job song song là ~700 MB đỉnh trên một máy 12 GB không swap.
    for (const row of stuck) await runTranscription(row.id);

    return jsonOk({ restarted: stuck.length });
  } catch (error) {
    return handleApiError(error, "GET /api/cron/asr-sweep");
  }
}
```

- [ ] **Step 3: Thêm dòng cron**

`deploy/crontab.oracle`:

```
*/10 * * * * /home/ubuntu/littlehouse/deploy/run-cron.sh asr-sweep >> /home/ubuntu/cron.log 2>&1
```

**Dòng này chỉ có tác dụng sau khi chạy `crontab deploy/crontab.oracle` TRÊN MÁY.** Sửa tệp trong
repo thôi thì host không biết. Ghi vào phần bàn giao cuối phiên.

- [ ] **Step 4: Chạy test → PASS. Commit**

```bash
git add src/app/api/cron/asr-sweep deploy/crontab.oracle
git commit -m "feat(asr): cron nhat job transcript ket"
```

---

### Task 10: Nút trong MediaManager + i18n

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx` (kiểu `AssetRow`, `openDrawer`, khối AUDIO ~1020)
- Modify: `src/app/api/media/assets/[id]/route.ts` (`DETAIL_SELECT` + bốn cột trạng thái, **không**
  thêm `transcriptVtt`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/teach/multimedia/MediaManager.test.tsx`

- [ ] **Step 1: Mở bốn cột trạng thái ở endpoint chi tiết**

Thêm vào `DETAIL_SELECT`: `transcriptStatus: true, transcriptError: true, transcriptRequestedAt: true`.
**Không** thêm `transcriptVtt` — nó tới 366 KB và giao diện không đọc nó.

- [ ] **Step 2: Khoá i18n (cả `vi` và `en`), đặt cạnh `teach.media.transcript`**

```ts
// vi
      asrButton: "Tạo transcript tự động",
      asrRunning: "Đang tạo transcript…",
      asrDone: "Đã tạo xong. Hãy đọc lại và sửa nếu cần.",
      asrLanguageNote: "Ngôn ngữ nhận diện: {lang}",
      asrOverwriteTitle: "Ghi đè transcript đang có?",
      asrOverwriteBody:
        "File này đã có transcript. Tạo tự động sẽ thay thế toàn bộ nội dung đang có.",
      asrFailed: "Không tạo được transcript.",
```

```ts
// en
      asrButton: "Generate transcript",
      asrRunning: "Generating transcript…",
      asrDone: "Done. Read it through and correct anything that is wrong.",
      asrLanguageNote: "Detected language: {lang}",
      asrOverwriteTitle: "Overwrite the existing transcript?",
      asrOverwriteBody:
        "This file already has a transcript. Generating one replaces everything in it.",
      asrFailed: "The transcript could not be generated.",
```

Khoá lỗi trong nhánh `errors.asr.*` (cả hai ngôn ngữ): `audioOnly`, `noBits`, `ASR_UPSTREAM`,
`ASR_OBJECT_MISSING`, `ASR_FILE_TOO_LARGE`, `ASR_FILE_TOO_LONG`, `ASR_DAILY_LIMIT`,
`ASR_OWNER_LIMIT`, `ASR_ALREADY_RUNNING`, `ASR_NOT_CONFIGURED`, `ASR_UNKNOWN`.

- [ ] **Step 3: Giao diện**

Trong khối `selected.kind === "AUDIO"`, **trên** ô transcript: một `ModernButton` gọi
`POST /api/media/assets/{id}/transcribe`, một `ModernAlert severity="error"` khi
`transcriptStatus === "FAILED"` (tầng 2 — lỗi nghiệp vụ, **không** dùng toast), và polling
`GET /api/media/assets/{id}` mỗi 5 giây khi trạng thái là `PENDING`/`RUNNING`.

Ba điều bắt buộc, mỗi điều vá đúng một bẫy đã ghi trong memory:

1. Dừng polling khi drawer đóng hoặc component unmount (cờ `cancelled` trong `useEffect`).
2. Cờ bận **riêng cho nút này**, không dùng chung `busy`/`savingMeta` — nếu không, một cú bấm làm
   quay cả hai nút.
3. Sau khi `DONE`, nạp lại `editTranscript` từ phản hồi chi tiết, nếu không giáo viên lưu đè bằng
   nội dung cũ đang nằm trong ô.

- [ ] **Step 4: Test (project `dom`)**

```ts
it("shows the generate button only for AUDIO", async () => {});
it("posts to the transcribe route and shows the running state", async () => {});
it("asks for confirmation when a transcript already exists, then retries with ?overwrite=1", async () => {});
it("renders a form-level alert (not a toast) when the server returns a business error", async () => {});
it("stops polling when the drawer closes", async () => {});
it("refills the transcript box from the server once the run is DONE", async () => {});
```

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx \
  "src/app/api/media/assets/[id]/route.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(asr): nut tao transcript tu dong trong thu vien da phuong tien"
```

---

### Task 11: Cổng xanh + bàn giao

- [ ] **Step 1: Cổng đầy đủ**

Run, theo đúng thứ tự này:

```bash
npm run lint
npm run typecheck
npm run test:i18n
npx vitest run
npm run build
```

Expected: cả năm xanh. `test:i18n` phải xanh — thiếu khoá `en` là lỗi chặn.

- [ ] **Step 2: Tự phản biện QA**

Đọc lại toàn bộ diff bằng con mắt đi tìm lỗi. Bắt buộc soi: hành vi **ẩn**, **edge case** (tệp 0
giây, `durationSec` null, bấm hai lần, đóng drawer giữa chừng, R2 mất object), và **đủ 4 vai**.
Viết ra rủi ro đã thấy **kể cả khi không sửa**.

- [ ] **Step 3: Ghi Decision Log**

Thêm entry `D-395` vào cuối `DECISIONS[]` trong `docs/changelogs.html`: hình dạng cuối, thứ CỐ Ý
không làm, số đo, và bẫy cho phiên sau. Kiểm bằng cách `eval` lại mảng để chắc chắn còn parse được.

- [ ] **Step 4: Cập nhật memory**

`asr-auto-transcript-epic.md`: trạng thái thi hành, mọi lệch so với plan này và lý do.

- [ ] **Step 5: Nói rõ việc owner còn phải làm bằng tay**

1. `crontab deploy/crontab.oracle` **trên máy Oracle** — không có bước này thì cron `asr-sweep`
   không tồn tại.
2. `npm run db:migrate:deploy` trên môi trường production.
3. `npm run db:backfill:audio-ready` để gỡ 3 tệp đang kẹt.
4. Thu hẹp quyền `CLOUDFLARE_ASR_TOKEN` xuống **chỉ Workers AI** (đang thừa Scripts/Queues/KV).

---

## Self-Review

**Spec coverage.** §5 mô hình dữ liệu → Task 4. §6.1 durationSec → Task 3. §6.2 co-teacher →
Task 1. §6.3 replace → Task 2. §7 bề mặt UI → Task 10. §8 hai trần → Task 7. §9 hợp đồng ASR →
Task 7. §4 chạy nền hai lớp → Task 8 + Task 9. §3 dựng VTT → Task 6. Không còn mục nào của spec
thiếu task.

**Placeholder scan.** Task 7 Step 1, Task 8 Step 1/Step 3, Task 9 Step 1 và Task 10 Step 4 liệt kê
tiêu đề test kèm thân rỗng — đó là **danh sách nhánh phải phủ**, và thân test được viết khi thi hành
theo đúng khuôn mock đã trích trong Task 1 (file `route.test.ts` hiện có). Mọi bước code sản phẩm
đều có mã đầy đủ, không có "TBD".

**Type consistency.** `canManageAsset` (Task 1) nhận đúng `{ ownerId, courseId }` ở Task 3, 8.
`AsrSegment` (Task 6) là kiểu mà `transcribeObject` (Task 7) truyền vào `buildVtt`.
`runTranscription(assetId: string)` (Task 8) là chữ ký mà Task 9 gọi. `TranscriptStatus` khai ở
Task 7 và dùng ở Task 8/9/10.

**Điểm yếu đã biết của chính plan này, không giấu:**

- Phép đếm hạn mức là xấp xỉ (Task 7 đã ghi rõ trong comment lẫn spec §8).
- Việc "promise sống tiếp sau khi route trả 202" là hành vi của Node, **chưa đo trong Next 16 ở
  repo này**. Task 8 dựa vào nó, và Task 9 tồn tại chính vì nó có thể sai. Khi thi hành Task 8 phải
  **đo thật một lần** rồi ghi kết quả vào Decision Log.
- Trần 100 MB chọn theo bộ nhớ máy, không theo giới hạn Cloudflare (đo được là 200 MB vẫn chạy).
