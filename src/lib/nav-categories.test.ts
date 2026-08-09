import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getNavCategories, groupNavCategories } from "./nav-categories";

const row = (slug: string, group: string, vi_: string) => ({
  slug,
  name: { en: slug, vi: vi_ },
  group,
  groupName: { en: group, vi: group },
});

beforeEach(resetPrismaMock);

describe("groupNavCategories", () => {
  it("gom theo group và giữ nguyên thứ tự hàng trả về", () => {
    const out = groupNavCategories([
      row("toan", "khtn-cong-nghe", "Toán học"),
      row("vat-ly", "khtn-cong-nghe", "Vật lý"),
      row("ngu-van", "khxh-nhan-van", "Ngữ văn"),
    ]);
    expect(out.map((g) => g.group)).toEqual(["khtn-cong-nghe", "khxh-nhan-van"]);
    expect(out[0].items.map((i) => i.slug)).toEqual(["toan", "vat-ly"]);
    expect(out[1].items).toHaveLength(1);
  });

  it("không có hàng nào ⇒ mảng rỗng (DB chưa seed Category)", () => {
    expect(groupNavCategories([])).toEqual([]);
  });

  it("giữ nguyên LocalizedString thô, không tự giải ngôn ngữ", () => {
    const [g] = groupNavCategories([row("toan", "khtn-cong-nghe", "Toán học")]);
    expect(g.items[0].name).toEqual({ en: "toan", vi: "Toán học" });
  });
});

describe("getNavCategories — tầm nhìn theo vai", () => {
  it("khách chưa đăng nhập: chỉ môn có khoá PUBLIC", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories(null);
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courses: { some: { visibility: "PUBLIC" } } } }),
    );
  });

  it("admin: không lọc tầm nhìn, chỉ cần môn có khoá học", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories({ id: "u1", email: "a@b.c", role: "admin" });
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courses: { some: {} } } }),
    );
  });

  it("student/teacher/co-teacher: luật tầm nhìn ủy quyền cho courseListWhere, không tự viết lại", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    const viewer = { id: "u2", email: "t@b.c", role: "teacher" };
    await getNavCategories(viewer);
    const where = prismaMock.category.findMany.mock.calls[0][0].where;
    expect(where.courses.some.OR).toEqual([
      { visibility: "PUBLIC" },
      { ownerId: "u2" },
      { visibility: { not: "DRAFT" }, enrollments: { some: { userId: "u2" } } },
      { visibility: "PRIVATE", invites: { some: { email: "t@b.c" } } },
    ]);
  });

  it("sắp xếp theo group rồi sortOrder", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories(null);
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }] }),
    );
  });

  it("trả về đã gom nhóm", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    await expect(getNavCategories(null)).resolves.toEqual([
      {
        group: "khtn-cong-nghe",
        groupName: { en: "khtn-cong-nghe", vi: "khtn-cong-nghe" },
        items: [{ slug: "toan", name: { en: "toan", vi: "Toán học" }, icon: null }],
      },
    ]);
  });

  it("mang khoá icon của môn xuống client (D-362)", async () => {
    prismaMock.category.findMany.mockResolvedValue([
      { ...row("hoa-hoc", "khtn-cong-nghe", "Hoá học"), icon: "flask" },
    ]);
    const out = await getNavCategories(null);
    expect(out[0].items[0].icon).toBe("flask");
  });

  it("cột icon còn trống ⇒ null, không phải undefined chui xuống component", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    const out = await getNavCategories(null);
    expect(out[0].items[0].icon).toBeNull();
  });

  it("query CÓ chọn cột icon — thiếu nó thì icon luôn null mà không ai báo lỗi", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories(null);
    const args = prismaMock.category.findMany.mock.calls[0][0];
    expect(args.select).toHaveProperty("icon", true);
  });
});
