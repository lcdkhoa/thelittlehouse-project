import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/content (GET/PUT). The reading body
 * lives in R2, so `@/utils/lesson-content` (and its bucket dependency) are
 * mocked to return stub JSON without hitting storage.
 */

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
  return { AuthError, getAuthContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(),
  getLessonContext: vi.fn(),
}));

vi.mock("@/utils/cloudflare-bucket", () => ({
  getObjectText: vi.fn(),
  getR2Client: vi.fn(),
  getR2Bucket: vi.fn(),
  deleteObject: vi.fn(),
}));

vi.mock("@/utils/lesson-content", () => ({
  readLessonContent: vi.fn(),
  writeLessonContent: vi.fn(),
}));

vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { GET, PUT } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { verifyShareToken } from "@/lib/share-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readLessonContent, writeLessonContent } from "@/utils/lesson-content";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedVerifyShareToken = vi.mocked(verifyShareToken);
const mockedRead = vi.mocked(readLessonContent);
const mockedWrite = vi.mocked(writeLessonContent);

function makeReq(body?: unknown, search = ""): NextRequest {
  const url = `http://localhost/api/lessons/l1/content${search}`;
  return {
    headers: new Headers(),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "READING",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // `prismaMock` là proxy lười: model chưa mock trả `undefined`, KHÔNG trả `[]`.
  // PUT giờ đi qua `syncBodyMediaRefs`, nên thiếu default này thì MỌI test PUT
  // sẵn có sẽ nổ ở `.map` chứ không phải vì hồi quy thật.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
});

describe("GET /api/lessons/[id]/content", () => {
  it("returns the R2 block JSON when viewable + unlocked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { content: { type: "doc", content: [] }, trashedMedia: [] },
    });
    expect(mockedRead).toHaveBeenCalledWith("c1", "l1");
  });

  // ── Mô phỏng học sinh chặt (D-349) ─────────────────────────────────────────
  it("truyền cờ simulate xuống getLessonGate", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-owner", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    await GET(makeReq(undefined, "?simulate=1"), params);
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", expect.anything(), { simulate: true });
  });

  it("giữ lại thân bài của module ĐANG KHOÁ với chủ khóa đang mô phỏng", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-owner", role: "teacher" } } as never);
    // Khi mô phỏng, chính getLessonGate trả về locked cho chủ khóa (Task 1).
    mockedGetLessonGate.mockResolvedValue(
      openGate({ isOwnerOrAdmin: true, lock: { locked: true, reasons: ["password"] } }),
    );

    const res = await GET(makeReq(undefined, "?simulate=1"), params);
    expect(res.status).toBe(403);
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("KHÔNG mô phỏng: chủ khóa vẫn đọc được (getLessonGate trả unlocked)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-owner", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", expect.anything(), { simulate: false });
  });

  it("returns 403 when the module is locked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("returns 404 when the viewer cannot see the lesson", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    mockedVerifyShareToken.mockResolvedValue(false);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  // ── Đợt 4 (D-444): Người xem không phiên chỉ xem bài học thử hoặc có share ──
  it("khách không token + bài học thử: 200, rate limit theo IP, không ghi DB", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const req = makeReq();
    req.headers.set("x-forwarded-for", "203.0.113.19");
    const res = await GET(req, params);

    expect(res.status).toBe(200);
    expect(enforceRateLimit).toHaveBeenCalledWith("guest-content:203.0.113.19", {
      name: "content",
      limit: 120,
      windowSec: 60,
    });
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, {
      simulate: false,
      guestToken: undefined,
    });
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    expect(prismaMock.lesson.create).not.toHaveBeenCalled();
    expect(prismaMock.lesson.delete).not.toHaveBeenCalled();
  });

  it("khách không token + bài thứ hai PUBLIC: 404 bị từ chối", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("khách share hợp lệ + bài thứ hai PUBLIC: 200", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(undefined, "?share=valid-share"), params);
    expect(res.status).toBe(200);
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, {
      simulate: false,
      guestToken: "valid-share",
    });
  });

  it("học sinh ghi danh: 200 như cũ, không gọi rate limit khách", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-student", role: "student", email: "student@example.com" },
    } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(enforceRateLimit).not.toHaveBeenCalled();
  });

  it("serves the body to a guest with a valid token on a non-viewable course (D-233)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    mockedVerifyShareToken.mockResolvedValue(true);
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(undefined, "?share=tok"), params);
    expect(res.status).toBe(200);
    expect(mockedRead).toHaveBeenCalledWith("c1", "l1");
  });

  it("khách token đúng: áp dụng rate limit guest-content theo IP (D-443)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    mockedVerifyShareToken.mockResolvedValue(true);
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const req = makeReq(undefined, "?share=valid-tok");
    req.headers.set("x-forwarded-for", "198.51.100.5");
    const res = await GET(req, params);
    expect(res.status).toBe(200);
    expect(enforceRateLimit).toHaveBeenCalledWith("guest-content:198.51.100.5", {
      name: "content",
      limit: 120,
      windowSec: 60,
    });
  });

  it("serves the body to a logged-in user with a valid share token when course is not directly viewable", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-student", role: "student", email: "student@example.com" },
    } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    mockedVerifyShareToken.mockResolvedValue(true);
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(undefined, "?share=tok"), params);
    expect(res.status).toBe(200);
    expect(mockedRead).toHaveBeenCalledWith("c1", "l1");
  });

  it("404s a guest whose token does not match", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    mockedVerifyShareToken.mockResolvedValue(false);

    const res = await GET(makeReq(undefined, "?share=bad"), params);
    expect(res.status).toBe(404);
  });

  it("keeps a locked module 403 even for a valid guest token", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false, lock: { locked: true } }));
    mockedVerifyShareToken.mockResolvedValue(true);

    const res = await GET(makeReq(undefined, "?share=tok"), params);
    expect(res.status).toBe(403);
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("an authenticated viewer never triggers the token check (guest path skipped)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(undefined, "?share=tok"), params);
    expect(res.status).toBe(200);
    // A logged-in user is admitted by canView — verifyShareToken is short-circuited.
    expect(mockedVerifyShareToken).not.toHaveBeenCalled();
  });

  // ── Sidecar thùng rác (spec 2026-08-08 §5.4) ───────────────────────────────
  describe("sidecar trashedMedia", () => {
    it("trả danh sách URL đang ở thùng rác và KHÔNG đổi doc một byte", async () => {
      const doc = { type: "doc", content: [{ type: "contentImage", attrs: { src: "a.png" } }] };
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      mockedRead.mockResolvedValue(doc);
      prismaMock.mediaAsset.findMany.mockResolvedValue([{ url: "a.png" }] as never);

      const res = await GET(makeReq(), params);
      const body = await res.json();

      expect(body.data.trashedMedia).toEqual(["a.png"]);
      // Bất biến #2: doc trả về phải giống hệt doc trên R2 — editor sẽ PUT nó
      // ngược lại, nên một transform ở đây là mất URL gốc vĩnh viễn.
      expect(body.data.content).toEqual(doc);
      expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith({
        where: { url: { in: ["a.png"] }, deletedAt: { not: null } },
        select: { url: true },
      });
    });

    it("ảnh còn sống ⇒ sidecar rỗng", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      mockedRead.mockResolvedValue({
        type: "doc",
        content: [{ type: "contentImage", attrs: { src: "a.png" } }],
      });
      prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);

      const body = await (await GET(makeReq(), params)).json();
      expect(body.data.trashedMedia).toEqual([]);
    });

    it("doc không có ảnh ⇒ không truy vấn MediaAsset", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      mockedRead.mockResolvedValue({ type: "doc", content: [] });

      const body = await (await GET(makeReq(), params)).json();
      expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
      expect(body.data.trashedMedia).toEqual([]);
    });

    /**
     * Hồi quy CHỐNG MẤT DỮ LIỆU (bất biến #2), kiểm lại KHI ĐÃ CÓ index của pha C.
     *
     * Mô phỏng đúng vòng đời thật của editor: `BlockEditor` nạp doc bằng GET rồi
     * autosave PUT chính doc đó ngược lại. Nếu bất kỳ đường nào — sidecar của pha
     * A hay index của pha C — lén sửa doc, thì URL ảnh gốc sẽ bị autosave đóng
     * đinh lên R2 và khôi phục file từ thùng rác không cứu được nữa.
     */
    it("nạp doc có ảnh ĐANG Ở THÙNG RÁC ⇒ PUT lại y nguyên ⇒ R2 vẫn còn URL gốc", async () => {
      const original = {
        type: "doc",
        content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
      };
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      mockedRead.mockResolvedValue(original);
      prismaMock.mediaAsset.findMany.mockResolvedValue([{ url: "https://cdn/a.png" }] as never);

      const loaded = (await (await GET(makeReq(), params)).json()).data.content;

      mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
      mockedRequirePermission.mockResolvedValue({} as never);
      mockedWrite.mockResolvedValue(undefined);
      await PUT(makeReq({ content: loaded }), params);

      expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", original);
      expect(JSON.stringify(mockedWrite.mock.calls[0][2])).toContain("https://cdn/a.png");
      // Và index VẪN được ghi — ảnh trong thùng rác vẫn là một tham chiếu thật,
      // nên nó phải tiếp tục chặn xoá vĩnh viễn.
      expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
        data: [{ lessonId: "l1", source: "BODY", usageKey: "https://cdn/a.png", assetId: null }],
      });
    });
  });
});

describe("PUT /api/lessons/[id]/content", () => {
  it("writes the block JSON to R2 and returns ok", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    mockedWrite.mockResolvedValue(undefined);

    const res = await PUT(makeReq({ content: { type: "doc" } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", { type: "doc" });
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(makeReq({ content: {} }), params);
    expect(res.status).toBe(403);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("rejects a body whose content is not a doc with 400 and writes nothing (D-455 F3)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    mockedWrite.mockResolvedValue(undefined);

    const res = await PUT(makeReq({ content: "<img src=x onerror=alert(1)>" }), params);

    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("returns 404 when the lesson context is missing", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await PUT(makeReq({ content: {} }), params);
    expect(res.status).toBe(404);
  });

  // ── Khối nhúng nội dung ngoài (spec 2026-08-04) ────────────────────────────
  describe("external embed", () => {
    const PHET =
      "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";
    const docWith = (url: string) => ({
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url } }],
    });

    beforeEach(() => {
      mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
      mockedRequirePermission.mockResolvedValue({} as never);
      mockedWrite.mockResolvedValue(undefined);
    });

    it("URL trong allowlist thì lưu bình thường", async () => {
      const res = await PUT(makeReq({ content: docWith(PHET) }), params);
      expect(res.status).toBe(200);
      expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", docWith(PHET));
    });

    it("URL ngoài allowlist ⇒ 400 và KHÔNG ghi vào R2", async () => {
      const res = await PUT(makeReq({ content: docWith("https://evil.example.com/x") }), params);
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error).toBe("EMBED_SOURCE_NOT_ALLOWED");
      // Không có `field` ⇒ client hiện banner tầng 2, không phải viền đỏ một ô.
      expect(body.field).toBeUndefined();
      expect(mockedWrite).not.toHaveBeenCalled();
    });

    it("nguồn đã khai nhưng chưa verified (Azota) cũng bị chặn", async () => {
      const res = await PUT(makeReq({ content: docWith("https://azota.vn/de-thi/abc") }), params);
      expect(res.status).toBe(400);
      expect(mockedWrite).not.toHaveBeenCalled();
    });

    /**
     * Chốt quyết định §9.6: server KHÔNG gate tier. Chủ khoá free lưu được node
     * embed hợp lệ. Test này tồn tại để phiên sau không "sửa nhầm" thành 403 vì
     * tưởng là bỏ sót — nếu muốn đổi, phải đổi cả spec trước.
     */
    it("chủ khoá FREE vẫn lưu được node embed hợp lệ (server không gate tier)", async () => {
      const res = await PUT(makeReq({ content: docWith(PHET) }), params);
      expect(res.status).toBe(200);
      expect(mockedWrite).toHaveBeenCalled();
    });

    it("bài không có node embed thì không đụng gì tới đường lưu cũ", async () => {
      const doc = { type: "doc", content: [{ type: "paragraph" }] };
      const res = await PUT(makeReq({ content: doc }), params);
      expect(res.status).toBe(200);
      expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", doc);
    });
  });

  // ── Index thân bài học (spec 2026-08-08 §7, pha C) ─────────────────────────
  describe("index tham chiếu media", () => {
    const docWithImage = {
      type: "doc",
      content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
    };

    beforeEach(() => {
      mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
      mockedRequirePermission.mockResolvedValue({} as never);
      mockedWrite.mockResolvedValue(undefined);
    });

    it("ghi ref BODY theo doc và đóng dấu bodyIndexedAt", async () => {
      const res = await PUT(makeReq({ content: docWithImage }), params);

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
      await PUT(makeReq({ content: docWithImage }), params);
      expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", docWithImage);
    });

    it("đóng dấu cầu chì KỂ CẢ khi tập khoá không đổi (no-op guard không được nuốt mất dấu)", async () => {
      prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "https://cdn/a.png" }]);
      await PUT(makeReq({ content: docWithImage }), params);
      // Không ghi lại index...
      expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
      // ...nhưng vẫn phải đóng dấu, nếu không bài học chưa từng đóng dấu mà tập
      // khoá tình cờ khớp sẽ giữ cầu chì mở vĩnh viễn.
      expect(prismaMock.lesson.update).toHaveBeenCalledWith({
        where: { id: "l1" },
        data: { bodyIndexedAt: expect.any(Date) },
      });
    });

    it("cũng gom URL của khối videoEmbed, không chỉ ảnh", async () => {
      await PUT(
        makeReq({
          content: {
            type: "doc",
            content: [{ type: "videoEmbed", attrs: { url: "https://cdn/clip.mp4" } }],
          },
        }),
        params,
      );
      expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
        data: [{ lessonId: "l1", source: "BODY", usageKey: "https://cdn/clip.mp4", assetId: null }],
      });
    });

    it("embed ngoài allowlist bị chặn ⇒ KHÔNG đụng index và KHÔNG đóng dấu", async () => {
      const res = await PUT(
        makeReq({
          content: {
            type: "doc",
            content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
          },
        }),
        params,
      );
      expect(res.status).toBe(400);
      expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
      expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    });
  });
});
