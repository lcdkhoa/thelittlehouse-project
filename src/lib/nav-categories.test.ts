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

describe("getNavCategories — taxonomy đầy đủ", () => {
  it("KHÔNG lọc theo khoá học: môn chưa có khoá nào vẫn phải hiện", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    const args = prismaMock.category.findMany.mock.calls[0][0];
    expect(args.where).toBeUndefined();
  });

  it("menu không còn nhận người xem — mọi vai thấy CÙNG một taxonomy", async () => {
    expect(getNavCategories.length).toBe(0);
    const rows = [row("toan", "khtn-cong-nghe", "Toán học")];
    prismaMock.category.findMany.mockResolvedValue(rows);
    const first = await getNavCategories();
    const second = await getNavCategories();
    expect(first).toEqual(second);
  });

  it("sắp theo sortOrder MỘT MÌNH — `group asc` sẽ đè mất thứ tự nhóm của seed", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ sortOrder: "asc" }] }),
    );
  });

  it("giữ thứ tự nhóm của seed: Ngoại ngữ TRƯỚC Nghệ thuật TRƯỚC Kỹ năng", async () => {
    prismaMock.category.findMany.mockResolvedValue([
      row("toan", "khtn-cong-nghe", "Toán học"),
      row("tieng-anh", "ngoai-ngu", "Tiếng Anh"),
      row("am-nhac", "nghe-thuat-the-chat", "Âm nhạc"),
      row("lien-mon", "ky-nang-tich-hop", "Chuyên đề liên môn"),
    ]);
    const out = await getNavCategories();
    expect(out.map((g) => g.group)).toEqual([
      "khtn-cong-nghe",
      "ngoai-ngu",
      "nghe-thuat-the-chat",
      "ky-nang-tich-hop",
    ]);
  });

  it("trả về đã gom nhóm", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    await expect(getNavCategories()).resolves.toEqual([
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
    const out = await getNavCategories();
    expect(out[0].items[0].icon).toBe("flask");
  });

  it("cột icon còn trống ⇒ null, không phải undefined chui xuống component", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    const out = await getNavCategories();
    expect(out[0].items[0].icon).toBeNull();
  });

  it("query CÓ chọn cột icon — thiếu nó thì icon luôn null mà không ai báo lỗi", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    const args = prismaMock.category.findMany.mock.calls[0][0];
    expect(args.select).toHaveProperty("icon", true);
  });
});
