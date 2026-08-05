import { describe, it, expect, vi, beforeEach } from "vitest";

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
  return { requirePermission: vi.fn(), AuthError };
});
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

  it("fileName > 300 ký tự trả key i18n (L12)", async () => {
    const res = await POST(req({ ...ok, fileName: `${"a".repeat(297)}.pdf` }), params);
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.fields?.fileName).toBe("errors.field.attachmentFileNameRequired");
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
