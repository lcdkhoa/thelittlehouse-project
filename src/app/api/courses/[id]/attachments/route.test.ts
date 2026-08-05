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
  return { requirePermission: vi.fn(), getCurrentUser: vi.fn(), AuthError };
});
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
  // clearAllMocks chỉ xoá lịch sử gọi, KHÔNG xoá implementation đã set bằng
  // mockResolvedValue — nạp lại default ở đây để test sau không dính override
  // (false) của một test trước.
  asMock(attachmentObjectExists).mockResolvedValue(true);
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
