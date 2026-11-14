import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./course-access", () => ({
  getLessonGate: vi.fn(),
  getCourseViewAccess: vi.fn(),
}));

vi.mock("./share-access", () => ({
  verifyShareToken: vi.fn(),
}));

vi.mock("./course-trial", () => ({
  getTrialLesson: vi.fn(),
}));

import { canDownloadAttachment } from "./lesson-attachments";
import { getLessonGate, getCourseViewAccess } from "./course-access";
import { verifyShareToken } from "./share-access";
import { getTrialLesson } from "./course-trial";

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
  it("từ chối khi không có share token", async () => {
    await expect(canDownloadAttachment(COURSE_ATT, null)).resolves.toBe(false);
    expect(getCourseViewAccess).not.toHaveBeenCalled();
    expect(getLessonGate).not.toHaveBeenCalled();
  });

  it("từ chối khi share token không hợp lệ — tệp cấp khoá học (D-443 B1)", async () => {
    asMock(verifyShareToken).mockResolvedValue(false);
    await expect(canDownloadAttachment(COURSE_ATT, null, { shareToken: "invalid" })).resolves.toBe(
      false,
    );
    expect(verifyShareToken).toHaveBeenCalledWith("c1", "invalid");
  });

  it("cho phép tải tệp cấp khoá học khi share token hợp lệ", async () => {
    asMock(verifyShareToken).mockResolvedValue(true);
    await expect(canDownloadAttachment(COURSE_ATT, null, { shareToken: "valid" })).resolves.toBe(
      true,
    );
  });

  it("cho phép tải tệp gắn bài học khi share token hợp lệ và bài học không bị khoá", async () => {
    asMock(verifyShareToken).mockResolvedValue(true);
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, null, { shareToken: "valid" })).resolves.toBe(
      true,
    );
    expect(getLessonGate).toHaveBeenCalledWith("l1", null, { guestToken: "valid" });
  });

  it("từ chối tải tệp gắn bài học khi bài học bị khoá", async () => {
    asMock(verifyShareToken).mockResolvedValue(true);
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, null, { shareToken: "valid" })).resolves.toBe(
      false,
    );
  });

  // ── Đợt 4 (D-444): Chế độ học thử (không token) ──
  it("khách không token + tệp bài học thử: cho phép tải (true)", async () => {
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l1" });
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    });
    await expect(canDownloadAttachment(LESSON_ATT, null)).resolves.toBe(true);
    expect(getLessonGate).toHaveBeenCalledWith("l1", null);
  });

  it("khách không token + tệp bài khác (không phải học thử): từ chối (false)", async () => {
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l-first" });
    await expect(canDownloadAttachment(LESSON_ATT, null)).resolves.toBe(false);
  });

  it("khách không token + tệp cấp khoá (lessonId: null): từ chối (false)", async () => {
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l1" });
    await expect(canDownloadAttachment(COURSE_ATT, null)).resolves.toBe(false);
  });

  it("khách không token + tệp bài học thử nhưng bài bị khoá: từ chối (false)", async () => {
    asMock(getTrialLesson).mockResolvedValue({ courseId: "c1", slug: "c1", lessonId: "l1" });
    asMock(getLessonGate).mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: true },
    });
    await expect(canDownloadAttachment(LESSON_ATT, null)).resolves.toBe(false);
  });
});
