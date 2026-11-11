import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/lesson-attachments", () => ({ canDownloadAttachment: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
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
import { enforceRateLimit } from "@/lib/rate-limit";
import { presignAttachmentGet } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "a1" }) };
const req = (url = "http://x/api/attachments/a1/download", headers: Record<string, string> = {}) =>
  ({
    url,
    headers: new Headers(headers),
    nextUrl: new URL(url),
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(presignAttachmentGet).mockResolvedValue("https://signed.example/get");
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

  // ── Đợt 4 (D-444): Người xem không phiên chỉ tải được tệp bài học thử hoặc có share ──
  it("khách không token + tệp bài học thử: 302, rate limit guest-download theo IP", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(canDownloadAttachment).mockResolvedValue(true);

    const res = await GET(
      req("http://x/api/attachments/a1/download", { "x-forwarded-for": "192.0.2.88" }),
      params,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://signed.example/get");
    expect(enforceRateLimit).toHaveBeenCalledWith(
      "guest-download:192.0.2.88",
      expect.objectContaining({ name: "download", limit: 60, windowSec: 60 }),
    );
    expect(canDownloadAttachment).toHaveBeenCalledWith(expect.anything(), null, {
      shareToken: undefined,
    });
  });

  it("khách không token + tệp bài thứ hai PUBLIC: 403 bị từ chối", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(canDownloadAttachment).mockResolvedValue(false);
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
    expect(presignAttachmentGet).not.toHaveBeenCalled();
  });

  it("khách không token + tệp cấp khoá: 403 bị từ chối", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(canDownloadAttachment).mockResolvedValue(false);
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
    expect(presignAttachmentGet).not.toHaveBeenCalled();
  });

  describe("Guest mode (D-443 #7)", () => {
    it("302 sang presigned URL khi khách có share token hợp lệ và được phép", async () => {
      asMock(getCurrentUser).mockResolvedValue(null);
      asMock(canDownloadAttachment).mockResolvedValue(true);

      const res = await GET(
        req("http://x/api/attachments/a1/download?share=valid-token", {
          "x-forwarded-for": "192.0.2.1",
        }),
        params,
      );

      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://signed.example/get");
      expect(enforceRateLimit).toHaveBeenCalledWith(
        "guest-download:192.0.2.1",
        expect.objectContaining({ name: "download", limit: 60, windowSec: 60 }),
      );
      expect(canDownloadAttachment).toHaveBeenCalledWith(expect.anything(), null, {
        shareToken: "valid-token",
      });
    });

    it("403 khi khách có share token nhưng canDownloadAttachment từ chối (bài khoá / token sai)", async () => {
      asMock(getCurrentUser).mockResolvedValue(null);
      asMock(canDownloadAttachment).mockResolvedValue(false);

      const res = await GET(req("http://x/api/attachments/a1/download?share=bad-token"), params);

      expect(res.status).toBe(403);
      expect(presignAttachmentGet).not.toHaveBeenCalled();
    });

    it("không kích hoạt rate limit của khách khi người dùng đã đăng nhập mang theo share token", async () => {
      asMock(getCurrentUser).mockResolvedValue({ id: "s1", role: "student", email: "s@x" });
      asMock(canDownloadAttachment).mockResolvedValue(true);

      const res = await GET(req("http://x/api/attachments/a1/download?share=token"), params);

      expect(res.status).toBe(302);
      expect(enforceRateLimit).not.toHaveBeenCalled();
      expect(canDownloadAttachment).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: "s1" }),
        { shareToken: undefined },
      );
    });
  });
});
