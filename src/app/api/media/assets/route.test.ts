import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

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
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn().mockResolvedValue(new Map([["m1", { count: 3, complete: true }]])),
  usedMediaKeys: vi.fn().mockResolvedValue({ videoIds: [], audioUrls: [], imageUrls: [] }),
  // Cầu chì của pha C. Mặc định ĐÃ ĐÓNG (đã index hết) để các test lọc "chưa
  // dùng" nói về chính bộ lọc; test nào muốn cầu chì mở thì tự ghi đè.
  bodyIndexComplete: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/media-storage", () => ({ usedBytesForOwner: vi.fn() }));
vi.mock("@/lib/media-trash", () => ({
  trashedBytesForOwner: vi.fn(),
  // Phép tính ngày đã có unit test riêng ở media-trash.test.ts; ở đây chỉ cần chốt
  // rằng SERVER tính và payload mang theo giá trị đó.
  daysLeftBeforePurge: vi.fn(() => 3),
}));
vi.mock("@/utils/bunny-stream", () => ({
  bunnySignedThumbUrl: (id: string) => `thumb:${id}`,
  bunnyHlsUrl: (id: string) => `hls:${id}`,
}));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { usedBytesForOwner } from "@/lib/media-storage";
import { trashedBytesForOwner } from "@/lib/media-trash";
import { bodyIndexComplete, countUsage, usedMediaKeys } from "@/lib/media-usage";

const mockedAuth = vi.mocked(requireAuth);
const mockedUsedKeys = vi.mocked(usedMediaKeys);
const mockedIndexComplete = vi.mocked(bodyIndexComplete);

function makeReq(url = "http://x/api/media/assets"): NextRequest {
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1024 } });
  prismaMock.mediaAsset.count.mockResolvedValue(1);
  vi.mocked(usedBytesForOwner).mockResolvedValue(1024);
  vi.mocked(trashedBytesForOwner).mockResolvedValue(0);
});

describe("GET /api/media/assets", () => {
  it("scopes a teacher to their own assets and attaches usage counts", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      {
        id: "m1",
        kind: "VIDEO",
        bunnyVideoId: "g",
        url: null,
        name: "Clip",
        sizeBytes: 1024,
        provider: "BUNNY",
        status: "READY",
        description: null,
        durationSec: 10,
        width: null,
        height: null,
        ownerId: "u1",
        courseId: null,
        updatedAt: new Date("2026-07-16"),
        createdAt: new Date("2026-07-16"),
      },
    ]);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: "u1" }) }),
    );
    expect(json.data.assets[0].usedCount).toBe(3);
    expect(json.data.assets[0].thumbnailUrl).toBe("thumb:g");
    expect(json.data.usedBytes).toBe(1024);
    expect(json.data.trashedCount).toBe(1);
  });

  it("lets an admin see every asset (no owner filter)", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBeUndefined();
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("builds the where clause from kind/courseId/status/q query params", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?kind=IMAGE&courseId=c1&status=READY&q=%20Foo%20"));

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where).toEqual(
      expect.objectContaining({
        ownerId: "u1",
        kind: { in: ["IMAGE"] },
        courseId: { in: ["c1"] },
        status: "READY",
        OR: [
          { name: { contains: "Foo", mode: "insensitive" } },
          { description: { contains: "Foo", mode: "insensitive" } },
        ],
      }),
    );
  });

  it("accepts kind and courseId as CSV (and repeated keys)", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?kind=VIDEO,AUDIO&courseId=c1,c2&courseId=c3"));

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where.kind).toEqual({ in: ["VIDEO", "AUDIO"] });
    expect(arg.where.courseId).toEqual({ in: ["c1", "c2", "c3"] });
  });

  it("facet KHÔNG co lại sau khi đã lọc — nếu co thì không bỏ chọn lại được", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?courseId=c1"));

    const facetCall = prismaMock.mediaAsset.findMany.mock.calls.find(
      (c) => c[0]?.distinct !== undefined || c[0]?.select?.course !== undefined,
    );
    expect(facetCall).toBeDefined();
    expect(facetCall?.[0]?.where?.courseId).toBeUndefined();
  });

  it("giáo viên chỉ thấy facet từ tài sản của mình", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    for (const call of prismaMock.mediaAsset.findMany.mock.calls) {
      expect(call[0].where.ownerId).toBe("u1");
    }
  });

  it("admin thấy facet của tất cả", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    for (const call of prismaMock.mediaAsset.findMany.mock.calls) {
      expect(call[0].where.ownerId).toBeUndefined();
    }
  });

  it("lọc theo khoảng ngày tải lên vào where.createdAt", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(
      makeReq(
        "http://x/api/media/assets?from=2026-07-01T00:00:00.000Z&to=2026-07-31T23:59:59.999Z",
      ),
    );

    expect(prismaMock.mediaAsset.count.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date("2026-07-01T00:00:00.000Z"),
      lte: new Date("2026-07-31T23:59:59.999Z"),
    });
  });

  // §6.2 — giá trị lạ bị LỌC BỎ, không throw. `new Date("nonsense")` là Invalid
  // Date và Prisma ném PrismaClientValidationError ngay ở client ⇒ handleApiError
  // biến thành 500 generic. Một link cũ/gõ tay không được làm sập danh sách.
  it("from không hợp lệ bị bỏ qua, không thành 500", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?from=nonsense"));

    expect(res.status).toBe(200);
    expect("createdAt" in prismaMock.mediaAsset.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("to không hợp lệ bị bỏ qua nhưng from hợp lệ vẫn giữ", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(
      makeReq("http://x/api/media/assets?from=2026-07-01T00:00:00.000Z&to=khong-phai-ngay"),
    );

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date("2026-07-01T00:00:00.000Z"),
    });
  });

  it("chỉ có to hợp lệ → chỉ sinh lte", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?to=2026-07-31T23:59:59.999Z"));

    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].where.createdAt).toEqual({
      lte: new Date("2026-07-31T23:59:59.999Z"),
    });
  });

  it("trả facets.courses từ distinct trên scope", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { courseId: "c1", course: { id: "c1", title: "Toán 10" } },
      { courseId: null, course: null },
    ]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(json.data.facets.courses).toEqual([{ id: "c1", title: "Toán 10" }]);
  });

  it("derives url/thumbnail/usedCount per asset kind and bunny linkage", async () => {
    const base = {
      name: "n",
      provider: "BUNNY",
      status: "READY",
      description: null,
      sizeBytes: 1,
      durationSec: null,
      width: null,
      height: null,
      ownerId: "u1",
      courseId: null,
      updatedAt: new Date("2026-07-16"),
      createdAt: new Date("2026-07-16"),
    };
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { ...base, id: "m1", kind: "VIDEO", bunnyVideoId: "g1", url: null },
      { ...base, id: "m2", kind: "VIDEO", bunnyVideoId: null, url: "raw-video-url" },
      { ...base, id: "m3", kind: "IMAGE", bunnyVideoId: null, url: "img-url" },
    ]);

    const res = await GET(makeReq());
    const json = await res.json();
    const [a1, a2, a3] = json.data.assets;

    expect(a1).toMatchObject({ url: "hls:g1", thumbnailUrl: "thumb:g1", usedCount: 3 });
    expect(a2).toMatchObject({ url: "raw-video-url", thumbnailUrl: null, usedCount: 0 });
    expect(a3).toMatchObject({ url: "img-url", thumbnailUrl: null, usedCount: 0 });
  });

  it("trả số thật cho ảnh kèm cờ usageComplete=false (thân bài chưa index)", async () => {
    const base = {
      name: "n",
      provider: "CLOUDINARY",
      status: "READY",
      description: null,
      sizeBytes: 1,
      durationSec: null,
      width: null,
      height: null,
      ownerId: "u1",
      courseId: null,
      updatedAt: new Date("2026-07-16"),
      createdAt: new Date("2026-07-16"),
    };
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { ...base, id: "m1", kind: "VIDEO", bunnyVideoId: "g1", url: null },
      { ...base, id: "a3", kind: "IMAGE", bunnyVideoId: null, url: "img-url" },
    ]);
    vi.mocked(countUsage).mockResolvedValue(
      new Map([
        ["m1", { count: 3, complete: true }],
        ["a3", { count: 2, complete: false }],
      ]),
    );

    const res = await GET(makeReq());
    const { assets } = (await res.json()).data;

    // Trước pha B chỗ này là `usedCount: null` ⇒ UI luôn nói "Không xác định".
    expect(assets.find((a: { id: string }) => a.id === "a3")).toMatchObject({
      usedCount: 2,
      usageComplete: false,
    });
    expect(assets.find((a: { id: string }) => a.id === "m1")).toMatchObject({
      usedCount: 3,
      usageComplete: true,
    });
  });

  describe("unusedOnly", () => {
    /** Nhánh `AND` mà route dựng cho "chưa dùng" (đi qua AND vì `q` chiếm `OR`). */
    const unusedBranch = () =>
      (prismaMock.mediaAsset.findMany.mock.calls[0][0].where as Record<string, unknown>).AND;

    beforeEach(() => {
      prismaMock.mediaAsset.findMany.mockResolvedValue([]);
      prismaMock.mediaAsset.count.mockResolvedValue(0);
      mockedIndexComplete.mockResolvedValue(true);
    });

    it("loại tệp đã dùng NGAY TRONG truy vấn, và `total` đếm trên cùng bộ lọc", async () => {
      mockedUsedKeys.mockResolvedValue({
        videoIds: ["g1"],
        audioUrls: ["a.mp3"],
        imageUrls: ["i.png"],
      });

      await GET(makeReq("http://x/api/media/assets?unusedOnly=1"));

      // Lọc phải nằm trong `where`, không phải lọc lại mảng sau khi đã cắt trang:
      // lọc sau ⇒ trang 1 hụt dòng và thanh phân trang trỏ tới trang trắng.
      //
      // `bodyRefs: { none: {} }` có mặt ở MỌI loại từ pha C: URL audio/video dán
      // vào khối `videoEmbed` cũng nằm trong thân bài, nên chỉ lọc bằng cột SQL
      // vẫn là lọc thiếu.
      expect(unusedBranch()).toEqual([
        {
          OR: [
            {
              kind: "VIDEO",
              bodyRefs: { none: {} },
              OR: [{ bunnyVideoId: null }, { bunnyVideoId: { notIn: ["g1"] } }],
            },
            {
              kind: "AUDIO",
              bodyRefs: { none: {} },
              OR: [{ url: null }, { url: { notIn: ["a.mp3"] } }],
            },
            {
              kind: "IMAGE",
              bodyRefs: { none: {} },
              OR: [{ url: null }, { url: { notIn: ["i.png"] } }],
            },
          ],
        },
      ]);
      // `count` phải dùng ĐÚNG cùng `where` — nếu không, tổng số nói một đằng,
      // danh sách một nẻo.
      expect(prismaMock.mediaAsset.count.mock.calls[0][0].where).toEqual(
        prismaMock.mediaAsset.findMany.mock.calls[0][0].where,
      );
    });

    it("giữ tệp chưa lên Bunny / chưa có url (cột NULL) — `NOT IN` sẽ nuốt mất chúng", async () => {
      mockedUsedKeys.mockResolvedValue({ videoIds: ["g1"], audioUrls: [], imageUrls: [] });

      await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=VIDEO"));

      expect(unusedBranch()).toEqual([
        {
          OR: [
            {
              kind: "VIDEO",
              bodyRefs: { none: {} },
              OR: [{ bunnyVideoId: null }, { bunnyVideoId: { notIn: ["g1"] } }],
            },
          ],
        },
      ]);
    });

    it("chưa có tệp nào được dùng thì không sinh `notIn: []` (SQL vô nghĩa)", async () => {
      mockedUsedKeys.mockResolvedValue({ videoIds: [], audioUrls: [], imageUrls: [] });

      await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=AUDIO"));

      expect(unusedBranch()).toEqual([{ OR: [{ kind: "AUDIO", bodyRefs: { none: {} } }] }]);
    });

    /**
     * ĐỔI CÓ CHỦ Ý ở pha C. Chốt cũ nói "ảnh VẪN trả 0 dòng" — đúng với pha B,
     * khi thân bài học chưa có index nên "chưa dùng" cho ảnh là lời nói dối.
     * Giờ đã có `MediaBodyRef` + cầu chì, nên bộ lọc được MỞ — nhưng chỉ khi cầu
     * chì đã đóng. Hai test dưới chốt cả hai vế của điều kiện đó.
     */
    it("ảnh: cầu chì ĐÃ ĐÓNG ⇒ lọc bằng index + 8 cột SQL (pha C mở khoá bộ lọc này)", async () => {
      mockedUsedKeys.mockResolvedValue({ videoIds: [], audioUrls: [], imageUrls: ["used.png"] });

      const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=IMAGE"));
      const json = await res.json();

      expect(unusedBranch()).toEqual([
        {
          OR: [
            {
              kind: "IMAGE",
              bodyRefs: { none: {} },
              OR: [{ url: null }, { url: { notIn: ["used.png"] } }],
            },
          ],
        },
      ]);
      expect(json.data.indexIncomplete).toBe(false);
    });

    it("ảnh: cầu chì CÒN MỞ ⇒ 0 dòng KÈM ghi chú, KHÔNG phải một danh sách sai", async () => {
      // 0 dòng im lặng đọc thành "không có tệp nào khớp" — cũng là một lời nói
      // dối, đúng thứ bất biến #5 tồn tại để chặn. Ghi chú là phần BẮT BUỘC.
      mockedIndexComplete.mockResolvedValue(false);
      mockedUsedKeys.mockResolvedValue({ videoIds: [], audioUrls: [], imageUrls: [] });

      const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1&kind=IMAGE"));
      const json = await res.json();

      expect(unusedBranch()).toEqual([{ kind: { in: [] } }]);
      expect(json.data.assets).toEqual([]);
      expect(json.data.indexIncomplete).toBe(true);
      // Cầu chì mở thì không cần đi hỏi tập khoá đã dùng nữa.
      expect(mockedUsedKeys).not.toHaveBeenCalled();
    });

    it("cầu chì mở khoá luôn cả nhánh video/audio — cùng một sự thật, không nói hai kiểu", async () => {
      mockedIndexComplete.mockResolvedValue(false);

      const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1"));
      const json = await res.json();

      expect(unusedBranch()).toEqual([{ kind: { in: [] } }]);
      expect(json.data.indexIncomplete).toBe(true);
    });

    it("không bật `unusedOnly` thì KHÔNG hỏi cầu chì và không có ghi chú", async () => {
      const res = await GET(makeReq("http://x/api/media/assets"));
      const json = await res.json();

      expect(mockedIndexComplete).not.toHaveBeenCalled();
      expect(json.data.indexIncomplete).toBe(false);
    });

    it("không lọc lại sau phân trang — route trả đúng thứ DB đã trả", async () => {
      mockedUsedKeys.mockResolvedValue({ videoIds: [], audioUrls: [], imageUrls: [] });
      prismaMock.mediaAsset.findMany.mockResolvedValue([
        {
          id: "m1",
          kind: "VIDEO",
          bunnyVideoId: "g",
          url: null,
          name: "n",
          provider: "BUNNY",
          status: "READY",
          description: null,
          sizeBytes: 1,
          durationSec: null,
          width: null,
          height: null,
          ownerId: "u1",
          courseId: null,
          updatedAt: new Date("2026-07-16"),
          createdAt: new Date("2026-07-16"),
        },
      ]);

      const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1"));
      const json = await res.json();

      // `countUsage` (mock) nói m1 đã dùng 3 lần; trước đây route lấy con số đó
      // lọc lần hai và làm rỗng trang. Nay quyết định nằm ở DB, route không
      // được tự ý cắt thêm.
      expect(json.data.assets.map((a: { id: string }) => a.id)).toEqual(["m1"]);
    });
  });

  it("clamps an explicit page number into skip/take", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=3"));
    const json = await res.json();

    expect(json.data.page).toBe(3);
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].skip).toBe(48);
  });

  it("falls back to page 1 for a non-numeric page param", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=abc"));
    const json = await res.json();

    expect(json.data.page).toBe(1);
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].skip).toBe(0);
  });

  it("clamps a negative page param to 1", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=-5"));
    const json = await res.json();

    expect(json.data.page).toBe(1);
  });

  it("defaults usedBytes to 0 when the owner has nothing stored", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    vi.mocked(usedBytesForOwner).mockResolvedValue(0);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(json.data.usedBytes).toBe(0);
  });

  // ── Thùng rác (spec 2026-08-08) ──
  it("mặc định KHÔNG liệt kê file trong thùng rác", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
    );
  });

  it("?trashed=1 chỉ liệt kê file trong thùng rác", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?trashed=1"));

    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ deletedAt: { not: null } }) }),
    );
  });

  it("facet khoá học KHÔNG bị bó theo trục thùng rác, để danh sách lọc không co lại", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?trashed=1"));

    const facetCall = prismaMock.mediaAsset.findMany.mock.calls.find(
      (c: unknown[]) => (c[0] as { distinct?: unknown }).distinct,
    );
    expect((facetCall![0] as { where: Record<string, unknown> }).where).not.toHaveProperty(
      "deletedAt",
    );
  });

  it("dung lượng đi qua usedBytesForOwner để KHỚP cổng chặn upload, và trả trashedBytes", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    vi.mocked(usedBytesForOwner).mockResolvedValue(5000);
    vi.mocked(trashedBytesForOwner).mockResolvedValue(1200);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(usedBytesForOwner).toHaveBeenCalledWith("u1");
    expect(json.data.usedBytes).toBe(5000);
    expect(json.data.trashedBytes).toBe(1200);
  });

  it("mỗi dòng trong thùng rác mang daysLeft (client không được nhân đôi hằng số 7 ngày)", async () => {
    const deletedAt = new Date("2026-08-03T00:00:00Z");
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      {
        id: "m1",
        kind: "IMAGE",
        bunnyVideoId: null,
        url: "u",
        name: "a.png",
        sizeBytes: 10,
        durationSec: null,
        width: null,
        height: null,
        provider: "CLOUDINARY",
        status: "READY",
        description: null,
        ownerId: "u1",
        courseId: null,
        deletedAt,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    prismaMock.mediaAsset.count.mockResolvedValue(1);

    const res = await GET(makeReq("http://x/api/media/assets?trashed=1"));
    const json = await res.json();

    expect(json.data.assets[0].daysLeft).toBe(3);
  });

  it("maps an unexpected error to a 500 via handleApiError", async () => {
    prismaMock.mediaAsset.findMany.mockRejectedValue(new Error("db down"));
    const res = await GET(makeReq());
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);
  });
});
