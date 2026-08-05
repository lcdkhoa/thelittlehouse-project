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
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lessonAttachment: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
    lesson: { findUnique: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  deleteAttachmentObject: vi.fn(async () => undefined),
}));

import { PATCH, DELETE } from "./route";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "a1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  asMock(deleteAttachmentObject).mockResolvedValue(undefined);
  asMock(requirePermission).mockResolvedValue({
    user: { id: "owner-1", role: "teacher", tier: "free" },
  });
  asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
    id: "a1",
    courseId: "c1",
    r2Key: "courses/c1/attachments/abc.pdf",
  });
  asMock(prisma.lessonAttachment.update).mockResolvedValue({ id: "a1", name: "Mới" });
});

describe("PATCH /api/attachments/[id]", () => {
  const req = (b: unknown) =>
    new Request("http://x/api/attachments/a1", {
      method: "PATCH",
      body: JSON.stringify(b),
    }) as never;

  it("đổi tên hiển thị được", async () => {
    const res = await PATCH(req({ name: "Mới" }), params);
    expect(res.status).toBe(200);
  });

  it("404 khi tệp không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue(null);
    const res = await PATCH(req({ name: "Mới" }), params);
    expect(res.status).toBe(404);
  });

  it("kiểm quyền theo courseId của chính tệp đó", async () => {
    await PATCH(req({ name: "Mới" }), params);
    expect(asMock(requirePermission).mock.calls[0][3]).toEqual({ courseId: "c1" });
  });

  it("từ chối tên rỗng ở tầng field", async () => {
    const res = await PATCH(req({ name: "   " }), params);
    expect(res.status).toBe(400);
  });

  it("tên > 300 ký tự trả key i18n, không câu tiếng Anh của zod (L12)", async () => {
    const res = await PATCH(req({ name: "a".repeat(301) }), params);
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.fields?.name).toBe("errors.field.attachmentNameRequired");
  });
});

describe("PATCH đổi phạm vi (D-331)", () => {
  const req = (b: unknown) =>
    new Request("http://x/api/attachments/a1", {
      method: "PATCH",
      body: JSON.stringify(b),
    }) as never;

  it("chuyển tệp lên cấp khoá bằng lessonId: null", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "X",
      lessonId: null,
      sortOrder: 0,
    });
    const res = await PATCH(req({ lessonId: null }), params);
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.update).mock.calls[0][0].data).toEqual({
      lessonId: null,
    });
  });

  it("TỪ CHỐI chuyển sang bài của khoá khác", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "KHOA-KHAC" } });
    const res = await PATCH(req({ lessonId: "l9" }), params);
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.update).not.toHaveBeenCalled();
  });

  it("TỪ CHỐI khi bài đích không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lesson.findUnique).mockResolvedValue(null);
    expect((await PATCH(req({ lessonId: "khong-co" }), params)).status).toBe(400);
  });

  it("nhận sortOrder để sắp lại thứ tự", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "X",
      lessonId: null,
      sortOrder: 3,
    });
    const res = await PATCH(req({ sortOrder: 3 }), params);
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.update).mock.calls[0][0].data).toEqual({ sortOrder: 3 });
  });

  it("body rỗng không ghi gì và báo 400 — tránh update rỗng vô nghĩa", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    expect((await PATCH(req({}), params)).status).toBe(400);
    expect(prisma.lessonAttachment.update).not.toHaveBeenCalled();
  });

  it("đổi tên vẫn chạy như cũ (không hồi quy)", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "Tên mới",
      lessonId: null,
      sortOrder: 0,
    });
    const res = await PATCH(req({ name: "Tên mới" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.attachment.name).toBe("Tên mới");
  });
});

describe("DELETE /api/attachments/[id]", () => {
  const req = () => new Request("http://x/api/attachments/a1", { method: "DELETE" }) as never;

  it("xoá bits trên R2 rồi mới xoá row", async () => {
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(deleteAttachmentObject).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
    expect(prisma.lessonAttachment.delete).toHaveBeenCalled();
  });

  it("vẫn xoá row khi R2 báo lỗi — không để row treo vĩnh viễn", async () => {
    asMock(deleteAttachmentObject).mockRejectedValue(new Error("R2 down"));
    const res = await DELETE(req(), params);
    expect(res.status).toBe(200);
    expect(prisma.lessonAttachment.delete).toHaveBeenCalled();
  });

  it("404 khi tệp không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue(null);
    const res = await DELETE(req(), params);
    expect(res.status).toBe(404);
  });
});
