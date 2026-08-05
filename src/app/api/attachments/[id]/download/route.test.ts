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

  it("403 với khách chưa đăng nhập", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(canDownloadAttachment).mockResolvedValue(false);
    const res = await GET(req(), params);
    expect(res.status).toBe(403);
  });
});
