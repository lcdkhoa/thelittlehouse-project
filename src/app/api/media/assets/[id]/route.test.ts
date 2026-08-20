import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// `AuthError` is part of the mock because handleApiError does an `instanceof`
// against it on EVERY error path — without it, a validation (Zod) rejection blows
// up inside the error handler instead of returning 400.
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
  return { AuthError, requireAuth: vi.fn(), isCourseTeacher: vi.fn() };
});
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn(),
  findUsage: vi.fn().mockResolvedValue({ refs: [], hiddenCount: 0 }),
}));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));
vi.mock("@/lib/media-trash", () => ({ purgeAsset: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("cloudinary", () => ({
  v2: { config: vi.fn(), uploader: { destroy: vi.fn() } },
}));

import { GET, PATCH, DELETE } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { countUsage, findUsage } from "@/lib/media-usage";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";
import { logAdminAction } from "@/lib/admin-audit";
import { purgeAsset } from "@/lib/media-trash";

const mockedAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedCount = vi.mocked(countUsage);
const mockedFind = vi.mocked(findUsage);
const mockedDeleteObject = vi.mocked(deleteObject);
const mockedPurgeAsset = vi.mocked(purgeAsset);
const params = { params: Promise.resolve({ id: "m1" }) };

function makeReq(body?: unknown, url = "http://x/api/media/assets/m1"): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: new URL(url),
    url,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", email: "t@x.com" } as never);
  // Mặc định KHÔNG thuộc đội dạy, để mọi test cũ giữ nguyên hành vi chủ-sở-hữu.
  mockedIsCourseTeacher.mockResolvedValue(false);
  mockedFind.mockResolvedValue({ refs: [], hiddenCount: 0 });
  mockedPurgeAsset.mockResolvedValue({ refs: [], hiddenCount: 0 } as never);
});

describe("GET /api/media/assets/[id]", () => {
  it("returns the asset detail + usage for the owner", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
    mockedFind.mockResolvedValue({
      refs: [{ kind: "lesson", lessonId: "l1", lessonTitle: "L1", label: "L1" }],
      hiddenCount: 0,
    });
    const res = await GET(makeReq(), params);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.usage).toHaveLength(1);
  });

  it("refuses another teacher's asset with 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/media/assets/[id]", () => {
  it("edits name/description on the teacher's own asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "u1" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "New",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "m1" },
        data: expect.objectContaining({ name: "New" }),
      }),
    );
  });

  it("refuses another teacher's asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/media/assets/[id]", () => {
  it("blocks a teacher with 409 when the asset is in use", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", { count: 2, complete: true }]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  // Hợp đồng đổi 2026-08-08 (spec thùng rác): DELETE mặc định là BỎ VÀO THÙNG RÁC,
  // không xoá bits. Chỉ `?permanent=1` trên row đã ở thùng rác mới xoá thật.
  it("mặc định chỉ bỏ vào thùng rác, KHÔNG gọi provider cleanup", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
      deletedAt: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", { count: 0, complete: true }]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { trashed: true } });
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { deletedAt: expect.any(Date), deletedById: "u1", purgeWarnedAt: null },
    });
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
    expect(deleteBunnyVideo).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("bỏ vào thùng rác lần hai ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "IMAGE",
      bunnyVideoId: null,
      url: "https://cdn/pic.png",
      provider: "CLOUDINARY",
      providerKey: "folder/pic",
      deletedAt: new Date("2026-08-06"),
    });
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("?permanent=1 trên row CHƯA ở thùng rác ⇒ 409, không cho xoá vĩnh viễn một cú", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "IMAGE",
      bunnyVideoId: null,
      url: "https://cdn/pic.png",
      provider: "CLOUDINARY",
      providerKey: "folder/pic",
      deletedAt: null,
    });
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(
      makeReq(undefined, "http://x/api/media/assets/m1?permanent=1"),
      params,
    );
    expect(res.status).toBe(409);
    expect(mockedPurgeAsset).not.toHaveBeenCalled();
  });

  it("?permanent=1 trên row ĐÃ ở thùng rác ⇒ purge thật", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Clip",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
      deletedAt: new Date("2026-08-01"),
    });
    mockedCount.mockResolvedValue(new Map());
    const res = await DELETE(
      makeReq(undefined, "http://x/api/media/assets/m1?permanent=1"),
      params,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { deleted: true } });
    expect(mockedPurgeAsset).toHaveBeenCalledWith(
      { id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null, providerKey: null },
      { userId: "u1", isAdmin: false },
    );
  });

  it("purge một row còn ref ⇒ ghi audit để có dấu vết cái lỗ vừa tạo ra", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Clip",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
      deletedAt: new Date("2026-08-01"),
    });
    mockedCount.mockResolvedValue(new Map());
    mockedPurgeAsset.mockResolvedValue({ refs: [{ kind: "lesson", label: "Bài 3" }] } as never);
    const res = await DELETE(
      makeReq(undefined, "http://x/api/media/assets/m1?permanent=1"),
      params,
    );
    expect(res.status).toBe(200);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.delete" }),
    );
  });

  it("admin ?force=1 vượt được 409 nhưng vẫn CHỈ vào thùng rác, không xoá ref", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Track",
      ownerId: "u1",
      kind: "AUDIO",
      bunnyVideoId: null,
      url: "https://r2/audio.mp3",
      provider: "R2",
      providerKey: "audio/audio.mp3",
      deletedAt: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", { count: 3, complete: true }]]));

    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
    // Bits còn nguyên nên KHÔNG được null-out ref: bài học vẫn trỏ vào file, và
    // khôi phục phải trả lại đúng trạng thái trước đó.
    expect(prismaMock.lesson.updateMany).not.toHaveBeenCalled();
    expect(mockedDeleteObject).not.toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.trash" }),
    );
  });

  it("teacher không force ⇒ 409 khi đang dùng, chặn ngay ở bước bỏ vào thùng rác", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "AUDIO",
      bunnyVideoId: null,
      url: "https://r2/a.mp3",
      provider: "R2",
      providerKey: "audio/a.mp3",
      deletedAt: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: true }]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("refuses another teacher's asset with 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "other",
      kind: "VIDEO",
    });
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
  });
});

describe("role gate on GET/PATCH", () => {
  it("GET returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("PATCH returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(403);
  });

  it("GET returns 404 when the asset does not exist at all", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

// D-251 + D-213: who may edit an asset transcript is a per-ROLE decision, so the
// student / other-teacher / owner branches are all covered.
describe("PATCH /api/media/assets/[id] — transcript (D-251)", () => {
  function seedOwnAsset() {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "u1" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
  }

  function updateData() {
    return (prismaMock.mediaAsset.update.mock.calls[0]?.[0] as { data: Record<string, unknown> })
      .data;
  }

  it("saves a transcript and stamps the source as manual", async () => {
    seedOwnAsset();

    const res = await PATCH(makeReq({ transcript: "Woman: Good morning." }), params);

    expect(res.status).toBe(200);
    expect(updateData()).toMatchObject({
      transcript: "Woman: Good morning.",
      transcriptSource: "manual",
    });
  });

  it("clears the transcript and its source on null", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ transcript: null }), params);

    expect(updateData()).toMatchObject({ transcript: null, transcriptSource: null });
  });

  it("treats a whitespace-only transcript as a clear, not as text", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ transcript: "   " }), params);

    expect(updateData()).toMatchObject({ transcript: null, transcriptSource: null });
  });

  it("leaves the transcript untouched by a name-only patch", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ name: "Clip" }), params);

    expect("transcript" in updateData()).toBe(false);
  });

  it("rejects a transcript past the ceiling", async () => {
    seedOwnAsset();

    const res = await PATCH(makeReq({ transcript: "x".repeat(20001) }), params);

    expect(res.status).toBe(400);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "u1", role: "student", email: "s@x.com" } as never);

    const res = await PATCH(makeReq({ transcript: "x" }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("404s a teacher editing another teacher's asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });

    const res = await PATCH(makeReq({ transcript: "x" }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("lets an admin edit any asset's transcript (admin bypasses ownership, D-196)", async () => {
    mockedAuth.mockResolvedValue({ id: "u-admin", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });

    const res = await PATCH(makeReq({ transcript: "Woman: Good morning." }), params);

    expect(res.status).toBe(200);
    expect(updateData()).toMatchObject({ transcriptSource: "manual" });
  });
});

// ─── Pha B: ảnh đang dùng KHÔNG vào được thùng rác ──────────────────────────────
// Trước pha B, ảnh luôn "không xác định" nên nhánh 409 chưa bao giờ chạm ảnh:
// một ảnh đang làm ảnh bìa vẫn bị bỏ vào thùng rác (và vẫn hiển thị vì bits còn).
// Đó là khoảng hở đã biết của pha A, đóng ở đây.
describe("DELETE — chặn ảnh đang dùng (pha B)", () => {
  const IMAGE = {
    id: "m1",
    ownerId: "u1",
    kind: "IMAGE",
    bunnyVideoId: null,
    url: "https://cdn/pic.png",
    provider: "CLOUDINARY",
    providerKey: "folder/pic",
    name: "Ảnh bìa",
    deletedAt: null,
    createdAt: new Date("2026-08-01"),
    updatedAt: new Date("2026-08-01"),
  };

  it("owner: ảnh đang làm ảnh bìa ⇒ 409 IN_USE kèm nơi xem được và số nơi bị ẩn", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 4, complete: false }]]));
    mockedFind.mockResolvedValue({
      refs: [{ kind: "course", courseId: "c1", label: "Khoá 1" }],
      hiddenCount: 3,
    });

    const res = await DELETE(makeReq(), params);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe("IN_USE");
    // Phần phụ của envelope lỗi nằm dưới `details` (api-helpers.ts:25).
    expect(json.details).toMatchObject({ usedCount: 4, usageHidden: 3 });
    expect(json.details.usage).toHaveLength(1);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("owner: ảnh không nơi nào dùng vẫn vào được thùng rác", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 0, complete: false }]]));

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
  });

  it("admin: ?force=1 vượt đúng cái 409 đó và ghi audit", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: false }]]));

    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.trash" }),
    );
  });

  it("teacher khác owner ⇒ 404 (không lộ tồn tại)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...IMAGE, ownerId: "other" });
    expect((await DELETE(makeReq(), params)).status).toBe(404);
  });

  it("student ⇒ 403", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    expect((await DELETE(makeReq(), params)).status).toBe(403);
  });

  // ── Pha C: ảnh nhúng trong THÂN BÀI cũng chặn được ────────────────────────
  // Việc `countUsage` đếm được ref thân bài đã có test riêng trên dữ liệu thật
  // (`media-usage.test.ts` — "ảnh CHỈ nằm trong thân bài … ⇒ count > 0"). Ở đây
  // `countUsage` bị mock, nên phần chốt là: route dùng ĐÚNG phạm vi cầu chì, và
  // một ảnh chỉ-trong-thân-bài đi qua đúng ma trận vai như ảnh bìa của pha B.
  it("cầu chì tính theo CHỦ SỞ HỮU của asset, không theo người đang bấm", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...IMAGE, ownerId: "u-teacher" });
    mockedCount.mockResolvedValue(new Map([["m1", { count: 0, complete: true }]]));

    await DELETE(makeReq(), params);

    expect(mockedCount).toHaveBeenCalledWith(expect.anything(), { ownerId: "u-teacher" });
  });

  it("owner: ảnh chỉ nhúng trong thân bài ⇒ 409 IN_USE (pha B chưa chặn được ca này)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: true }]]));
    mockedFind.mockResolvedValue({
      refs: [{ kind: "lesson", lessonId: "l1", label: "Bài 1" }],
      hiddenCount: 0,
    });

    const res = await DELETE(makeReq(), params);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe("IN_USE");
    expect(json.details.usedCount).toBe(1);
    expect(json.details.usage).toEqual([{ kind: "lesson", lessonId: "l1", label: "Bài 1" }]);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("admin ?force=1: vượt được 409 của ảnh trong thân bài, vẫn chỉ vào thùng rác", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: true }]]));

    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);

    expect(res.status).toBe(200);
    // Bits còn nguyên: vượt rào chỉ là bỏ qua 409, vẫn có 7 ngày hoàn tác.
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { deletedAt: expect.any(Date), deletedById: "adm", purgeWarnedAt: null },
    });
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it("GET truyền viewer của chính người gọi, không phải viewer hệ thống", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedFind.mockResolvedValue({ refs: [], hiddenCount: 5 });

    const res = await GET(makeReq(), params);
    const json = await res.json();

    expect(mockedFind).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), {
      userId: "u1",
      isAdmin: false,
    });
    expect(json.data.usageHidden).toBe(5);
  });

  it("admin gọi GET ⇒ viewer isAdmin=true (thấy hết)", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...IMAGE, ownerId: "other" });

    await GET(makeReq(), params);

    expect(mockedFind).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), {
      userId: "adm",
      isAdmin: true,
    });
  });
});

// D-394 / tiền lệ D-199. `createMediaAsset` gán `ownerId` = CHỦ KHOÁ cho một upload
// thuộc khoá (`src/lib/media-assets.ts` → `resolveOwnerId`), nên phép so
// `ownerId === user.id` một mình khoá trợ giảng ra khỏi chính tệp họ vừa tải lên.
describe("quyền theo ĐỘI dạy (co-teacher)", () => {
  const AUDIO_IN_COURSE = {
    id: "m1",
    ownerId: "owner1",
    courseId: "c1",
    kind: "AUDIO",
    bunnyVideoId: null,
    url: "https://r2/a.mp3",
    name: "A",
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-02"),
  };

  beforeEach(() => {
    mockedAuth.mockResolvedValue({ id: "co1", role: "teacher", email: "co@x.com" } as never);
  });

  it("GET: trợ giảng ACCEPTED đọc được tệp của chủ khoá", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO_IN_COURSE as never);
    mockedIsCourseTeacher.mockResolvedValue(true);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("GET: giáo viên không thuộc đội nào vẫn 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(AUDIO_IN_COURSE as never);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
  });

  it("GET: tệp không thuộc khoá nào thì không có đội để hỏi ⇒ 404, và không hỏi", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...AUDIO_IN_COURSE,
      courseId: null,
    } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("PATCH: trợ giảng sửa được transcript", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ownerId: "owner1",
      courseId: "c1",
    } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "A",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    } as never);

    const res = await PATCH(makeReq({ transcript: "xin chao" }), params);

    expect(res.status).toBe(200);
  });

  it("DELETE: trợ giảng bỏ được tệp chưa dùng vào thùng rác", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      ...AUDIO_IN_COURSE,
      providerKey: "a.mp3",
      deletedAt: null,
    } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 0, complete: true }]]) as never);
    prismaMock.mediaAsset.update.mockResolvedValue({} as never);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
  });
});
