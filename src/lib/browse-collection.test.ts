import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getBrowseCollection } from "./browse-collection";

/**
 * Đây là chỗ CHỊU TRÁCH NHIỆM BẢO MẬT của hai route duyệt mới: nếu vị từ tầm nhìn
 * bị viết tay lại hoặc bị vị từ của trang thay thế, khoá `DRAFT`/`PRIVATE` của
 * người khác lộ ra. Vì vậy test phủ ĐỦ 4 vai (D-213) ở đây chứ không ở `page.tsx`.
 */

const STUDENT = { id: "s1", email: "s@x.vn", role: "student" };
const TEACHER = { id: "t1", email: "t@x.vn", role: "teacher" };
const COTEACHER = { id: "c1", email: "c@x.vn", role: "teacher" };
const ADMIN = { id: "a1", email: "a@x.vn", role: "admin" };

/** Mảng `AND` mà helper dựng ra ở lần gọi `course.findMany` đầu tiên. */
function whereAnd() {
  return prismaMock.course.findMany.mock.calls[0][0].where.AND;
}

beforeEach(() => {
  resetPrismaMock();
  prismaMock.course.findMany.mockResolvedValue([]);
  prismaMock.lessonProgress.findMany.mockResolvedValue([]);
  prismaMock.courseFavorite.findMany.mockResolvedValue([]);
});

describe("getBrowseCollection — tầm nhìn theo vai", () => {
  it("khách chưa đăng nhập: chỉ PUBLIC", async () => {
    await getBrowseCollection(null, { category: { slug: "toan" } });
    expect(whereAnd()[0]).toEqual({ visibility: "PUBLIC" });
  });

  it.each([
    ["student", STUDENT],
    ["teacher-owner", TEACHER],
    ["co-teacher", COTEACHER],
  ])("%s: ủy quyền luật tầm nhìn cho courseListWhere, không viết lại tay", async (_n, viewer) => {
    await getBrowseCollection(viewer, { category: { slug: "toan" } });
    expect(whereAnd()[0].OR).toEqual([
      { visibility: "PUBLIC" },
      { ownerId: viewer.id },
      { visibility: { not: "DRAFT" }, enrollments: { some: { userId: viewer.id } } },
      { visibility: "PRIVATE", invites: { some: { email: viewer.email } } },
    ]);
  });

  it("admin: không bị thu hẹp tầm nhìn", async () => {
    await getBrowseCollection(ADMIN, { category: { slug: "toan" } });
    expect(whereAnd()[0]).toEqual({});
  });

  it("vị từ của trang nằm CẠNH vị từ tầm nhìn, không thay thế nó", async () => {
    await getBrowseCollection(STUDENT, { level: "THPT" });
    expect(whereAnd()).toHaveLength(2);
    expect(whereAnd()[1]).toEqual({ level: "THPT" });
  });

  it("bộ sưu tập rỗng vẫn trả mảng rỗng, KHÔNG ném — môn rỗng phải dựng được trang", async () => {
    await expect(getBrowseCollection(STUDENT, { category: { slug: "hoa-hoc" } })).resolves.toEqual({
      courses: [],
      completedLessonIds: [],
      favoritedCourseIds: [],
    });
  });
});

describe("getBrowseCollection — dữ liệu kèm theo", () => {
  it("khách chưa đăng nhập: không hỏi tiến độ và không hỏi yêu thích", async () => {
    await getBrowseCollection(null, {});
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
    expect(prismaMock.courseFavorite.findMany).not.toHaveBeenCalled();
  });

  it("khách chưa đăng nhập: KHÔNG kéo theo quan hệ enrollments", async () => {
    await getBrowseCollection(null, {});
    expect(prismaMock.course.findMany.mock.calls[0][0].select.enrollments).toBe(false);
  });

  it("đã đăng nhập: trả id bài đã xong và id khoá đã thích", async () => {
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l1" }, { lessonId: "l2" }]);
    prismaMock.courseFavorite.findMany.mockResolvedValue([{ courseId: "c9" }]);
    const out = await getBrowseCollection(STUDENT, {});
    expect(out.completedLessonIds).toEqual(["l1", "l2"]);
    expect(out.favoritedCourseIds).toEqual(["c9"]);
  });

  it("chỉ đếm bài COMPLETED của CHÍNH người đang xem", async () => {
    await getBrowseCollection(STUDENT, {});
    expect(prismaMock.lessonProgress.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "s1", status: "COMPLETED" } }),
    );
  });

  it("chỉ lấy enrollment của CHÍNH người đang xem, không phải của cả khoá", async () => {
    await getBrowseCollection(STUDENT, {});
    expect(prismaMock.course.findMany.mock.calls[0][0].select.enrollments.where).toEqual({
      userId: "s1",
    });
  });

  it("tuần tự hoá Date thành chuỗi cho ranh giới server→client", async () => {
    prismaMock.course.findMany.mockResolvedValue([
      { id: "c1", createdAt: new Date("2026-01-01T00:00:00.000Z") },
    ]);
    const out = await getBrowseCollection(null, {});
    expect(out.courses[0]).toEqual({ id: "c1", createdAt: "2026-01-01T00:00:00.000Z" });
  });
});
