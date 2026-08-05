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
vi.mock("@/lib/notifications", () => ({ listCourseAnnouncements: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findUnique: vi.fn() },
    courseTeacher: { count: vi.fn() },
    certificate: { count: vi.fn() },
    courseCertConfig: { findUnique: vi.fn() },
    courseProctorConfig: { findUnique: vi.fn() },
    lessonAttachment: { count: vi.fn() },
  },
}));

import { GET } from "./route";
import { requirePermission, AuthError } from "@/lib/auth";
import { listCourseAnnouncements } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "c1" }) };
const req = () => new Request("http://x/api/courses/c1/ops-summary") as never;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({ user: { id: "owner-1", role: "teacher" } });
  asMock(prisma.course.findUnique).mockResolvedValue({ id: "c1" });
  asMock(prisma.courseTeacher.count).mockResolvedValue(2);
  asMock(listCourseAnnouncements).mockResolvedValue([{ id: "n1" }, { id: "n2" }, { id: "n3" }]);
  asMock(prisma.courseCertConfig.findUnique).mockResolvedValue({ enabled: true });
  asMock(prisma.certificate.count).mockResolvedValue(8);
  asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue({ enabled: false });
  asMock(prisma.lessonAttachment.count).mockResolvedValue(14);
});

describe("GET /api/courses/[id]/ops-summary", () => {
  it("chủ khoá nhận đủ các con số trạng thái", async () => {
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({
      coTeachers: 2,
      announcements: 3,
      certEnabled: true,
      certIssued: 8,
      proctorEnabled: false,
      attachments: 14,
    });
  });

  it("chỉ đếm trợ giảng ĐÃ NHẬN lời mời, không đếm PENDING/DECLINED", async () => {
    await GET(req(), params);
    expect(asMock(prisma.courseTeacher.count).mock.calls[0][0]).toEqual({
      where: { courseId: "c1", status: "ACCEPTED" },
    });
  });

  it("không đếm chứng chỉ đã thu hồi", async () => {
    await GET(req(), params);
    expect(asMock(prisma.certificate.count).mock.calls[0][0]).toEqual({
      where: { courseId: "c1", revoked: false },
    });
  });

  it("khoá chưa từng cấu hình chứng chỉ/giám sát thì trả false, không phải null", async () => {
    asMock(prisma.courseCertConfig.findUnique).mockResolvedValue(null);
    asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue(null);
    const json = await (await GET(req(), params)).json();
    expect(json.data.certEnabled).toBe(false);
    expect(json.data.proctorEnabled).toBe(false);
  });

  it("co-teacher ACCEPTED cũng đọc được (cùng mức quyền với panel Thông báo)", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "co-1", role: "teacher" } });
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("admin đọc được", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "a1", role: "admin" } });
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("student bị requirePermission chặn 403", async () => {
    asMock(requirePermission).mockRejectedValue(new AuthError(403, "Forbidden"));
    expect((await GET(req(), params)).status).toBe(403);
  });

  it("404 khi khoá học không tồn tại", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue(null);
    expect((await GET(req(), params)).status).toBe(404);
  });

  it("thông báo hỏng không làm sập cả bảng — trả 0 thay vì 500", async () => {
    asMock(listCourseAnnouncements).mockRejectedValue(new Error("notification store down"));
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.announcements).toBe(0);
  });
});
