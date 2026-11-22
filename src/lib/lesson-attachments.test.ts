import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./course-access", () => ({
  getLessonGate: vi.fn(),
  getCourseViewAccess: vi.fn(),
}));

import { canDownloadAttachment } from "./lesson-attachments";
import { getLessonGate, getCourseViewAccess } from "./course-access";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const STUDENT = { id: "s1", role: "student", email: "s@x" } as never;
const LESSON_ATT = { courseId: "c1", lessonId: "l1" };
const COURSE_ATT = { courseId: "c1", lessonId: null };

beforeEach(() => vi.clearAllMocks());

describe("canDownloadAttachment — tệp gắn bài học", () => {
  it("cho phép khi có quyền xem và module KHÔNG khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(true);
  });

  it("TỪ CHỐI khi module đang khoá — tệp không được là cửa sau vào nội dung bị khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });

  it("owner/admin/co-teacher tải được kể cả khi module khoá", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: true,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(true);
  });

  it("từ chối khi không có quyền xem nội dung", async () => {
    asMock(getLessonGate).mockResolvedValue({
      canView: false,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });

  it("từ chối khi bài học đã bị xoá (gate trả null)", async () => {
    asMock(getLessonGate).mockResolvedValue(null);
    await expect(canDownloadAttachment(LESSON_ATT, STUDENT)).resolves.toBe(false);
  });
});

describe("canDownloadAttachment — tệp cấp khoá học", () => {
  it("cho phép khi canViewContent", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({ canViewContent: true });
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(true);
  });

  it("từ chối khi chỉ được mời mà chưa ghi danh (canViewContent=false)", async () => {
    asMock(getCourseViewAccess).mockResolvedValue({ canViewContent: false });
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(false);
  });

  it("từ chối khi khoá không tồn tại", async () => {
    asMock(getCourseViewAccess).mockResolvedValue(null);
    await expect(canDownloadAttachment(COURSE_ATT, STUDENT)).resolves.toBe(false);
  });
});

describe("canDownloadAttachment — khách chưa đăng nhập", () => {
  it("từ chối tệp cấp khoá học khi chưa đăng nhập", async () => {
    await expect(canDownloadAttachment(COURSE_ATT, null)).resolves.toBe(false);
    expect(getCourseViewAccess).not.toHaveBeenCalled();
    expect(getLessonGate).not.toHaveBeenCalled();
  });

  it("từ chối tệp gắn bài học khi chưa đăng nhập", async () => {
    await expect(canDownloadAttachment(LESSON_ATT, null)).resolves.toBe(false);
    expect(getLessonGate).not.toHaveBeenCalled();
  });
});
