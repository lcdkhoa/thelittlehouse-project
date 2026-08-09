import "server-only";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";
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

type NavViewer = Parameters<typeof courseListWhere>[0];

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
 * Các môn đáng hiện trong mega-menu: **chỉ những môn có ít nhất một khoá học mà
 * NGƯỜI ĐANG XEM được phép thấy**.
 *
 * Tầm nhìn ủy quyền hoàn toàn cho `courseListWhere` (`src/utils/get-course.ts:29`)
 * — cùng vị từ mà `/courses` dùng — nên menu không bao giờ dẫn tới một trang lọc
 * rỗng, và khoá `DRAFT`/`PRIVATE` không thể lộ ra qua danh sách môn. Đừng viết
 * lại luật này bằng tay.
 */
export async function getNavCategories(user: NavViewer): Promise<NavCategoryGroup[]> {
  const rows = await prisma.category.findMany({
    where: { courses: { some: courseListWhere(user) } },
    select: { slug: true, name: true, group: true, groupName: true, icon: true },
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }],
  });
  return groupNavCategories(rows);
}
