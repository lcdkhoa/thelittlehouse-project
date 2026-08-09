import "server-only";
import { prisma } from "@/lib/prisma";
import type { LocalizedString } from "@/utils/resolve-locale";

/** Một môn trong mega-menu. `name` giữ NGUYÊN dạng LocalizedString: locale là
 *  lựa chọn phía client (LocaleContext), đổi ngôn ngữ không được cần tải lại trang. */
export type NavCategory = {
  slug: string;
  name: LocalizedString | string;
  /** Khoá icon môn học đã lưu (`Category.icon`); null = dùng mặc định theo slug. */
  icon: string | null;
};

/** Một cột trong mega-menu = một `Category.group`. */
export type NavCategoryGroup = {
  group: string;
  groupName: LocalizedString | string;
  items: NavCategory[];
};

/** Hàng thô từ Prisma (`name`/`groupName` là cột Json). */
export type NavCategoryRow = {
  slug: string;
  name: unknown;
  group: string;
  groupName: unknown;
  icon?: string | null;
};

/** Gom hàng đã sắp xếp thành cột, GIỮ NGUYÊN thứ tự DB trả về (group asc,
 *  sortOrder asc) — không sắp xếp lại, không sắp theo nhãn đã dịch (thứ tự sẽ
 *  nhảy khi đổi ngôn ngữ). */
export function groupNavCategories(rows: NavCategoryRow[]): NavCategoryGroup[] {
  const out: NavCategoryGroup[] = [];
  const byGroup = new Map<string, NavCategoryGroup>();
  for (const row of rows) {
    let column = byGroup.get(row.group);
    if (!column) {
      column = {
        group: row.group,
        groupName: row.groupName as LocalizedString | string,
        items: [],
      };
      byGroup.set(row.group, column);
      out.push(column);
    }
    column.items.push({
      slug: row.slug,
      name: row.name as LocalizedString | string,
      icon: row.icon ?? null,
    });
  }
  return out;
}

/**
 * TOÀN BỘ taxonomy môn học cho mega-menu — **không lọc theo người xem**.
 *
 * Trước 2026-08-09 hàm này lọc `courses: { some: courseListWhere(user) }` để menu
 * không bao giờ dẫn tới một trang lọc rỗng. Môn học giờ có TRANG RIÊNG với empty
 * state gọi đúng tên môn (`/courses/category/[slug]`), nên "rỗng" là một đích hợp
 * lệ; menu là **tuyên bố về phạm vi** của nền tảng, không phải bản kiểm kê tồn kho.
 *
 * Nó cũng rò ÍT hơn bản cũ, không nhiều hơn: taxonomy là seed cố định, không nói
 * gì về khoá học nào tồn tại — trong khi bản lọc cũ có tiết lộ tín hiệu yếu "tồn
 * tại một khoá X mà bạn xem được".
 *
 * Kết quả giờ độc lập với người xem ⇒ cache được. CỐ Ý chưa làm: đó là tối ưu
 * riêng, đo được, không trộn vào một thay đổi hành vi.
 *
 * `orderBy` CHỈ theo `sortOrder`: seed gán `sortOrder = gi * 100 + ii`
 * (`prisma/seed-content/categories.ts:88`), tức đã mã hoá sẵn thứ tự nhóm thành
 * các khối liền nhau. Thêm `{ group: "asc" }` vào là ĐÈ thứ tự ấy bằng thứ tự chữ
 * cái của slug nhóm — chính là bug đẩy "Ngoại ngữ" xuống sau "Kỹ năng".
 */
export async function getNavCategories(): Promise<NavCategoryGroup[]> {
  const rows = await prisma.category.findMany({
    select: { slug: true, name: true, group: true, groupName: true, icon: true },
    orderBy: [{ sortOrder: "asc" }],
  });
  return groupNavCategories(rows);
}
