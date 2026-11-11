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
    lesson: { findUnique: vi.fn(), findMany: vi.fn() },
    classScheduleOverride: { findMany: vi.fn() },
    lessonAttachment: { findMany: vi.fn(), create: vi.fn(), aggregate: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  attachmentObjectSize: vi.fn(async () => 1024),
  deleteAttachmentObject: vi.fn(async () => undefined),
}));
vi.mock("@/lib/media-storage", () => ({
  usedBytesForOwner: vi.fn(),
  assertStorageWithin: vi.fn(),
}));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/subscription-core", () => ({ effectiveTier: vi.fn(() => "premium") }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));
vi.mock("@/lib/course-trial", () => ({ getTrialLesson: vi.fn() }));

import { GET, POST } from "./route";
import { requirePermission, getCurrentUser } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { attachmentObjectSize, deleteAttachmentObject } from "@/utils/attachment-content";
import { assertStorageWithin, usedBytesForOwner } from "@/lib/media-storage";
import { getLimitForTier } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { getTrialLesson } from "@/lib/course-trial";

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
  asMock(attachmentObjectSize).mockResolvedValue(1024);
  asMock(getCurrentUser).mockResolvedValue({ id: "s1", role: "student", email: "s@x" });
  asMock(getCourseViewAccess).mockResolvedValue({
    isOwnerOrAdmin: false,
    canViewContent: true,
    ownerId: "owner-1",
  });
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue([ROW]);
  asMock(prisma.classScheduleOverride.findMany).mockResolvedValue([]);
  asMock(requirePermission).mockResolvedValue({
    user: { id: "owner-1", role: "teacher", tier: "free" },
  });
  asMock(prisma.course.findUnique).mockResolvedValue({ ownerId: "owner-1" });
  asMock(prisma.lessonAttachment.create).mockResolvedValue({ ...ROW, id: "a2" });
});

/** Hình dạng khớp `select` của route: module / section / bài, mỗi tầng kèm unlock (D-410). */
const modRow = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  unlocks: [],
  ...over,
});
const secRow = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  unlocks: [],
  ...over,
});
const lessonRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  sectionId: null,
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  unlocks: [],
  section: null,
  module: modRow(),
  ...over,
});

describe("GET /api/courses/[id]/attachments", () => {
  // ── Đợt 4 (D-444): Người xem không phiên chỉ nhận tệp của bài học thử ──
  it("khách không token: chỉ trả tệp của bài học thử, rate limit guest-attachments theo IP, không ghi DB", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    });
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l1" });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a-course", lessonId: null, name: "Course file" },
      { ...ROW, id: "a-trial", lessonId: "l1", name: "Trial file" },
      { ...ROW, id: "a-second", lessonId: "l2", name: "Second file" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([lessonRow("l1")]);

    const req = new Request("http://x/api/courses/c1/attachments", {
      headers: { "x-forwarded-for": "198.51.100.66" },
    });
    const res = await GET(req as never, params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(enforceRateLimit).toHaveBeenCalledWith(
      "guest-attachments:198.51.100.66",
      expect.objectContaining({ name: "attachments", limit: 60, windowSec: 60 }),
    );
    // Chỉ chứa tệp của bài học thử l1
    expect(json.data.attachments).toHaveLength(1);
    expect(json.data.attachments[0].id).toBe("a-trial");
    expect(json.data.attachments[0].lessonId).toBe("l1");
  });

  it("khách không token: bài học thử bị coi là khoá ở truy vấn khoá ⇒ KHÔNG trả tệp cấp khoá hay tệp bài khác", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    });
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l1" });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a-course", lessonId: null, name: "Course file" },
      { ...ROW, id: "a-trial", lessonId: "l1", name: "Trial file" },
      { ...ROW, id: "a-second", lessonId: "l2", name: "Second file" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([
      lessonRow("l1", { availableUntil: new Date("2020-01-01") }),
    ]);

    const req = new Request("http://x/api/courses/c1/attachments");
    const res = await GET(req as never, params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.attachments).toEqual([]);
  });

  it("khách không token + không có bài học thử: trả danh sách rỗng", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    });
    asMock(getTrialLesson).mockResolvedValue(null);
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a-course", lessonId: null, name: "Course file" },
      { ...ROW, id: "a-second", lessonId: "l2", name: "Second file" },
    ]);

    const req = new Request("http://x/api/courses/c1/attachments");
    const res = await GET(req as never, params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.attachments).toEqual([]);
  });

  it("khách share hợp lệ: trả cả tệp cấp khoá lẫn tệp bài khác", async () => {
    asMock(getCurrentUser).mockResolvedValue(null);
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: false, // ví dụ khoá PRIVATE
      isOwnerOrAdmin: false,
    });
    asMock(verifyShareToken).mockResolvedValue(true);
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a-course", lessonId: null, name: "Course file" },
      { ...ROW, id: "a-second", lessonId: "l2", name: "Second file" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([lessonRow("l2")]);

    const req = new Request("http://x/api/courses/c1/attachments?share=valid-tok");
    const res = await GET(req as never, params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.attachments).toHaveLength(2);
    expect(verifyShareToken).toHaveBeenCalledWith("c1", "valid-tok");
  });

  it("người đăng nhập chưa ghi danh + share khoá PRIVATE ⇒ 403 như cũ", async () => {
    asMock(getCurrentUser).mockResolvedValue({ id: "s-not-enrolled", role: "student" });
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: false,
      isOwnerOrAdmin: false,
    });
    asMock(verifyShareToken).mockResolvedValue(true);

    const req = new Request("http://x/api/courses/c1/attachments?share=valid-tok");
    const res = await GET(req as never, params);
    expect(res.status).toBe(403);
  });

  it("học sinh ghi danh: trả cả tệp cấp khoá lẫn bài khác, không gọi rate limit khách", async () => {
    asMock(getCurrentUser).mockResolvedValue({ id: "s1", role: "student" });
    asMock(getCourseViewAccess).mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a-course", lessonId: null, name: "Course file" },
      { ...ROW, id: "a-second", lessonId: "l2", name: "Second file" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([lessonRow("l2")]);

    const req = new Request("http://x/api/courses/c1/attachments");
    const res = await GET(req as never, params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.attachments).toHaveLength(2);
    expect(enforceRateLimit).not.toHaveBeenCalled();
  });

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

  it("học sinh KHÔNG thấy tệp của bài trong module đang KHOÁ (M4)", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a1", lessonId: null },
      { ...ROW, id: "a2", lessonId: "l-locked" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([
      lessonRow("l-locked", { module: modRow({ passwordHash: "hash" }) }),
    ]);
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    const ids = json.data.attachments.map((a: { id: string }) => a.id);
    expect(ids).toEqual(["a1"]);
  });

  it("module đã mở khoá (đã unlock) thì học sinh vẫn thấy tệp của bài đó (M4)", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a2", lessonId: "l-unlocked" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([
      lessonRow("l-unlocked", {
        module: modRow({ passwordHash: "hash", unlocks: [{ id: "u1" }] }),
      }),
    ]);
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    expect(json.data.attachments.map((a: { id: string }) => a.id)).toEqual(["a2"]);
  });

  describe("khoá nhóm / bài (D-410)", () => {
    const get = async () => {
      const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
      return (await res.json()).data.attachments.map((a: { id: string }) => a.id);
    };
    const withAttachment = (id: string, lessonId: string, lesson: unknown) => {
      asMock(prisma.lessonAttachment.findMany).mockResolvedValue([{ ...ROW, id, lessonId }]);
      asMock(prisma.lesson.findMany).mockResolvedValue([lesson]);
    };

    it("tệp của bài trong NHÓM đang khoá bị ẩn", async () => {
      withAttachment(
        "a2",
        "l1",
        lessonRow("l1", { sectionId: "s1", section: secRow({ passwordHash: "h" }) }),
      );
      expect(await get()).toEqual([]);
    });

    it("đã mở mật khẩu nhóm ⇒ thấy tệp", async () => {
      withAttachment(
        "a2",
        "l1",
        lessonRow("l1", {
          sectionId: "s1",
          section: secRow({ passwordHash: "h", unlocks: [{ id: "u" }] }),
        }),
      );
      expect(await get()).toEqual(["a2"]);
    });

    it("tệp của bài có khoá lịch RIÊNG bị ẩn", async () => {
      withAttachment("a2", "l1", lessonRow("l1", { availableFrom: new Date("2999-01-01") }));
      expect(await get()).toEqual([]);
    });

    it("đã mở mật khẩu bài ⇒ thấy tệp", async () => {
      withAttachment("a2", "l1", lessonRow("l1", { passwordHash: "h", unlocks: [{ id: "u" }] }));
      expect(await get()).toEqual(["a2"]);
    });

    it("truy vấn lọc unlock theo người xem ở bài, nhóm và chương", async () => {
      withAttachment("a2", "l1", lessonRow("l1"));
      await get();
      const sel = asMock(prisma.lesson.findMany).mock.calls[0][0].select;
      expect(sel.unlocks.where.userId).toBe("s1");
      expect(sel.section.select.unlocks.where.userId).toBe("s1");
      expect(sel.module.select.unlocks.where.userId).toBe("s1");
    });
  });

  it("học sinh thấy tệp của bài mà lớp đã mở dù khoá còn hẹn tương lai (P3-2)", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a2", lessonId: "l1" },
    ]);
    asMock(prisma.lesson.findMany).mockResolvedValue([
      lessonRow("l1", { module: modRow({ availableFrom: new Date("2999-01-01") }) }),
    ]);
    asMock(prisma.classScheduleOverride.findMany).mockResolvedValue([
      {
        moduleId: "m1",
        sectionId: null,
        lessonId: null,
        windowSet: true,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: false,
        passwordHash: null,
      },
    ]);
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    expect(json.data.attachments.map((a: { id: string }) => a.id)).toEqual(["a2"]);
  });

  it("chủ khoá/admin/co-teacher (isOwnerOrAdmin) thấy MỌI tệp, không lọc theo khoá — và không truy vấn lock", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({
      isOwnerOrAdmin: true,
      canViewContent: true,
      ownerId: "owner-1",
    });
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { ...ROW, id: "a2", lessonId: "l-locked" },
    ]);
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    expect(json.data.attachments.map((a: { id: string }) => a.id)).toEqual(["a2"]);
    expect(prisma.lesson.findMany).not.toHaveBeenCalled();
  });
});

describe("GET ?withStorage=1 (D-331)", () => {
  it("không truyền cờ thì KHÔNG có khối storage và không tính quota", async () => {
    const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
    const json = await res.json();
    expect(json.data.storage).toBeUndefined();
    expect(usedBytesForOwner).not.toHaveBeenCalled();
  });

  it("có cờ thì trả dung lượng tính trên CHỦ KHOÁ, không phải người gọi", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "owner-1",
      owner: { tier: "premium", tierExpiresAt: null },
    });
    asMock(usedBytesForOwner).mockResolvedValue(50 * 1024 * 1024);
    asMock(getLimitForTier).mockResolvedValue(200);
    const res = await GET(
      new Request("http://x/api/courses/c1/attachments?withStorage=1") as never,
      params,
    );
    const json = await res.json();
    expect(usedBytesForOwner).toHaveBeenCalledWith("owner-1");
    expect(json.data.storage).toEqual({ usedMb: 50, limitMb: 200 });
  });

  it("khoá mồ côi (ownerId null) không làm sập route", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({ ownerId: null, owner: null });
    const res = await GET(
      new Request("http://x/api/courses/c1/attachments?withStorage=1") as never,
      params,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.storage).toBeNull();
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
    expect(attachmentObjectSize).toHaveBeenCalledWith(body.key);
  });

  it("từ chối 400 khi object CHƯA có trên R2 (không tạo row mồ côi)", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(null);
    const res = await POST(req(body), params);
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
  });

  it("tên tệp > 300 ký tự trả key i18n, không câu tiếng Anh của zod (L12)", async () => {
    const res = await POST(req({ ...body, name: "a".repeat(301) }), params);
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.fields?.name).toBe("errors.field.attachmentNameRequired");
  });

  it("fileName rỗng trả key i18n (L12)", async () => {
    const res = await POST(req({ ...body, fileName: "" }), params);
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.fields?.fileName).toBe("errors.field.attachmentFileNameRequired");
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

describe("POST — kích cỡ lấy từ R2, không tin client (H3)", () => {
  beforeEach(() => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "t1", role: "teacher" } });
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "t1",
      owner: { tier: "free", tierExpiresAt: null },
    });
    asMock(getLimitForTier).mockResolvedValue(10); // 10 MB/tệp
    asMock(usedBytesForOwner).mockResolvedValue(0);
  });

  const body = {
    key: "courses/c1/attachments/abc.pdf",
    fileName: "de-cuong.pdf",
    name: "Đề cương",
    mime: "application/pdf",
    sizeBytes: 1024, // client khai 1 KB…
  };
  const req = (b: unknown) =>
    new Request("http://x/api/courses/c1/attachments", {
      method: "POST",
      body: JSON.stringify(b),
    }) as never;

  it("ghi kích cỡ THẬT của R2 vào DB, bỏ qua con số client khai", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(5 * 1024 * 1024); // …thật ra 5 MB
    asMock(prisma.lessonAttachment.create).mockResolvedValue({
      ...ROW,
      sizeBytes: 5 * 1024 * 1024,
    });

    const res = await POST(req(body), params);

    expect(res.status).toBe(200);
    const created = asMock(prisma.lessonAttachment.create).mock.calls[0][0].data;
    expect(created.sizeBytes).toBe(5 * 1024 * 1024);
  });

  it("413 khi tệp THẬT vượt hạn mức mỗi tệp dù client khai nhỏ — và xoá object mồ côi", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(500 * 1024 * 1024); // 500 MB > 10 MB

    const res = await POST(req(body), params);
    const json = await res.json();

    expect(res.status).toBe(413);
    expect(json.field).toBe("file");
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
    expect(deleteAttachmentObject).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
  });

  it("object chưa có trên R2 (size null) ⇒ vẫn là attachmentUploadIncomplete", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(null);

    const res = await POST(req(body), params);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe("errors.field.attachmentUploadIncomplete");
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
  });

  it("admin bỏ qua hạn mức nhưng VẪN ghi kích cỡ thật", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "ad", role: "admin" } });
    asMock(attachmentObjectSize).mockResolvedValue(500 * 1024 * 1024);
    asMock(prisma.lessonAttachment.create).mockResolvedValue(ROW);

    const res = await POST(req(body), params);

    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.create).mock.calls[0][0].data.sizeBytes).toBe(
      500 * 1024 * 1024,
    );
  });

  it("hạn mức mỗi tệp OK nhưng vượt QUOTA TỔNG ⇒ 4xx và xoá object mồ côi", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(2 * 1024 * 1024); // 2 MB, dưới cap 10 MB/tệp
    asMock(assertStorageWithin).mockRejectedValue(
      Object.assign(new Error("Storage limit reached"), { status: 403, code: "FEATURE_LOCKED" }),
    );

    await POST(req(body), params);

    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
    expect(deleteAttachmentObject).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
  });
});
