import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(),
  AuthError: class AuthError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lessonAttachment: { findMany: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    lesson: { findUnique: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  deleteAttachmentObject: vi.fn(async () => undefined),
}));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { requirePermission } from "@/lib/auth";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const req = (body: unknown) =>
  new Request("http://x/api/attachments/bulk", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

const ROWS = [
  {
    id: "a1",
    courseId: "c1",
    r2Key: "courses/c1/attachments/1.pdf",
    name: "Tệp 1",
    lessonId: "l1",
  },
  {
    id: "a2",
    courseId: "c1",
    r2Key: "courses/c1/attachments/2.pdf",
    name: "Tệp 2",
    lessonId: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({ user: { id: "owner-1", role: "teacher" } });
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue(ROWS);
  asMock(prisma.lessonAttachment.deleteMany).mockResolvedValue({ count: 2 });
  asMock(prisma.lessonAttachment.updateMany).mockResolvedValue({ count: 2 });
});

describe("POST /api/attachments/bulk", () => {
  it("xoá nhiều tệp: gỡ bits trên R2 rồi xoá row", async () => {
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.affected).toBe(2);
    expect(deleteAttachmentObject).toHaveBeenCalledTimes(2);
  });

  it("R2 hỏng vẫn xoá row — không để lại tệp ma không xoá được", async () => {
    asMock(deleteAttachmentObject).mockRejectedValue(new Error("R2 down"));
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(200);
    expect(prisma.lessonAttachment.deleteMany).toHaveBeenCalled();
  });

  it("đổi phạm vi lên cấp khoá", async () => {
    const res = await POST(req({ ids: ["a1", "a2"], action: "move", lessonId: null }));
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.updateMany).mock.calls[0][0].data).toEqual({
      lessonId: null,
    });
  });

  it("TỪ CHỐI khi các tệp không thuộc cùng một khoá", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { id: "a1", courseId: "c1", r2Key: "k1" },
      { id: "a2", courseId: "c2", r2Key: "k2" },
    ]);
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.deleteMany).not.toHaveBeenCalled();
  });

  it("TỪ CHỐI chuyển sang bài của khoá khác", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([ROWS[0]]);
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "c2" } });
    const res = await POST(req({ ids: ["a1"], action: "move", lessonId: "l9" }));
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.updateMany).not.toHaveBeenCalled();
  });

  it("kiểm quyền trên khoá của các tệp, không tin courseId client gửi", async () => {
    await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(asMock(requirePermission).mock.calls[0][3]).toEqual({ courseId: "c1" });
  });

  it("id không tồn tại thì 404, không âm thầm xoá phần còn lại", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([ROWS[0]]);
    const res = await POST(req({ ids: ["a1", "khong-co"], action: "delete" }));
    expect(res.status).toBe(404);
    expect(prisma.lessonAttachment.deleteMany).not.toHaveBeenCalled();
  });

  it("danh sách rỗng bị từ chối", async () => {
    expect((await POST(req({ ids: [], action: "delete" }))).status).toBe(400);
  });

  it("chặn danh sách quá dài để một request không khoá bảng", async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `a${i}`);
    expect((await POST(req({ ids, action: "delete" }))).status).toBe(400);
  });

  it("ghi nhật ký mỗi tệp khi move sang bài học và khi move lên cấp khoá", async () => {
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "c1" } });
    const res1 = await POST(req({ ids: ["a1", "a2"], action: "move", lessonId: "l2" }));
    expect(res1.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledTimes(2);
    expect(mockedRecordCourseEdit).toHaveBeenNthCalledWith(1, {
      courseId: "c1",
      actor: { id: "owner-1", impersonatedBy: undefined },
      targetType: "ATTACHMENT",
      targetId: "a1",
      targetLabel: "Tệp 1",
      action: "UPDATE",
      fields: ["lessonId"],
      lessonId: "l2",
    });
    expect(mockedRecordCourseEdit).toHaveBeenNthCalledWith(2, {
      courseId: "c1",
      actor: { id: "owner-1", impersonatedBy: undefined },
      targetType: "ATTACHMENT",
      targetId: "a2",
      targetLabel: "Tệp 2",
      action: "UPDATE",
      fields: ["lessonId"],
      lessonId: "l2",
    });

    mockedRecordCourseEdit.mockClear();
    const res2 = await POST(req({ ids: ["a1", "a2"], action: "move", lessonId: null }));
    expect(res2.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenNthCalledWith(1, {
      courseId: "c1",
      actor: { id: "owner-1", impersonatedBy: undefined },
      targetType: "ATTACHMENT",
      targetId: "a1",
      targetLabel: "Tệp 1",
      action: "UPDATE",
      fields: ["lessonId"],
    });
  });

  it("ghi nhật ký mỗi tệp khi delete, giữ lessonId nếu tệp thuộc bài", async () => {
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledTimes(2);
    expect(mockedRecordCourseEdit).toHaveBeenNthCalledWith(1, {
      courseId: "c1",
      actor: { id: "owner-1", impersonatedBy: undefined },
      targetType: "ATTACHMENT",
      targetId: "a1",
      targetLabel: "Tệp 1",
      action: "DELETE",
      lessonId: "l1",
    });
    expect(mockedRecordCourseEdit).toHaveBeenNthCalledWith(2, {
      courseId: "c1",
      actor: { id: "owner-1", impersonatedBy: undefined },
      targetType: "ATTACHMENT",
      targetId: "a2",
      targetLabel: "Tệp 2",
      action: "DELETE",
    });
  });

  it("move: chỉ ghi nhật ký cho tệp thật sự đổi bài (3 tệp, 1 đã ở bài đích ⇒ gọi 2 lần)", async () => {
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "c1" } });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { id: "a1", courseId: "c1", r2Key: "k1", name: "Tệp 1", lessonId: "l1" },
      { id: "a2", courseId: "c1", r2Key: "k2", name: "Tệp 2", lessonId: "l2" }, // đã ở bài đích
      { id: "a3", courseId: "c1", r2Key: "k3", name: "Tệp 3", lessonId: null },
    ]);

    const res = await POST(req({ ids: ["a1", "a2", "a3"], action: "move", lessonId: "l2" }));
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledTimes(2);
    expect(mockedRecordCourseEdit.mock.calls.map((c) => c[0].targetId)).toEqual(["a1", "a3"]);
  });

  it("move: tất cả tệp đã ở bài đích ⇒ không ghi nhật ký", async () => {
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "c1" } });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { id: "a1", courseId: "c1", r2Key: "k1", name: "Tệp 1", lessonId: "l2" },
      { id: "a2", courseId: "c1", r2Key: "k2", name: "Tệp 2", lessonId: "l2" },
    ]);

    const res = await POST(req({ ids: ["a1", "a2"], action: "move", lessonId: "l2" }));
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).not.toHaveBeenCalled();
  });
});
